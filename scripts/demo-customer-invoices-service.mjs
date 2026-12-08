import { audit } from '../server/db/pool.js';
import { definitionId } from './local-marketplace-seed.mjs';

// Requests made against confirmed orders before the installation is complete.
const serviceExamples = [
  { issue: 'Please confirm which entrance the survey team should use.', status: 'awaiting_customer',
    update: 'Which gate is closest to the proposed installation area?' },
  { issue: 'Can I review the proposed panel layout before the fitting visit?', status: 'triaged',
    update: 'Your request for a layout review is with the planning desk.' },
  { issue: 'What access does the team need to the meter cupboard?', status: 'received' },
  { issue: 'Please move the survey to a morning appointment.', status: 'awaiting_customer',
    update: 'Please share two mornings when the site will be accessible.' },
  { issue: 'I need the proposed inverter dimensions to check the wall space.', status: 'triaged',
    update: 'The planning desk is checking the dimensions against your equipment schedule.' },
  { issue: 'Can the team take roof measurements while the building is occupied?', status: 'received' },
  { issue: 'Please confirm the delivery access requirements for the modules.', status: 'awaiting_customer',
    update: 'Please confirm whether a delivery vehicle can reach the building entrance.' },
  { issue: 'I would like a copy of the pre-installation checklist.', status: 'triaged',
    update: 'Your request for the site preparation checklist has been reviewed.' },
  { issue: 'Which documents should I have ready for the site survey?', status: 'received' },
  { issue: 'Could the proposed cable route avoid the shared stairway?', status: 'triaged',
    update: 'The planning desk has recorded your cable routing preference for review.' }
];

function hourLater(timestamp, asOf) {
  return new Date(Math.min(timestamp.getTime() + 60 * 60 * 1000, asOf.getTime()));
}
const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

async function history(db, company, kind, id, action, actor, at, notes, visible) {
  await db.query(`INSERT INTO operations_events
    (company_id,record_type,record_id,action,actor_id,created_at,notes,customer_visible)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [company, kind, id, action, actor, at, notes, visible]);
}

async function addInvoice(db, order, number) {
  const id = definitionId('demo-order/' + order.id + '/invoice');
  // Leave all later billing decisions on a sample order with the user who made them.
  if ((await db.query('SELECT 1 FROM customer_invoices WHERE id=$1 OR (company_id=$2 AND order_id=$3) LIMIT 1',
    [id, order.company_id, order.id])).rowCount) return 0;

  const partial = number % 3 === 0;
  const total = BigInt(order.total_paise);
  const amount = String(partial ? (total + 1n) / 2n : total);
  const allocation = {
    kind: partial ? 'partial' : 'full', label: partial ? 'First instalment (50%)' : 'Agreed order',
    amountPaise: amount, sourceOrderTotalPaise: String(total),
    notice: 'Operational gross allocation. Original order terms below are source agreement terms, not a partial-invoice tax breakdown.'
  };
  const snapshot = { terms: order.terms, billing_address: order.billing_address, order_reference: order.reference, allocation };
  const issuedAt = hourLater(order.confirmed_at, order.as_of);
  const reference = 'DEMO-INV-' + String(number).padStart(3, '0');
  await db.query(`INSERT INTO customer_invoices
    (id,company_id,order_id,contact_id,reference,snapshot,total_paise,issue_date,due_date,status,revision,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$8::date+$9::integer,'issued',2,$10)`,
    [id, order.company_id, order.id, order.contact_id, reference, snapshot, amount, indiaDate.format(issuedAt),
      partial ? 14 : 30, order.confirmed_at]);
  await history(db, order.company_id, 'invoices', id, 'drafted', order.owner_id, order.confirmed_at, '', false);
  await history(db, order.company_id, 'invoices', id, 'issue', order.owner_id, issuedAt, 'Sample invoice issued for this order.', false);
  await audit(db, { actor: order.owner_id, company: order.company_id, target: id, action: 'operations.demo_invoice_seeded' });
  return 1;
}

async function addService(db, customer, order, number) {
  const id = definitionId('demo-order/' + order.id + '/service');
  const example = serviceExamples[(number - 1) % serviceExamples.length];
  const stages = example.status === 'received' ? [] : ['triaged'];
  if (example.status === 'awaiting_customer') stages.push('awaiting_customer');
  const openedAt = hourLater(order.project_created_at, order.as_of);
  const reference = 'DEMO-SR-' + String(number).padStart(3, '0');
  const inserted = await db.query(`INSERT INTO service_requests
    (id,company_id,contact_id,order_id,reference,issue,priority,status,revision,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
    [id, order.company_id, order.contact_id, order.id, reference, example.issue,
      number % 3 === 0 ? 'low' : 'normal', example.status, 1 + stages.length, openedAt]);
  if (!inserted.rowCount) return 0;

  await history(db, order.company_id, 'service', id, 'customer_reported', customer.id, openedAt, example.issue, true);
  let updatedAt = openedAt;
  for (const stage of stages) {
    updatedAt = hourLater(updatedAt, order.as_of);
    await history(db, order.company_id, 'service', id, 'status_' + stage, order.owner_id, updatedAt, '', true);
  }
  if (example.update) {
    await history(db, order.company_id, 'service', id, 'customer_update', order.owner_id, updatedAt, example.update, true);
  }
  await audit(db, { actor: customer.id, company: order.company_id, target: id, action: 'operations.demo_service_seeded' });
  return 1;
}

export async function seedCustomerInvoicesAndService(db, customer, chains) {
  const added = { invoices: 0, service: 0 };
  for (const {number, orderId, projectId} of chains) {
    const { rows: [order] } = await db.query(`SELECT o.*, p.created_at AS project_created_at, now() AS as_of
      FROM business_orders o JOIN company_contacts c ON c.id=o.contact_id AND c.company_id=o.company_id
      JOIN installation_projects p ON p.order_id=o.id AND p.company_id=o.company_id AND p.contact_id=c.id
      WHERE o.id=$1 AND p.id=$2 AND c.user_id=$3 FOR UPDATE OF o`, [orderId, projectId, customer.id]);
    if (!order) throw new Error('The sample order, its installation and the demo customer must be linked.');
    if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status)) continue;
    added.invoices += await addInvoice(db, order, number);
    added.service += await addService(db, customer, order, number);
  }
  return added;
}
