import { createHash, randomUUID } from 'node:crypto';
import { withCompany } from '../../tenancy/context.js';
import { withPlatform } from '../platform/index.js';
import { pool, audit } from '../../db/pool.js';
import { policy, requireFeature } from '../../commercial/policy.js';
import { config } from '../../config.js';
import { websiteText } from '../../utils/html.js';
import * as v from '../../validation.js';
import { HttpError } from '../../errors.js';
import { integer } from '../../marketplace/validation.js';
import { paged } from '../../marketplace/service.js';
import { enqueueMail } from '../../mail-queue.js';
import { renderWebsite } from '../../models/business/white-label.js';

const boosterPrefix = 'Sales Booster request: ';

export async function postCompaniesCurrentWhiteLabelRequests(req, res) {
  v.body(req.body, ['operationKey', 'message', 'contactPreference']);
  const key = v.uuid(req.body.operationKey),
    message = v.text(req.body.message, 'consultation request', 1000, 10),
    contact = v.choice(req.body.contactPreference, ['email', 'phone'], 'contact preference');
  res.status(201).json(
    await withCompany(req, 'company.manage', async (db, ctx) => {
      const fingerprint = createHash('sha256')
          .update(JSON.stringify([message, contact, ctx.userId]))
          .digest('hex'),
        old = (
          await db.query(
            'SELECT id,fingerprint,request_kind FROM white_label_requests WHERE company_id=$1 AND operation_key=$2',
            [ctx.companyId, key]
          )
        ).rows[0];
      if (old) {
        if (old.request_kind !== 'branding' || old.fingerprint !== fingerprint)
          throw new HttpError(409, 'REQUEST_CHANGED', 'This request key belongs to different content.');
        return {
          id: old.id,
          message: 'This consultation request was already recorded. No message delivery is implied.'
        };
      }
      const id = randomUUID();
      await db.query(
        'INSERT INTO white_label_requests(id,company_id,user_id,operation_key,fingerprint,message,contact_preference) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [id, ctx.companyId, ctx.userId, key, fingerprint, message, contact]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'white_label.request_recorded',
        target: id
      });
      return {
        id,
        message:
          'Consultation request recorded for platform review. No WhatsApp message, response, purchase or domain setup is confirmed.'
      };
    })
  );
}

export async function getCompaniesCurrentSalesBoosterRequests(req, res) {
  v.body(req.query, ['page'], []);
  const page = integer(Number(req.query.page ?? 1), 'page', 1, 10000);
  res.json(await withCompany(req, 'company.manage', async (db, ctx) => {
    const history = await paged(db, 'id,message,contact_preference,status,created_at', 'FROM white_label_requests',
      "company_id=$1 AND request_kind='sales_booster'", { values: [ctx.companyId] }, page, 'created_at DESC,id DESC');
    return { ...history, items: history.items.map(row => ({
      ...row, message: row.message.startsWith(boosterPrefix) ? row.message.slice(boosterPrefix.length) : row.message
    })) };
  }));
}

export async function postCompaniesCurrentSalesBoosterRequests(req, res) {
  v.body(req.body, ['operationKey', 'message', 'contactPreference']);
  const key = v.uuid(req.body.operationKey),
    details = v.text(req.body.message, 'request details', 1000, 10),
    contact = v.choice(req.body.contactPreference, ['email', 'phone'], 'contact preference');
  res.status(201).json(
    await withCompany(req, 'company.manage', async (db, ctx) => {
      const message = boosterPrefix + details,
        fingerprint = createHash('sha256')
          .update(JSON.stringify([message, contact, ctx.userId]))
          .digest('hex'),
        old = (
          await db.query(
            'SELECT id,fingerprint,request_kind FROM white_label_requests WHERE company_id=$1 AND operation_key=$2',
            [ctx.companyId, key]
          )
        ).rows[0];
      if (old) {
        if (old.request_kind !== 'sales_booster' || old.fingerprint !== fingerprint)
          throw new HttpError(
            409,
            'REQUEST_CHANGED',
            'This request key is already used for different details.'
          );
        return {
          id: old.id,
          emailQueued: false,
          message:
            'Your request is already recorded. Check the request status in the MY SOLAR team follow-up.'
        };
      }
      const id = randomUUID(),
        company = (await db.query('SELECT name,business_email FROM companies WHERE id=$1', [ctx.companyId]))
          .rows[0];
      await db.query(
        "INSERT INTO white_label_requests(id,company_id,user_id,operation_key,fingerprint,message,contact_preference,request_kind) VALUES($1,$2,$3,$4,$5,$6,$7,'sales_booster')",
        [id, ctx.companyId, ctx.userId, key, fingerprint, message, contact]
      );
      let emailQueued = false;
      if (config.mailEnabled && config.dataEncryptionKey) {
        await enqueueMail(db, {
          kind: 'sales_booster',
          userId: ctx.userId,
          companyId: ctx.companyId,
          email: 'hello@talkinlabs.com',
          referenceHash: id,
          subject: 'MY SOLAR Sales Booster request · ' + company.name,
          text: `A company requested a Sales Booster consultation.\n\nCompany: ${company.name}\nCompany email: ${company.business_email || 'Not supplied'}\nRequest: ${details}\n\nOpen the MY SOLAR platform request panel to review and respond.`,
          expiresAt: new Date(Date.now() + 30 * 86400000)
        });
        emailQueued = true;
      }
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'sales_booster.request_recorded',
        target: id,
        metadata: { emailQueued, contactPreference: contact }
      });
      return {
        id,
        emailQueued,
        message: emailQueued
          ? 'Request saved for MY SOLAR review. A notification email was queued for hello@talkinlabs.com; this does not confirm delivery. No WhatsApp message was sent.'
          : 'Request saved in the MY SOLAR team review panel. Email delivery is not configured, and no WhatsApp message was sent.'
      };
    })
  );
}

export async function getPlatformWhiteLabelRequests(req, res) {
  return res.json(
    await withPlatform(req, 'platform.companies.read', async (db) => ({
      items: (
        await db.query(
          "SELECT r.id,r.company_id,c.name,r.message,r.contact_preference,r.status,r.created_at,(SELECT j.status FROM mail_jobs j WHERE j.kind='sales_booster' AND j.reference_hash=r.id::text ORDER BY j.created_at DESC LIMIT 1) AS email_status FROM white_label_requests r JOIN companies c ON c.id=r.company_id ORDER BY r.created_at DESC LIMIT 100"
        )
      ).rows
    }))
  );
}

export async function postPlatformWhiteLabelRequestsById(req, res) {
  v.body(req.body, ['status', 'reason']);
  const status = v.choice(req.body.status, ['new', 'reviewing', 'closed'], 'review status'),
    reason = v.text(req.body.reason, 'reason', 500, 10);
  res.json(
    await withPlatform(req, 'platform.onboarding.review', async (db, ctx) => {
      const old = (
        await db.query('SELECT status FROM white_label_requests WHERE id=$1 FOR UPDATE', [
          v.uuid(req.params.id)
        ])
      ).rows[0];
      if (!old) throw new HttpError(404, 'NOT_FOUND', 'Request not found.');
      await db.query('UPDATE white_label_requests SET status=$1 WHERE id=$2', [status, req.params.id]);
      await audit(db, {
        actor: ctx.userId,
        action: 'white_label.request_reviewed',
        target: req.params.id,
        metadata: { previous: old.status, status, reason }
      });
      return { message: 'Review state recorded. No external contact or payment is implied.' };
    })
  );
}

export async function getCompaniesCurrentWebsite(req, res) {
  return res.json(
    await withCompany(req, 'company.brand.read', async (db, ctx) => {
      const row = (
        await db.query(
          'SELECT w.*,v.template,v.content FROM company_websites w LEFT JOIN website_versions v ON v.id=w.draft_version_id AND v.company_id=w.company_id WHERE w.company_id=$1',
          [ctx.companyId]
        )
      ).rows[0];
      return {
        website: row || null,
        templates: ['warm', 'clean'],
        domainProvisioningAvailable: false,
        notice:
          'Publish a reviewed page on the platform first. No custom domain is connected by saving or publishing.'
      };
    })
  );
}

export async function postCompaniesCurrentWebsiteDraft(req, res) {
  v.body(req.body, ['revision', 'template', 'title', 'introduction', 'about']);
  const d = req.body;
  if (!Number.isSafeInteger(d.revision) || d.revision < 0)
    throw new HttpError(400, 'INVALID_REVISION', 'Refresh the page first.');
  const template = v.choice(d.template, ['warm', 'clean'], 'template'),
    content = {
      title: v.text(websiteText(d.title), 'headline', 150),
      introduction: v.text(websiteText(d.introduction), 'introduction', 500),
      about: v.text(websiteText(d.about), 'about your company', 1000)
    };
  res.status(201).json(
    await withCompany(req, 'company.brand.manage', async (db, ctx) => {
      requireFeature(await policy(db, ctx.companyId), 'white_label');
      const row = (
        await db.query('SELECT revision FROM company_websites WHERE company_id=$1 FOR UPDATE', [
          ctx.companyId
        ])
      ).rows[0];
      if ((row?.revision || 0) !== d.revision)
        throw new HttpError(409, 'REVISION_CHANGED', 'This draft changed. Refresh it first.');
      const brand = (
        await db.query(
          'SELECT public_name,logo_url,primary_color,secondary_color,accent_color,public_email,public_phone FROM company_branding WHERE company_id=$1',
          [ctx.companyId]
        )
      ).rows[0];
      const saved = { ...content, brand };
      const id = randomUUID();
      await db.query(
        'INSERT INTO website_versions(id,company_id,template,content,created_by) VALUES($1,$2,$3,$4,$5)',
        [id, ctx.companyId, template, saved, ctx.userId]
      );
      await db.query(
        'INSERT INTO company_websites(company_id,draft_version_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET draft_version_id=excluded.draft_version_id,revision=company_websites.revision+1',
        [ctx.companyId, id]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'website.draft_saved',
        target: id
      });
      return { id, message: 'Private website draft saved. It is not published or connected to a domain.' };
    })
  );
}

export async function postCompaniesCurrentWebsitePublish(req, res) {
  v.body(req.body, ['revision', 'publish', 'confirm']);
  if (req.body.confirm !== true || typeof req.body.publish !== 'boolean')
    throw new HttpError(400, 'CONFIRMATION_REQUIRED', 'Confirm the exact publication action.');
  res.json(
    await withCompany(req, 'company.brand.manage', async (db, ctx) => {
      const row = (
        await db.query('SELECT * FROM company_websites WHERE company_id=$1 FOR UPDATE', [ctx.companyId])
      ).rows[0];
      if (!row || row.revision !== req.body.revision)
        throw new HttpError(409, 'REVISION_CHANGED', 'Refresh the saved website first.');
      if (req.body.publish) {
        requireFeature(await policy(db, ctx.companyId), 'white_label');
        if (ctx.lifecycle !== 'active' || !row.draft_version_id)
          throw new HttpError(
            409,
            'ACTIVATION_REQUIRED',
            'Activate the company and save a draft before publication.'
          );
      }
      await db.query(
        'UPDATE company_websites SET published_version_id=$1,revision=revision+1 WHERE company_id=$2',
        [req.body.publish ? row.draft_version_id : null, ctx.companyId]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: req.body.publish ? 'website.published' : 'website.unpublished',
        target: row.draft_version_id
      });
      return {
        message: req.body.publish
          ? 'Page published on the platform URL. No custom-domain setup occurred.'
          : 'Page unpublished; saved versions retained.',
        publicPath: req.body.publish ? '/sites/' + ctx.companyId : null
      };
    })
  );
}

export async function getCompaniesCurrentWebsitePreview(req, res) {
  const html = await withCompany(req, 'company.brand.read', async (db, ctx) => {
    const row = (
      await db.query(
        'SELECT v.template,v.content,v.company_id,b.public_name,b.logo_url,b.primary_color,b.secondary_color,b.accent_color,b.public_email,b.public_phone FROM company_websites w JOIN website_versions v ON v.id=w.draft_version_id AND v.company_id=w.company_id JOIN company_branding b ON b.company_id=w.company_id WHERE w.company_id=$1',
        [ctx.companyId]
      )
    ).rows[0];
    if (!row) throw new HttpError(404, 'NOT_FOUND', 'Save a website draft first.');
    return renderWebsite(row, { preview: true });
  });
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' }).type('html').send(html);
}

export async function getSitesById(req, res) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))
    return res.status(404).send('Website unavailable.');
  const row = (
    await pool.query(
      "SELECT v.template,v.content,v.company_id,b.public_name,b.logo_url,b.primary_color,b.secondary_color,b.accent_color,b.public_email,b.public_phone FROM company_websites w JOIN website_versions v ON v.id=w.published_version_id AND v.company_id=w.company_id JOIN company_branding b ON b.company_id=w.company_id JOIN companies c ON c.id=w.company_id WHERE w.company_id=$1 AND c.status='active' AND c.lifecycle='active' AND commercial_public_allowed(c.id,'white_label')",
      [req.params.id]
    )
  ).rows[0];
  if (!row) return res.status(404).set('Cache-Control', 'no-store').send('Website unavailable.');
  res
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(renderWebsite(row, { canonicalPath: '/sites/' + row.company_id }));
}

export async function getPlatformCosts(req, res) {
  return res.json(
    await withPlatform(req, 'platform.commercial.read', async (db) => ({
      items: (
        await db.query(
          'SELECT id,period_start,period_end,category,amount_paise,currency,evidence_reference,created_at FROM platform_cost_entries ORDER BY created_at DESC LIMIT 100'
        )
      ).rows,
      totals: (
        await db.query(
          'SELECT currency,sum(amount_paise)::text AS amount_paise FROM platform_cost_entries GROUP BY currency'
        )
      ).rows,
      notice: 'Actual entered costs only; no revenue, margin or external provider charge is inferred.'
    }))
  );
}

export async function postPlatformCosts(req, res) {
  v.body(req.body, ['periodStart', 'periodEnd', 'category', 'amountPaise', 'currency', 'evidenceReference']);
  const d = req.body;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(d.periodStart) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(d.periodEnd) ||
    Number.isNaN(Date.parse(d.periodStart)) ||
    Number.isNaN(Date.parse(d.periodEnd)) ||
    d.periodEnd < d.periodStart ||
    new Date(d.periodStart).toISOString().slice(0, 10) !== d.periodStart ||
    new Date(d.periodEnd).toISOString().slice(0, 10) !== d.periodEnd ||
    typeof d.amountPaise !== 'string' ||
    !/^\d{1,13}$/.test(d.amountPaise)
  )
    throw new HttpError(
      400,
      'INVALID_COST',
      'Enter valid dates and a nonnegative actual amount in minor currency units.'
    );
  const category = v.text(d.category, 'cost category', 80),
    currency = v.choice(d.currency, ['INR', 'USD', 'EUR', 'GBP', 'AED'], 'currency'),
    reference = v.text(d.evidenceReference, 'evidence reference', 150, 5);
  res.status(201).json(
    await withPlatform(req, 'platform.commercial.settings', async (db, ctx) => {
      const id = randomUUID();
      await db.query(
        'INSERT INTO platform_cost_entries(id,period_start,period_end,category,amount_paise,currency,evidence_reference,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [id, d.periodStart, d.periodEnd, category, d.amountPaise, currency, reference, ctx.userId]
      );
      await audit(db, {
        actor: ctx.userId,
        action: 'commercial.cost_recorded',
        target: id,
        metadata: {
          periodStart: d.periodStart,
          periodEnd: d.periodEnd,
          category,
          amountPaise: d.amountPaise,
          currency,
          reference
        }
      });
      return {
        id,
        message: 'Actual cost recorded. No payment, provider reconciliation or revenue was created.'
      };
    })
  );
}
