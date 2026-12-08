import * as operations from '../../operations/core.js';
import { salesPolicy } from '../business/people-sales.js';
import { audit } from '../../db/pool.js';
import { quotationLead, resolveQuotationSources } from '../../purchase/sources.js';
import { randomUUID } from 'node:crypto';
import * as s from '../../purchase/service.js';

export async function validDate(db, date) {
  if (
    !(await db.query("SELECT 1 WHERE $1::date>=(now() AT TIME ZONE 'Asia/Kolkata')::date", [date])).rowCount
  )
    throw s.conflict('Validity must be today or a future date in India time.');
}
export async function insertItems(db, ctx, id, items, previous = []) {
  const resolved = await resolveQuotationSources(db, ctx, items, previous);
  for (let i = 0; i < resolved.length; i++) {
    const x = resolved[i];
    await db.query(
      'INSERT INTO quotation_line_items(version_id,company_id,position,product_id,offer_id,offer_revision,product_snapshot,offer_snapshot,description,brand,model,specifications,quantity,unit,unit_price_paise,discount_paise,tax_rate,amounts) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)',
      [
        id,
        ctx.companyId,
        i,
        x.productId,
        x.offerId,
        x.offerRevision,
        x.productSnapshot,
        x.offerSnapshot,
        x.description,
        x.brand,
        x.model,
        x.specifications,
        x.quantity,
        x.unit,
        x.unitPricePaise,
        x.discountPaise,
        x.taxRate,
        x.amounts
      ]
    );
  }
}
export async function manualContext(db, ctx, id, { qualify = true } = {}) {
  operations.permit(ctx, 'crm.manage');
  const lead = await operations.record(db, ctx, 'leads', id, { write: true }),
    contact = await operations.relation(db, ctx, 'contacts', lead.contact_id);
  if (lead.enquiry_id) throw s.conflict('Use the existing marketplace enquiry for this lead.');
  if (qualify && lead.stage === 'lost') throw s.conflict('Reopen the lost lead explicitly before quoting.');
  const policy = await salesPolicy(db, ctx.companyId);
  if (
    qualify &&
    policy.qualification_required &&
    (!String(lead.qualification?.requirement || '').trim() ||
      !String(lead.qualification?.siteAddress || '').trim())
  )
    throw s.conflict('Save the manual lead requirement and site address first.');
  return {
    manual: true,
    id: null,
    status: 'open',
    preferred_version_id: null,
    leadId: lead.id,
    contactId: contact.id,
    title: lead.title,
    contact_snapshot: { name: contact.name },
    address: contact.service_address || lead.location,
    contact,
    lead
  };
}
export async function quoteContext(db, ctx, q, options = {}) {
  return q.manual_contact_id
    ? manualContext(db, ctx, q.source_lead_id, options)
    : s.receivedEnquiry(db, ctx, q.enquiry_id, true);
}
export async function contextLead(db, ctx, e) {
  return e.manual ? e.leadId : quotationLead(db, ctx, e.id);
}
export async function quoteEvent(db, ctx, e, event) {
  if (e.manual)
    await audit(db, {
      actor: ctx.userId,
      company: ctx.companyId,
      action: event.action,
      target: event.versionId,
      metadata: { sourceLeadId: e.leadId, contactId: e.contactId }
    });
  else await s.event(db, event);
}
export async function draftQuotation(db, ctx, data, e) {
  const enquiryId = e.id,
    leadId = await contextLead(db, ctx, e);
  await validDate(db, data.validUntil);
  if (e.preferred_version_id) throw s.conflict('Clear the customer preference before revising.');
  let group = (
    await db.query(
      'SELECT id FROM enquiry_quotations WHERE company_id=$2 AND ((enquiry_id=$1 AND $1::uuid IS NOT NULL) OR (manual_lead_id=$3 AND $1::uuid IS NULL))',
      [enquiryId, ctx.companyId, e.manual ? leadId : null]
    )
  ).rows[0];
  if (!group) {
    group = { id: randomUUID() };
    await db.query(
      'INSERT INTO enquiry_quotations(id,enquiry_id,company_id,manual_contact_id,manual_lead_id) VALUES($1,$2,$3,$4,$5)',
      [group.id, enquiryId, ctx.companyId, e.manual ? e.contactId : null, e.manual ? leadId : null]
    );
  }
  const previous = (
    await db.query('SELECT * FROM quotation_versions WHERE quotation_id=$1 ORDER BY version DESC LIMIT 1', [
      group.id
    ])
  ).rows[0];
  if (previous?.status === 'draft')
    throw s.conflict('An editable draft already exists. Open it from Quotations.');
  if (previous && previous.revision !== data.revision)
    throw s.conflict('The previous version changed. Refresh before revising.');
  const id = randomUUID();
  await db.query(
    `INSERT INTO quotation_versions(id,quotation_id,enquiry_id,company_id,version,previous_id,reference,valid_until,tax_mode,included,excluded,warranty,timeframe,payment_terms,assumptions,installation_scope,delivery_paise,installation_paise,charges_tax_rate,total_paise,totals,estimated,created_by,source_lead_id,manual_contact_id)
   VALUES(${Array.from({ length: 25 }, (_, i) => '$' + (i + 1)).join(',')})`,
    [
      id,
      group.id,
      enquiryId,
      ctx.companyId,
      (previous?.version || 0) + 1,
      previous?.id || null,
      data.reference,
      data.validUntil,
      data.taxMode,
      data.included,
      data.excluded,
      data.warranty,
      data.timeframe,
      data.paymentTerms,
      data.assumptions,
      data.installationScope,
      data.deliveryPaise,
      data.installationPaise,
      data.chargesTaxRate,
      data.totalPaise,
      data.totals,
      data.estimated,
      ctx.userId,
      leadId,
      e.manual ? e.contactId : null
    ]
  );
  await insertItems(db, ctx, id, data.items, previous ? await s.items(db, previous.id) : []);
  await quoteEvent(db, ctx, e, {
    enquiryId,
    companyId: ctx.companyId,
    actor: ctx.userId,
    action: 'quotation_drafted',
    versionId: id,
    customerVisible: false,
    metadata: { sourceLeadId: leadId, offerIds: data.items.map((x) => x.offerId).filter(Boolean) }
  });
  return { id, message: 'Private draft saved. Review it before sending.' };
}
