import { randomUUID } from 'node:crypto';
import { config } from '../../config.js';
import { withCompany } from '../../tenancy/context.js';
import { withCustomer } from '../../purchase/service.js';
import { ownRecord } from '../../models/operations/customer.js';
import * as c from '../../operations/core.js';
import { seal } from '../../auth/sealed.js';
import { audit } from '../../db/pool.js';
import { permissionsFor } from '../../permissions.js';
import { requireManagedPermission } from '../../team/access.js';
import {
  checkFileAllowance,
  decodeUpload,
  scan,
  sendPrivateFile
} from '../../models/business/documents.js';

async function writableFileRecord(db, ctx, kind, id) {
  if (ctx.employeeScope) {
    requireManagedPermission(ctx, 'employee.files.manage');
    return c.record(db, ctx, kind, id);
  }
  return c.record(db, ctx, kind, id, { write: true });
}

export async function getCompaniesCurrentFiles(req, res) {
  c.v.body(req.query, ['kind', 'recordId']);
  const kind = c.v.choice(
    req.query.kind,
    ['orders', 'projects', 'invoices', 'service', 'funding'],
    'record type'
  );
  res.json(
    await withCompany(req, 'workspace.read', async (db, ctx) => {
      await c.record(db, ctx, kind, c.v.uuid(req.query.recordId));
      let canUpload = !ctx.employeeScope || ctx.permissions.includes('employee.files.manage');
      try {
        await writableFileRecord(db, ctx, kind, c.v.uuid(req.query.recordId));
      } catch {
        canUpload = false;
      }
      return {
        canUpload,
        available: Boolean(config.fileScanUrl && config.fileScanKey && config.dataEncryptionKey),
        maxBytes: 2097152,
        listLimit: 100,
        notice:
          'Showing at most 100 files for this record. Retain originals through your existing document process.',
        items: (
          await db.query(
            'SELECT id,filename,mime,size,customer_visible,created_at FROM managed_files WHERE company_id=$1 AND record_kind=$2 AND record_id=$3 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100',
            [ctx.companyId, kind, req.query.recordId]
          )
        ).rows
      };
    })
  );
}

export async function postCompaniesCurrentFiles(req, res) {
  const file = decodeUpload(req.body);
  await withCompany(req, 'workspace.read', async (db, ctx) => {
    if (ctx.lifecycle !== 'active')
      throw c.fail('Activate your company before uploading business documents.');
    await writableFileRecord(db, ctx, file.kind, file.recordId);
    if (file.kind === 'funding') {
      const { policy, requireFeature } = await import('../../commercial/policy.js');
      requireFeature(await policy(db, ctx.companyId), 'finance');
    }
  });
  await scan(file);
  res.status(201).json(
    await withCompany(req, 'workspace.read', async (db, ctx) => {
      if (ctx.lifecycle !== 'active')
        throw c.fail('Activate your company before uploading business documents.');
      await writableFileRecord(db, ctx, file.kind, file.recordId);
      const { policy, requireFeature } = await import('../../commercial/policy.js');
      requireFeature(
        await policy(db, ctx.companyId),
        ['invoices', 'funding'].includes(file.kind)
          ? 'finance'
          : file.kind === 'service'
            ? 'service'
            : file.kind === 'orders'
              ? 'orders'
              : 'projects'
      );
      await checkFileAllowance(db, ctx.companyId, file.bytes.length);
      const id = randomUUID();
      await db.query(
        "INSERT INTO managed_files(id,company_id,record_kind,record_id,uploaded_by,filename,mime,size,sha256,payload,customer_visible,scan_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'clean')",
        [
          id,
          ctx.companyId,
          file.kind,
          file.recordId,
          ctx.userId,
          file.filename,
          file.mime,
          file.bytes.length,
          file.sha256,
          seal(file.bytes.toString('base64')),
          file.customerVisible
        ]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'file.uploaded',
        target: id,
        metadata: { kind: file.kind, bytes: file.bytes.length, customerVisible: file.customerVisible }
      });
      return {
        id,
        message: 'Scanned file stored privately. Sharing follows the selected customer visibility.'
      };
    })
  );
}
async function download(req, res, customer) {
  const file = await (customer
    ? withCustomer(req, 'customer.orders.own', async (db, user) => {
        const f = (
          await db.query(
            'SELECT * FROM managed_files WHERE id=$1 AND customer_visible AND deleted_at IS NULL',
            [c.v.uuid(req.params.id)]
          )
        ).rows[0];
        if (!f) throw c.missing();
        if (
          f.record_kind === 'projects' &&
          !(await permissionsFor(db, 'customer')).includes('customer.installation.own')
        )
          throw c.missing();
        await ownRecord(db, user, f.record_kind, f.record_id);
        return f;
      })
    : withCompany(req, 'workspace.read', async (db, ctx) => {
        const f = (
          await db.query(
            "SELECT * FROM managed_files WHERE id=$1 AND company_id=$2 AND record_kind<>'personnel' AND deleted_at IS NULL",
            [c.v.uuid(req.params.id), ctx.companyId]
          )
        ).rows[0];
        if (!f) throw c.missing();
        await c.record(db, ctx, f.record_kind, f.record_id);
        return f;
      }));
  sendPrivateFile(res, file);
}

export function getCompaniesCurrentFilesById(req, res) {
  return download(req, res, false);
}

export function getCustomerFilesById(req, res) {
  return download(req, res, true);
}

export async function getCustomerFiles(req, res) {
  c.v.body(req.query, ['kind', 'recordId']);
  const kind = c.v.choice(
    req.query.kind,
    ['orders', 'projects', 'invoices', 'service', 'funding'],
    'record type'
  );
  res.json(
    await withCustomer(
      req,
      kind === 'projects' ? 'customer.installation.own' : 'customer.orders.own',
      async (db, user) => {
        const record = await ownRecord(db, user, kind, c.v.uuid(req.query.recordId));
        const company = (
          await db.query(
            "SELECT coalesce(nullif(b.public_name,''),c.name) AS name FROM companies c LEFT JOIN company_branding b ON b.company_id=c.id WHERE c.id=$1",
            [record.company_id]
          )
        ).rows[0];
        return {
          companyName: company?.name || 'Your business',
          recordKind: kind,
          recordTitle: kind === 'projects' ? record.name : record.reference,
          items: (
            await db.query(
              'SELECT f.id,f.filename,f.mime,f.size,f.created_at,u.display_name AS supplied_by FROM managed_files f JOIN users u ON u.id=f.uploaded_by WHERE f.company_id=$1 AND f.record_kind=$2 AND f.record_id=$3 AND f.customer_visible AND f.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 100',
              [record.company_id, kind, record.id]
            )
          ).rows
        };
      }
    )
  );
}

export async function deleteCompaniesCurrentFilesById(req, res) {
  c.v.body(req.body, ['confirm']);
  if (req.body.confirm !== true) throw c.badInput('Confirm file deletion.');
  res.json(
    await withCompany(req, 'workspace.read', async (db, ctx) => {
      const f = (
        await db.query(
          "SELECT * FROM managed_files WHERE id=$1 AND company_id=$2 AND record_kind<>'personnel' AND deleted_at IS NULL FOR UPDATE",
          [c.v.uuid(req.params.id), ctx.companyId]
        )
      ).rows[0];
      if (!f) throw c.missing();
      await writableFileRecord(db, ctx, f.record_kind, f.record_id);
      await db.query('UPDATE managed_files SET payload=NULL,deleted_at=now() WHERE id=$1', [f.id]);
      await audit(db, { actor: ctx.userId, company: ctx.companyId, action: 'file.deleted', target: f.id });
      return { message: 'Stored file content deleted. Minimal audit metadata retained.' };
    })
  );
}
