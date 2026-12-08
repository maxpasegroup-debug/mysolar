import { recordExport } from '../../customer/record-export.js';
import { printRecord } from '../../print-record.js';
import { createHash, randomUUID } from 'node:crypto';
import { withCompany } from '../../tenancy/context.js';
import { audit } from '../../db/pool.js';
import { HttpError } from '../../errors.js';
import * as v from '../../validation.js';
import * as c from '../../operations/core.js';
import { createContact, duplicateContacts } from '../../models/operations/crm.js';
import { createLead } from '../operations/crm.js';
import { quoteRecord, items } from '../../purchase/service.js';
import { csvRows, importedRecordHasWork, recentImports } from '../../models/business/sales-tools.js';

export async function getQuotationsTemplates(req, res) {
  return res.json(
    await withCompany(req, 'quotations.read', async (db, ctx) => ({
      items: (
        await db.query(
          'SELECT id,name,created_at FROM quotation_templates WHERE company_id=$1 ORDER BY name LIMIT 100',
          [ctx.companyId]
        )
      ).rows
    }))
  );
}

export async function getQuotationsTemplatesById(req, res) {
  return res.json(
    await withCompany(req, 'quotations.read', async (db, ctx) => {
      const row = (
        await db.query('SELECT quote,items FROM quotation_templates WHERE id=$1 AND company_id=$2', [
          v.uuid(req.params.id),
          ctx.companyId
        ])
      ).rows[0];
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Template not found.');
      return {
        ...row,
        notice:
          'Review all template specifications, prices, dates and scope. This has not created or issued a quotation.'
      };
    })
  );
}

export async function postQuotationsByIdTemplate(req, res) {
  v.body(req.body, ['name']);
  const name = v.text(req.body.name, 'template name');
  res.status(201).json(
    await withCompany(req, 'quotations.manage', async (db, ctx) => {
      const q = await quoteRecord(db, v.uuid(req.params.id), { ctx }),
        lines = await items(db, q.id),
        allowed = [
          'tax_mode',
          'delivery_paise',
          'installation_paise',
          'charges_tax_rate',
          'included',
          'excluded',
          'warranty',
          'timeframe',
          'payment_terms',
          'assumptions',
          'installation_scope',
          'estimated'
        ];
      const quote = Object.fromEntries(allowed.map((k) => [k, q[k]]));
      const id = randomUUID();
      await db.query(
        'INSERT INTO quotation_templates(id,company_id,name,quote,items,created_by) VALUES($1,$2,$3,$4,$5,$6)',
        [id, ctx.companyId, name, quote, JSON.stringify(lines), ctx.userId]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'quotation.template_saved',
        target: id
      });
      return { id, message: 'Reusable template saved. Existing quotations are unchanged.' };
    })
  );
}

export async function getImports(req, res) {
  v.body(req.query, [], []);
  res.json(await withCompany(req, 'workspace.read', async (db, ctx) => {
    if (!ctx.permissions.includes('crm.manage')) c.permit(ctx, 'customers.manage');
    return { items: await recentImports(db, ctx) };
  }));
}

export async function postImportsPreview(req, res) {
  v.body(req.body, ['kind', 'csv']);
  const kind = v.choice(req.body.kind, ['contacts', 'leads'], 'import type'),
    source = csvRows(req.body.csv);
  res.json(
    await withCompany(req, kind === 'contacts' ? 'customers.manage' : 'crm.manage', async (db, ctx) => {
      if (ctx.lifecycle !== 'active')
        throw c.fail('Activate your company before importing business records.');
      const { requireFeature, policy } = await import('../../commercial/policy.js');
      requireFeature(await policy(db, ctx.companyId), 'crm');
      const rows = [],
        seen = new Set();
      for (let i = 0; i < source.length; i++) {
        const raw = source[i];
        let data,
          status = 'ready',
          message = 'Ready to create';
        try {
          const email = raw.email ? v.email(raw.email) : '',
            phone = v.phone(raw.phone || '').replace(/\D/g, '');
          if (!email && !phone) throw new Error('Supply an email or phone for duplicate review.');
          const existing = await duplicateContacts(db, ctx, { email, phone });
          if (existing.length > 1) throw new Error('Email and phone match different existing customers.');
          if (kind === 'contacts') {
            v.body(raw, ['name', 'email', 'phone', 'kind', 'billingAddress', 'serviceAddress'], ['name']);
            data = {
              operationKey: randomUUID(),
              name: v.text(raw.name, 'name', 150),
              email,
              phone,
              kind: v.choice(raw.kind || 'individual', ['individual', 'business'], 'customer type'),
              billingAddress: v.text(raw.billingAddress || '', 'billing address', 500, 0),
              serviceAddress: v.text(raw.serviceAddress || '', 'service address', 500, 0)
            };
            if (existing.length) {
              status = 'duplicate';
              message = 'Existing customer retained; no overwrite.';
            }
          } else {
            v.body(
              raw,
              ['email', 'phone', 'title', 'interest', 'location', 'priority', 'nextAction', 'followUp'],
              ['title', 'interest', 'location']
            );
            if (!existing.length) throw new Error('Import or add this customer first.');
            data = {
              operationKey: randomUUID(),
              enquiryId: null,
              contactId: existing[0].id,
              title: v.text(raw.title, 'title', 150),
              source: 'reviewed_csv_import',
              interest: v.text(raw.interest, 'interest', 300),
              location: v.text(raw.location, 'location', 500),
              assigneeId: ctx.userId,
              priority: v.choice(raw.priority || 'normal', ['low', 'normal', 'high', 'urgent'], 'priority'),
              nextAction: v.text(raw.nextAction || '', 'next action', 300, 0),
              followUp: raw.followUp || null
            };
            if (data.followUp && !/^\d{4}-\d{2}-\d{2}$/.test(data.followUp))
              throw new Error('Use YYYY-MM-DD follow-up dates.');
            if (
              (
                await db.query(
                  "SELECT 1 FROM crm_leads WHERE company_id=$1 AND contact_id=$2 AND lower(title)=lower($3) AND source='reviewed_csv_import'",
                  [ctx.companyId, data.contactId, data.title]
                )
              ).rowCount
            ) {
              status = 'duplicate';
              message = 'Existing imported lead retained.';
            }
          }
          const keys =
            kind === 'contacts'
              ? [
                  email ? 'email:' + email : '',
                  phone ? 'phone:' + (phone.length >= 10 ? phone.slice(-10) : phone) : ''
                ].filter(Boolean)
              : ['lead:' + data.contactId + ':' + data.title.toLowerCase()];
          if (keys.some((key) => seen.has(key)))
            throw new Error('Duplicate identity or lead in this file. Correct the CSV and preview again.');
          keys.forEach((key) => seen.add(key));
        } catch (error) {
          status = 'error';
          message = error instanceof HttpError ? error.message : error.message;
        }
        rows.push({ row: i + 2, status, message, data });
      }
      const id = randomUUID(),
        digest = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
      await db.query(
        'INSERT INTO import_batches(id,company_id,user_id,kind,digest,rows) VALUES($1,$2,$3,$4,$5,$6)',
        [id, ctx.companyId, ctx.userId, kind, digest, JSON.stringify(rows)]
      );
      return {
        id,
        digest,
        kind,
        rows: rows.map((x) => ({
          row: x.row,
          status: x.status,
          message: x.message,
          name: x.data?.name || x.data?.title || ''
        })),
        canConfirm: !rows.some((x) => x.status === 'error'),
        notice:
          'Review every row. Duplicate rows will be skipped. No customer, lead, account or invitation has been created.'
      };
    })
  );
}

export async function postImportsByIdConfirm(req, res) {
  v.body(req.body, ['digest', 'confirm']);
  if (req.body.confirm !== true) throw c.badInput('Confirm the reviewed import.');
  res.json(
    await withCompany(req, 'workspace.read', async (db, ctx) => {
      const row = (
        await db.query(
          'SELECT * FROM import_batches WHERE id=$1 AND company_id=$2 AND user_id=$3 FOR UPDATE',
          [v.uuid(req.params.id), ctx.companyId, ctx.userId]
        )
      ).rows[0];
      if (!row || row.digest !== req.body.digest) throw c.badInput('Open your reviewed import.');
      c.permit(ctx, row.kind === 'contacts' ? 'customers.manage' : 'crm.manage');
      const { requireFeature, policy } = await import('../../commercial/policy.js');
      requireFeature(await policy(db, ctx.companyId), 'crm');
      if (row.status === 'completed')
        return { results: row.results, message: 'This reviewed import was already completed.' };
      if (
        row.status !== 'preview' ||
        Date.parse(row.expires_at) <= Date.now() ||
        row.rows.some((x) => x.status === 'error')
      )
        throw c.badInput('Prepare a new valid preview.');
      if (ctx.lifecycle !== 'active')
        throw c.fail('Activate your company before importing business records.');
      const results = [];
      for (const entry of row.rows)
        if (entry.status === 'ready') {
          const changed =
            row.kind === 'contacts'
              ? (await duplicateContacts(db, ctx, entry.data)).length
              : (
                  await db.query(
                    "SELECT 1 FROM crm_leads WHERE company_id=$1 AND contact_id=$2 AND lower(title)=lower($3) AND source='reviewed_csv_import'",
                    [ctx.companyId, entry.data.contactId, entry.data.title]
                  )
                ).rowCount;
          if (changed)
            throw new HttpError(
              409,
              'IMPORT_CHANGED',
              'Customer or lead records changed after your preview. Prepare a new preview; no records from this request were imported.'
            );
          results.push(await (row.kind === 'contacts' ? createContact : createLead)(db, ctx, entry.data));
        }
      await db.query("UPDATE import_batches SET status='completed',results=$1 WHERE id=$2", [
        JSON.stringify(results),
        row.id
      ]);
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'crm.import_confirmed',
        target: row.id,
        metadata: { kind: row.kind, count: results.length }
      });
      return {
        results,
        message: 'Reviewed records imported. No existing records were overwritten or invitations sent.'
      };
    })
  );
}

export async function postImportsByIdRollback(req, res) {
  v.body(req.body, ['confirm', 'reason']);
  if (req.body.confirm !== true) throw c.badInput('Confirm rollback.');
  const reason = v.text(req.body.reason, 'reason', 300, 10);
  res.json(
    await withCompany(req, 'customers.manage', async (db, ctx) => {
      const row = (
        await db.query(
          'SELECT * FROM import_batches WHERE id=$1 AND company_id=$2 AND user_id=$3 FOR UPDATE',
          [v.uuid(req.params.id), ctx.companyId, ctx.userId]
        )
      ).rows[0];
      if (!row || row.status !== 'completed')
        throw c.badInput('Only your completed import can be rolled back.');
      if (row.kind === 'leads') c.permit(ctx, 'crm.manage');
      for (const result of row.results) {
        const contact = row.kind === 'contacts';
        const table = contact ? 'company_contacts' : 'crm_leads';
        const { rows: [record] } = await db.query(
          `SELECT r.revision,${contact ? 'r.user_id' : 'NULL'} AS user_id,${importedRecordHasWork(row.kind)} AS connected
           FROM ${table} r WHERE r.id=$1 AND r.company_id=$2 FOR UPDATE`, [result.id, ctx.companyId]);
        if (!record || record.revision !== 1 || record.user_id)
          throw c.fail('An imported record changed or was linked. The import was retained.');
        if (record.connected)
          throw new HttpError(409, 'IMPORT_CONNECTED', 'An imported record has connected work. Its history was retained.');
        await db.query(`DELETE FROM ${table} WHERE id=$1 AND company_id=$2`, [result.id, ctx.companyId]);
      }
      await db.query("UPDATE import_batches SET status='rolled_back' WHERE id=$1", [row.id]);
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'crm.import_rolled_back',
        target: row.id,
        metadata: { reason }
      });
      return { message: 'Unchanged, unconnected imported records removed; audit history retained.' };
    })
  );
}

export async function getRecordsByKindByIdPrint(req, res) {
  const kind = v.choice(
    req.params.kind,
    ['quotations', 'orders', 'projects', 'invoices', 'service'],
    'record kind'
  );
  const html = await withCompany(
    req,
    kind === 'quotations' ? 'quotations.read' : 'workspace.read',
    async (db, ctx) => {
      const id = v.uuid(req.params.id),
        r = kind === 'quotations' ? await quoteRecord(db, id, { ctx }) : await c.record(db, ctx, kind, id);
      const lines =
        kind === 'quotations' ? await items(db, id) : r.terms?.items || r.snapshot?.terms?.items || [];
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'record.printed',
        target: id,
        metadata: { kind }
      });
      return printRecord(recordExport(kind, r, { lines }));
    }
  );
  res.set('Cache-Control', 'private, no-store').type('html').send(html);
}
