import { ensureSeedPublisher, requireLocalDatabase } from './local-marketplace-seed.mjs';
import { items as quotationItems, eligibleRecipients } from '../server/purchase/service.js';
import { quote } from '../server/purchase/validation.js';
import { insertItems } from '../server/models/purchase/company.js';
import { reviewDraft } from '../server/purchase/review.js';
import { seedOwnerStock } from './demo-owner-stock.mjs';

const products = [
  { key: 'panel', category: 'solar-panels', name: 'Monocrystalline solar panel · 450 W', model: 'DM-450', unit: 'panel', price: 9500, cost: 7100, attributes: { rated_watts: 450 } },
  { key: 'inverter', category: 'inverters', name: 'Hybrid solar inverter · 3 kW', model: 'HY-3K', unit: 'unit', price: 38500, cost: 29500, attributes: { capacity_kw: 3, operating_mode: 'Hybrid' } },
  { key: 'battery', category: 'batteries', name: '12.8 V lithium iron phosphate battery · 100 Ah', model: 'LFP-100', unit: 'unit', price: 20500, cost: 15600, attributes: { voltage_v: 12.8, capacity_ah: 100 } },
  { key: 'rail', category: 'mounting', name: 'Aluminium module mounting rail · 2.4 m', model: 'MR-24', unit: 'unit', price: 1120, cost: 840, attributes: {} }
];

async function seedListings(db, { companyId, ownerId, productId, ids }) {
  const publisher = await ensureSeedPublisher(db);
  const listings = {};
  for (const spec of products) {
    const id = spec.key === 'panel' ? productId : ids('product/' + spec.key);
    const offerId = ids('offer/' + spec.key);
    const published = spec.key !== 'rail';
    await db.query(`INSERT INTO catalogue_products
      (id,category_id,name,brand,model,description,unit,attributes,status,public_visible,schema_revision,
       demo_price_paise,created_by,published_by,published_at,source_note)
      SELECT $1,id,$3,'Daylight Demo',$4,$5,$6,$7,'published',true,revision,$8,$9,$9,now(),'Local owner workspace fixture'
      FROM catalogue_categories WHERE slug=$2 AND active ON CONFLICT (id) DO NOTHING`,
    [id, spec.category, spec.name, spec.model, spec.name + ' for residential rooftop installations (demo).',
      spec.unit, spec.attributes, spec.price * 100, publisher]);

    const offer = await db.query(`INSERT INTO distributor_offers
      (id,company_id,product_id,distributor_sku,price_mode,price_paise,price_unit,tax_mode,tax_rate,
       availability,minimum_order,public_terms,terms_confirmed,status,published,approved_revision,
       approved_product_revision,reviewed_by,reviewed_at,created_by)
      SELECT $1,$2,id,$4,'price_available',$5,unit,'inclusive',5,'on_request',1,
        'Supply only. Delivery and installation can be quoted separately.',true,
        CASE WHEN $6 THEN 'approved' ELSE 'draft' END,$6,CASE WHEN $6 THEN 1 END,
        CASE WHEN $6 THEN revision END,CASE WHEN $6 THEN $7::uuid END,CASE WHEN $6 THEN now() END,$8
      FROM catalogue_products WHERE id=$3 ON CONFLICT (company_id,product_id) DO NOTHING
      RETURNING approved_product_revision`, [offerId, companyId, id, spec.model, spec.price * 100, published, publisher, ownerId]);
    if (published && offer.rowCount) {
      await db.query(`INSERT INTO offer_reviews
        (offer_id,company_id,actor_user_id,previous_state,new_state,reason,offer_revision,product_revision)
        VALUES ($1,$2,$3,'pending','approved','Sample catalogue review for the local owner workspace',1,$4)`,
      [offerId, companyId, publisher, offer.rows[0].approved_product_revision]);
    }
    listings[spec.key] = { ...spec, id, offerId };
  }
  return listings;
}

const requests = [
  { key: 'rooftop', title: 'Six panels for a family rooftop', item: 'panel', quantity: 6, quote: 'issued', daysAgo: 9, reference: 'OWNER-Q-001' },
  { key: 'storage', title: 'Battery storage for the evening shift', item: 'battery', quantity: 2, quote: 'issued', daysAgo: 6, reference: 'OWNER-Q-002' },
  { key: 'backup', title: 'Hybrid inverter for a home office', item: 'inverter', quantity: 1, quote: 'review', daysAgo: 4, reference: 'OWNER-Q-003' },
  { key: 'extension', title: 'Add four panels to an existing array', item: 'panel', quantity: 4, quote: 'draft', daysAgo: 3, reference: 'OWNER-Q-004' },
  { key: 'site', title: 'Confirm inverter sizing before a site visit', item: 'inverter', quantity: 1, quote: null, daysAgo: 1 }
];

async function addQuotation(db, ctx, request, product, enquiry, issuer, timeline) {
  const { companyId, customerId, staff, ids } = ctx;
  const id = request.key === 'rooftop' ? ctx.quotationId : ids('quotation/' + request.key);
  const threadId = ids('quotation-thread/' + request.key);
  const sent = request.quote === 'issued';
  const validUntil = (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date + 30)::text AS day")).rows[0].day;
  const value = quote({
    revision: 1, reference: request.reference, validUntil, taxMode: 'inclusive', estimated: false,
    items: [{ productId: product.id, offerId: product.offerId, offerRevision: 1, description: product.name,
      brand: 'Daylight Demo', model: product.model, specifications: '', quantity: String(request.quantity),
      unit: product.unit, unitPrice: String(product.price), discount: '0', taxRate: '5' }],
    delivery: '0', installation: '0', chargesTaxRate: '0', included: 'Supply of the specified equipment.',
    excluded: 'Installation and electrical alterations.', warranty: 'Sample equipment terms supplied at handover.',
    timeframe: 'Dispatch within five business days after confirmation.', paymentTerms: 'Payable on delivery.',
    assumptions: 'Collection from the Kochi warehouse.', installationScope: 'Equipment supply only.'
  });
  await db.query('INSERT INTO enquiry_quotations(id,enquiry_id,company_id,created_at) VALUES ($1,$2,$3,$4)',
    [threadId, enquiry.id, companyId, timeline.drafted]);
  const customer = { name: enquiry.contact_snapshot.name, title: enquiry.title, address: enquiry.address,
    state: enquiry.state, district: enquiry.district, pin: enquiry.pin, requested_item: product.name };
  await db.query(`INSERT INTO quotation_versions
    (id,quotation_id,enquiry_id,company_id,version,reference,quote_date,valid_until,tax_mode,issuer_snapshot,
     customer_snapshot,included,excluded,warranty,timeframe,payment_terms,assumptions,installation_scope,
     charges_tax_rate,total_paise,totals,status,revision,sent_at,created_by,created_at)
    VALUES ($1,$2,$3,$4,1,$5,($6::timestamptz AT TIME ZONE 'Asia/Kolkata')::date,$7,$8,$9,$10,$11,$12,
      $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
  [id, threadId, enquiry.id, companyId, value.reference, sent ? timeline.issued : timeline.drafted,
    value.validUntil, value.taxMode, sent ? issuer : {}, sent ? customer : {}, value.included, value.excluded,
    value.warranty, value.timeframe, value.paymentTerms, value.assumptions, value.installationScope,
    value.chargesTaxRate, value.totalPaise, value.totals, sent ? 'sent' : 'draft', sent ? 2 : 1,
    sent ? timeline.issued : null, staff.sales, timeline.drafted]);
  await insertItems(db, { companyId }, id, value.items);
  await recordEvent(db, enquiry.id, companyId, staff.sales, 'quotation_drafted', timeline.drafted, id, false);
  if (sent) await recordEvent(db, enquiry.id, companyId, staff.sales, 'quotation_issued', timeline.issued, id);
  if (request.quote === 'review') {
    await reviewDraft(db, { companyId, userId: staff.sales, permissions: ['quotations.manage'] },
      { id, company_id: companyId, enquiry_id: enquiry.id, status: 'draft', revision: 1, created_by: staff.sales },
      'submit', 'Confirm the inverter pricing before issuing this sample.');
  }
  if (request.key === 'storage') {
    await db.query(`INSERT INTO workflow_notifications(id,user_id,enquiry_id,version_id,message)
      VALUES ($1,$2,$3,$4,'Your battery storage quotation is ready to review.')`,
    [ids('notification/storage-issued'), customerId, enquiry.id, id]);
  }
  if (request.key === 'rooftop') {
    const template = { tax_mode: value.taxMode, delivery_paise: value.deliveryPaise, installation_paise: value.installationPaise,
      charges_tax_rate: value.chargesTaxRate, included: value.included, excluded: value.excluded, warranty: value.warranty,
      timeframe: value.timeframe, payment_terms: value.paymentTerms, assumptions: value.assumptions,
      installation_scope: value.installationScope, estimated: value.estimated };
    await db.query(`INSERT INTO quotation_templates(id,company_id,name,quote,items,created_by)
      VALUES ($1,$2,'Residential panel supply', $3,$4,$5)`,
    [ids('template/panels'), companyId, template, JSON.stringify(await quotationItems(db, id)), staff.sales]);
  }
}

function recordEvent(db, enquiryId, companyId, actor, action, date, versionId = null, visible = true) {
  return db.query(`INSERT INTO enquiry_events(enquiry_id,company_id,actor_id,action,created_at,version_id,customer_visible)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [enquiryId, companyId, actor, action, date, versionId, visible]);
}

async function seedEnquiries(db, ctx, listings) {
  const { companyId, customerId, staff, ids } = ctx;
  const { rows: [customer] } = await db.query('SELECT display_name FROM users WHERE id=$1', [customerId]);
  for (const request of requests) {
    const id = ids('enquiry/' + request.key);
    // Each sample thread is inserted with its children in the caller's transaction.
    // Rerunning after staff have edited a draft, changed its status or withdrawn an offer preserves that work.
    if ((await db.query('SELECT 1 FROM customer_enquiries WHERE id=$1 AND customer_id=$2', [id, customerId])).rowCount) continue;
    const product = listings[request.item];
    const [vendor] = await eligibleRecipients(db, { companyIds: [companyId], offerId: product.offerId,
      productId: product.id, location: { state: 'kerala', district: 'ernakulam' } });
    const { rows: [issuer] } = await db.query('SELECT name,public_email,public_phone FROM marketplace_vendors WHERE id=$1', [companyId]);
    const created = Date.now() - request.daysAgo * 86400000;
    const timeline = { submitted: new Date(created), viewed: new Date(created + 3600000),
      drafted: new Date(created + 7200000), issued: new Date(created + 10800000) };
    const sent = request.quote === 'issued';
    const enquiry = (await db.query(`INSERT INTO customer_enquiries
      (id,customer_id,submission_key,title,requested_item,product_id,offer_id,category_id,quantity,unit,
       project_type,state,district,pin,locality,address,requirements,contact_method,contact_snapshot,
       timeframe,distribution_mode,status,revision,created_at,updated_at)
      SELECT $1,$2,$3,$4,name,id,$6,category_id,$7,unit,'rooftop_home','Kerala','Ernakulam','682001',
        'Fort Kochi','Demo site, Fort Kochi','Please itemize supply and installation.','in_app',$8,
        'Within a month','direct',$9,$10,$11,$12 FROM catalogue_products WHERE id=$5 RETURNING *`,
    [id, customerId, ids('submission/' + request.key), request.title, product.id, product.offerId, request.quantity,
      { name: customer.display_name, method: 'in_app' }, sent ? 'quotation_received' : 'sent', sent ? 2 : 1,
      timeline.submitted, sent ? timeline.issued : timeline.submitted])).rows[0];
    await db.query(`INSERT INTO enquiry_recipients(enquiry_id,company_id,vendor_snapshot,created_at,viewed_at)
      VALUES ($1,$2,$3,$4,$5)`, [id, companyId, vendor, timeline.submitted, request.quote ? timeline.viewed : null]);
    await recordEvent(db, id, null, customerId, 'submitted', timeline.submitted);
    await recordEvent(db, id, companyId, customerId, 'distributed', timeline.submitted);
    if (request.quote) {
      await recordEvent(db, id, companyId, staff.sales, 'distributor_viewed', timeline.viewed);
      await addQuotation(db, ctx, request, product, enquiry, issuer, timeline);
    } else {
      await db.query(`INSERT INTO enquiry_messages(id,enquiry_id,company_id,author_id,author_side,kind,body)
        VALUES ($1,$2,$3,$4,'customer','message','Could your team visit on a weekday afternoon?')`,
      [ids('message/site'), id, companyId, customerId]);
      await db.query(`INSERT INTO workflow_notifications(id,user_id,company_id,enquiry_id,message)
        VALUES ($1,$2,$3,$4,'A customer asked about a weekday site visit.')`,
      [ids('notification/site-visit'), ctx.ownerId, companyId, id]);
    }
  }
}

export async function seedOwnerCommercial(db, ctx) {
  requireLocalDatabase();
  const listings = await seedListings(db, ctx);
  await seedEnquiries(db, ctx, listings);
  await seedOwnerStock(db, ctx, listings);
}
