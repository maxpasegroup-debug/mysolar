import { event, once, quantity } from '../server/operations/core.js';
import { indiaDay, shiftDay } from '../server/models/operations/work-reports.js';
import { customerQuote, items as quotationItems } from '../server/purchase/service.js';
import { seedOrdersAndProjects } from './demo-customer-orders-projects.mjs';
import { seedCustomerInvoicesAndService } from './demo-customer-invoices-service.mjs';
import { seedOwnerDelivery } from './demo-owner-delivery.mjs';

const prospects = [
  { key: 'bakery', name: 'Canal Street Bakery', site: 'Market Road, Edappally', kw: 6, stage: 'new', source: 'walk_in', next: 'Ask for the last electricity bill.', due: 0 },
  { key: 'library', name: 'Harbour Reading Room', site: 'Beach Road, Fort Kochi', kw: 3, stage: 'contacted', source: 'website', next: 'Confirm access for a roof survey.', due: -1 },
  { key: 'residence', name: 'Maya Nair', site: 'Park Lane, Kakkanad', kw: 4, stage: 'qualified', source: 'phone', next: 'Prepare a fixed-price proposal.', due: 2 },
  { key: 'works', name: 'North Yard Metalworks', site: 'Workshop Road, Kalamassery', kw: 12, stage: 'opportunity', source: 'referral', next: 'Review daytime load and payment milestones.', due: 1 },
  { key: 'studio', name: 'Waterfront Design Studio', site: 'Quay Road, Mattancherry', kw: 3, stage: 'won', source: 'website', next: '', due: null },
  { key: 'hall', name: 'Meadow Community Hall', site: 'Lake Road, Maradu', kw: 8, stage: 'lost', source: 'campaign', next: '', due: null }
];

async function seedContactsAndLeads(db, ctx, today) {
  const { companyId, customerId, contactId, ownerId, staff, ids } = ctx;
  const { rows: [customer] } = await db.query(`SELECT u.id,u.display_name,u.email,coalesce(p.phone,'') AS phone
    FROM users u LEFT JOIN customer_profiles p ON p.user_id=u.id WHERE u.id=$1 AND u.account_type='customer'`, [customerId]);
  if (!customer) throw new Error('The owner fixture needs its dedicated customer account.');
  await db.query(`INSERT INTO company_contacts(id,company_id,user_id,kind,name,email,phone,billing_address,service_address)
    VALUES ($1,$2,$3,'individual',$4,$5,$6,$7,$7)`,
  [contactId, companyId, customerId, customer.display_name, customer.email, customer.phone.replace(/\D/g, ''), 'Garden Road, Kakkanad, Kochi']);
  for (const [index, p] of prospects.entries()) {
    const contact = ids('contact/' + p.key);
    const lead = ids('lead/' + p.key);
    const site = p.site + ', Kochi';
    const requirement = p.kw + ' kW rooftop system';
    const assignee = index % 2 === 0 ? staff.sales : ownerId;
    const qualification = ['qualified', 'opportunity', 'won'].includes(p.stage)
      ? { requirement, siteAddress: site, capacity: p.kw + ' kW', timeframe: 'Within two months' } : {};
    await db.query(`INSERT INTO company_contacts(id,company_id,kind,name,email,billing_address,service_address)
      VALUES ($1,$2,$3,$4,$5,$6,$6)`, [contact, companyId, p.key === 'residence' ? 'individual' : 'business',
      p.name, p.key + '@owner-demo.invalid', site]);
    await db.query(`INSERT INTO crm_leads(id,company_id,contact_id,title,source,interest,location,assignee_id,stage,
      pipeline_step,priority,next_action,follow_up,qualification,lost_reason)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12,$13,$14)`, [
      lead, companyId, contact, p.name + ' · ' + requirement, p.source, requirement, site, assignee, p.stage,
      index % 2 ? 'high' : 'normal', p.next, p.due === null ? null : shiftDay(today, p.due), qualification,
      p.stage === 'lost' ? 'The committee deferred the installation until next year.' : ''
    ]);
    await db.query(`INSERT INTO lead_growth_records(lead_id,company_id,source_channel,first_response_at,last_response_at,
      response_reference,updated_by) VALUES ($1,$2,$3,CASE WHEN $4 THEN now() END,CASE WHEN $4 THEN now() END,$5,$6)`,
    [lead, companyId, p.source, p.stage !== 'new', p.stage === 'new' ? '' : 'Demo sales conversation ' + (index + 1), assignee]);
    await event(db, ctx, 'leads', lead, 'created', 'Local demonstration lead.');
  }
  return customer;
}

async function seedCatalogueOrders(db, ctx, today) {
  const { companyId, ownerId, quotationId, customerId, contactId, ids } = ctx;
  const { rows: [quote] } = await db.query(`SELECT q.* FROM quotation_versions q
    JOIN customer_enquiries e ON e.id=q.enquiry_id WHERE e.customer_id=$1 AND q.company_id=$2 AND q.id=$3
    AND q.status='sent' AND q.tax_mode<>'unknown' AND NOT q.estimated AND q.valid_until>=$4`,
  [customerId, companyId, quotationId, today]);
  if (!quote) throw new Error('The owner demo requires a current fixed-price quotation from its own company.');
  const items = await quotationItems(db, quotationId);
  if (!items.length) throw new Error('The owner demo quotation is missing its line items.');

  // A separate fictional walk-in sale adopts the same kit price. Only public commercial terms cross to that buyer.
  const counterQuote = {
    id: null, reference: 'SHOP-ORDER-101', version: 1, tax_mode: quote.tax_mode, totals: quote.totals,
    total_paise: quote.total_paise, delivery_paise: quote.delivery_paise, installation_paise: quote.installation_paise,
    charges_tax_rate: quote.charges_tax_rate, issuer_snapshot: quote.issuer_snapshot,
    included: 'Supply of the listed modules.', excluded: 'Installation and mounting accessories.',
    warranty: 'As per the supplied product terms.', timeframe: 'Collect from the Kochi depot.',
    payment_terms: 'Balance due on collection.', assumptions: '', installation_scope: 'Supply only.'
  };
  for (const entry of [
    { id: ids('order/draft'), contact: contactId, reference: 'OWNER-ORD-101', quote: customerQuote(quote),
      quotationId, source: 'issued_quotation', address: 'Garden Road, Kakkanad, Kochi' },
    { id: ids('order/shop'), contact: ids('contact/studio'), reference: counterQuote.reference, quote: counterQuote,
      quotationId: null, source: 'agreed_line_items', address: prospects.find(p => p.key === 'studio').site + ', Kochi' }
  ]) {
    const confirmed = entry.quotationId === null;
    await db.query(`INSERT INTO business_orders(id,company_id,contact_id,quotation_id,reference,terms,total_paise,
      billing_address,service_address,expected_date,owner_id,acceptance_mode,status,agreement_reference,agreement_notes,
      confirmed_by,confirmed_at,revision) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,'external',$11,$12,$13,
      CASE WHEN $14 THEN $10::uuid END,CASE WHEN $14 THEN now() END,$15)`, [
      entry.id, companyId, entry.contact, entry.quotationId, entry.reference, {source: entry.source, quote: entry.quote, items},
      quote.total_paise, entry.address, shiftDay(today, 7), ownerId, confirmed ? 'confirmed' : 'draft',
      confirmed ? 'DEMO-STUDIO-AGREEMENT' : '', confirmed ? 'Recorded sample counter sale for depot collection.' : '',
      confirmed, confirmed ? 3 : 1
    ]);
    for (const [index, line] of items.entries()) {
      await db.query(`INSERT INTO business_order_items(id,order_id,company_id,position,product_id,description,quantity_milli,unit,snapshot)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [ids('order-item/' + entry.reference + '/' + index), entry.id, companyId,
        index, line.product_id, line.description, String(quantity(line.quantity)), line.unit, line]);
    }
    await event(db, ctx, 'orders', entry.id, 'drafted');
    if (confirmed) {
      await event(db, ctx, 'orders', entry.id, 'request_confirmation', 'Depot sale prepared for review.');
      await event(db, ctx, 'orders', entry.id, 'confirm', 'Recorded sample agreement.', true);
    }
  }
}

// The caller owns the local database guard, tenant provisioning, transaction and seed lock.
export async function seedOwnerOperations(db, context) {
  const ctx = { ...context, userId: context.ownerId };
  const { companyId, ownerId, contactId, ids } = ctx;
  // Persist the bootstrap once. User actions such as cancellation, reassignment or reversal survive a rerun.
  return once(db, ctx, ids('seed/operations-v1'), 'local.demo.owner.operations', { companyId }, async () => {
    const { rows: [company] } = await db.query(`SELECT c.name,c.city FROM companies c
      JOIN company_memberships m ON m.company_id=c.id AND m.user_id=c.created_by
      WHERE c.id=$1 AND m.user_id=$2 AND m.role_id='owner' AND m.status='active'`, [companyId, ownerId]);
    if (!company) throw new Error('The owner fixture requires its dedicated company and owner membership.');
    const { day: today } = await indiaDay(db);
    const customer = await seedContactsAndLeads(db, ctx, today);
    await seedCatalogueOrders(db, ctx, today);
    const chains = await seedOrdersAndProjects(db, {
      customer, companyId, actorId: ownerId, contactId, city: company.city, companyName: company.name
    });
    await seedCustomerInvoicesAndService(db, customer, chains);
    await seedOwnerDelivery(db, ctx, chains, today);
    return { contacts: prospects.length + 1, leads: prospects.length, orders: chains.length + 2,
      projects: chains.length, invoices: chains.length + 1, service: chains.length, collections: 2 };
  });
}
