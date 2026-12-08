import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { limit } from '../auth/security.js';
import { seal } from '../auth/sealed.js';
import { config } from '../config.js';
import { audit } from '../db/pool.js';
import { badInput, HttpError } from '../errors.js';
import {
  checkFileAllowance,
  decodeFileContent,
  scan,
  sendPrivateFile
} from '../models/business/documents.js';
import { withCompany } from '../tenancy/context.js';
import * as v from '../validation.js';

export const personnelVault = Router();
const documents = '/:employeeId/documents';
const missing = () => new HttpError(404, 'NOT_FOUND', 'The employee or personnel document is unavailable.');
const projection =
  'id,filename,mime,size,employee_visible AS "sharedWithEmployee",created_at AS "createdAt"';
const available = () => Boolean(config.fileScanUrl && config.fileScanKey && config.dataEncryptionKey);

async function scoped(req, work) {
  const write = !['GET', 'HEAD'].includes(req.method);
  return withCompany(req, write ? 'members.manage' : 'workspace.read', async (db, ctx) => {
    const owner = ctx.role === 'owner';
    if (write && !owner)
      throw new HttpError(403, 'OWNER_REQUIRED', 'Only the company owner can manage personnel documents.');
    const self = req.params.employeeId === 'me';
    if (!owner && !self) throw missing();
    const memberId = self ? ctx.membershipId : v.uuid(req.params.employeeId);
    const { rowCount } = await db.query(
      "SELECT 1 FROM company_memberships WHERE company_id=$1 AND id=$2 AND role_id<>'owner'",
      [ctx.companyId, memberId]
    );
    if (!rowCount) throw missing();
    return work(db, ctx, memberId, owner);
  });
}

function event(db, ctx, memberId, action, fileId) {
  return audit(db, {
    actor: ctx.userId,
    company: ctx.companyId,
    action: 'team.personnel_document.' + action,
    target: memberId,
    metadata: { documentId: fileId }
  });
}

async function stored(db, company, memberId, id, owner, withPayload = false) {
  const { rows } = await db.query(
    'SELECT ' +
      projection +
      (withPayload ? ',payload,sha256' : '') +
      ' FROM managed_files WHERE company_id=$1 AND personnel_member_id=$2 AND id=$3 AND deleted_at IS NULL AND ($4 OR employee_visible)',
    [company, memberId, id, owner]
  );
  if (!rows.length) throw missing();
  return rows[0];
}

personnelVault.get(documents, async (req, res) => {
  v.body(req.query, ['page'], []);
  const page = Number(req.query.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000)
    throw badInput('Choose a valid document page.');
  res.set('Cache-Control', 'private, no-store').json(
    await scoped(req, async (db, ctx, memberId, owner) => {
      const params = [ctx.companyId, memberId, owner];
      const filter =
        ' FROM managed_files WHERE company_id=$1 AND personnel_member_id=$2 AND deleted_at IS NULL AND ($3 OR employee_visible)';
      const total = Number((await db.query('SELECT count(*)' + filter, params)).rows[0].count);
      const pages = Math.max(1, Math.ceil(total / 20)),
        current = Math.min(page, pages);
      const { rows } = await db.query(
        'SELECT ' + projection + filter + ' ORDER BY created_at DESC,id LIMIT 20 OFFSET $4',
        [...params, (current - 1) * 20]
      );
      return {
        items: rows,
        total,
        pages,
        page: current,
        canManage: owner && ctx.permissions.includes('members.manage'),
        uploadAvailable: available(),
        maxBytes: 2097152
      };
    })
  );
});

personnelVault.post(documents, async (req, res) => {
  await limit(req, 'personnel-upload', req.session.user_id, 30, 900);
  v.body(req.body, ['operationKey', 'filename', 'mime', 'base64', 'sharedWithEmployee']);
  const operationKey = v.uuid(req.body.operationKey);
  if (typeof req.body.sharedWithEmployee !== 'boolean') throw badInput('Choose who can see the document.');
  const file = decodeFileContent(req.body);
  async function previous(db, ctx, memberId) {
    const { rows } = await db.query(
      'SELECT id,personnel_member_id,filename,sha256,mime,deleted_at FROM managed_files WHERE company_id=$1 AND personnel_upload_key=$2',
      [ctx.companyId, operationKey]
    );
    if (!rows.length) return null;
    const row = rows[0];
    if (
      row.deleted_at ||
      row.personnel_member_id !== memberId ||
      row.filename !== file.filename ||
      row.sha256 !== file.sha256 ||
      row.mime !== file.mime
    )
      throw new HttpError(409, 'UPLOAD_CONFLICT', 'Start a new upload for this file.');
    return { id: row.id, message: 'This document is already stored.' };
  }
  const existing = await scoped(req, previous);
  if (existing) return res.json(existing);
  await scan(file);
  const result = await scoped(req, async (db, ctx, memberId) => {
    const existing = await previous(db, ctx, memberId);
    if (existing) return existing;
    await checkFileAllowance(db, ctx.companyId, file.bytes.length);
    const id = randomUUID();
    await db.query(
      `INSERT INTO managed_files(id,company_id,record_kind,record_id,personnel_member_id,
      personnel_upload_key,uploaded_by,filename,mime,size,sha256,payload,scan_status,employee_visible)
      VALUES($1,$2,'personnel',$3,$3,$4,$5,$6,$7,$8,$9,$10,'clean',$11)`,
      [
        id,
        ctx.companyId,
        memberId,
        operationKey,
        ctx.userId,
        file.filename,
        file.mime,
        file.bytes.length,
        file.sha256,
        seal(file.bytes.toString('base64')),
        req.body.sharedWithEmployee
      ]
    );
    await event(db, ctx, memberId, 'uploaded', id);
    if (req.body.sharedWithEmployee) await event(db, ctx, memberId, 'shared', id);
    return { id, created: true, message: 'Personnel document uploaded.' };
  });
  res.status(result.created ? 201 : 200).json(result);
});

personnelVault.get(documents + '/:id/download', async (req, res) => {
  const id = v.uuid(req.params.id);
  const file = await scoped(req, async (db, ctx, memberId, owner) => {
    const row = await stored(db, ctx.companyId, memberId, id, owner, true);
    await event(db, ctx, memberId, 'accessed', id);
    return row;
  });
  sendPrivateFile(res, file);
});

personnelVault.patch(documents + '/:id', async (req, res) => {
  v.body(req.body, ['sharedWithEmployee']);
  const shared = req.body.sharedWithEmployee;
  if (typeof shared !== 'boolean') throw badInput('Specify whether to share this file with the employee.');
  const id = v.uuid(req.params.id);
  res.json(
    await scoped(req, async (db, ctx, memberId) => {
      const file = await stored(db, ctx.companyId, memberId, id, true);
      if (file.sharedWithEmployee !== shared) {
        await db.query('UPDATE managed_files SET employee_visible=$1 WHERE id=$2 AND company_id=$3', [
          shared,
          id,
          ctx.companyId
        ]);
        await event(db, ctx, memberId, shared ? 'shared' : 'unshared', id);
      }
      return {
        id,
        message: shared ? 'Document shared with employee.' : 'Employee access to this document revoked.'
      };
    })
  );
});

personnelVault.delete(documents + '/:id', async (req, res) => {
  v.body(req.body, ['confirm']);
  if (req.body.confirm !== true) throw badInput('Confirm deletion of the personnel document.');
  const id = v.uuid(req.params.id);
  res.json(
    await scoped(req, async (db, ctx, memberId) => {
      await stored(db, ctx.companyId, memberId, id, true);
      await db.query(
        'UPDATE managed_files SET deleted_at=now(),payload=NULL,employee_visible=false WHERE id=$1 AND company_id=$2',
        [id, ctx.companyId]
      );
      await event(db, ctx, memberId, 'deleted', id);
      return { message: 'Personnel document deleted.' };
    })
  );
});
