import { event } from '../server/operations/core.js';
import { shiftDay } from '../server/models/operations/work-reports.js';
import { definitionId } from './local-marketplace-seed.mjs';

async function seedFinance(db, ctx, chains, today) {
  const { companyId, staff, ids } = ctx;
  const shopOrderId = ids('order/shop');
  const { rows: [order] } = await db.query('SELECT * FROM business_orders WHERE id=$1 AND company_id=$2', [shopOrderId, companyId]);
  const draftId = ids('invoice/shop');
  const allocation = { kind: 'full', label: 'Module supply', amountPaise: order.total_paise,
    sourceOrderTotalPaise: order.total_paise, notice: 'Gross allocation for the agreed order.' };
  await db.query(`INSERT INTO customer_invoices(id,company_id,order_id,contact_id,reference,snapshot,total_paise,due_date)
    VALUES ($1,$2,$3,$4,'OWNER-INV-101',$5,$6,$7)`, [draftId, companyId, shopOrderId, order.contact_id,
    {terms: order.terms, billing_address: order.billing_address, order_reference: order.reference, allocation},
    order.total_paise, shiftDay(today, 21)]);
  await event(db, ctx, 'invoices', draftId, 'drafted', 'Prepared for invoice review before collection.');
  // Both original ledgers and their reversals use integer paise. Leave one issued invoice partially settled.
  for (const [index, chain] of chains.slice(0, 2).entries()) {
    const { rows: [invoice] } = await db.query(`SELECT id,total_paise FROM customer_invoices
      WHERE company_id=$1 AND order_id=$2 AND status='issued'`, [companyId, chain.orderId]);
    const amount = index === 0 ? BigInt(invoice.total_paise) / 2n : BigInt(invoice.total_paise);
    await db.query(`INSERT INTO customer_collections(id,company_id,invoice_id,amount_paise,method,external_reference,
      collected_on,reason,actor_id) VALUES ($1,$2,$3,$4,'bank_transfer',$5,$6,$7,$8)`, [
      ids('collection/' + chain.number), companyId, invoice.id, String(amount), 'DEMO-RECEIPT-' + chain.number,
      today, 'Fictional receipt against the sample installation invoice.', staff.accounts
    ]);
    await event(db, { ...ctx, userId: staff.accounts }, 'invoices', invoice.id, 'collection_recorded');
  }
  await db.query(`INSERT INTO order_advances(id,company_id,order_id,amount_paise,method,external_reference,
    posted_on,reason,actor_id) VALUES ($1,$2,$3,250000,'cash','DEMO-SHOP-DEPOSIT',$4,$5,$6)`,
  [ids('advance/shop'), companyId, shopOrderId, today, 'Sample deposit received with the module collection order.', staff.accounts]);
  await event(db, { ...ctx, userId: staff.accounts }, 'orders', shopOrderId, 'advance_recorded', 'Sample deposit received.');
  await db.query(`INSERT INTO project_expenses(id,company_id,project_id,category,amount_paise,external_reference,
    evidence_reference,posted_on,reason,actor_id) VALUES ($1,$2,$3,'travel',85000,'DEMO-TRAVEL-101',
    'DEMO-TRAVEL-VOUCHER-101',$4,'Transport for the sample roof survey.',$5)`,
  [ids('expense/survey'), companyId, chains[0].projectId, today, staff.accounts]);
}

async function seedProjectWork(db, ctx, chains, today) {
  const { companyId, ownerId, contactId, staff, ids } = ctx;
  const tasks = [
    { key: 'date', chain: 0, stage: 'schedule', title: 'Confirm the installation window', detail: 'Agree the visit date and access arrangements with the customer.', user: ownerId, due: 0, status: 'open' },
    { key: 'design', chain: 2, stage: 'design', title: 'Review the inverter layout', detail: 'Check the proposed cable route against the survey drawing.', user: staff.supervisor, due: -1, status: 'in_progress' },
    { key: 'survey', chain: 3, stage: 'survey', title: 'Measure the cottage roof', detail: 'Record usable roof area and morning shading.', user: staff.field_engineer, due: 1, status: 'open' },
    { key: 'access', chain: 4, stage: 'materials', title: 'Resolve the equipment layout', detail: 'Obtain the revised drawing before finalising the mounting plan.', user: ownerId, due: -2, status: 'blocked', blocker: 'Awaiting the updated equipment layout.' },
    { key: 'equipment', chain: 5, stage: 'design', title: 'Check the equipment specification', detail: 'Review module and inverter compatibility with the project manager.', user: staff.field_engineer, due: 2, status: 'in_progress' }
  ];
  for (const task of tasks) {
    const { projectId, orderId } = chains[task.chain];
    const id = ids('task/' + task.key);
    await db.query(`INSERT INTO project_assignments(project_id,company_id,user_id) VALUES ($1,$2,$3)
      ON CONFLICT (project_id,user_id) DO NOTHING`, [projectId, companyId, task.user]);
    await db.query(`UPDATE project_milestones SET assignee_id=$4 WHERE project_id=$1 AND company_id=$2 AND code=$3`,
    [projectId, companyId, task.stage, task.user]);
    await db.query(`INSERT INTO business_tasks(id,company_id,title,description,contact_id,order_id,project_id,assignee_id,
      priority,due_date,status,milestone_code,blocker_reason,revision) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [id, companyId, task.title, task.detail, contactId, orderId, projectId, task.user,
      task.due < 0 ? 'high' : 'normal', shiftDay(today, task.due), task.status, task.stage, task.blocker || '', task.status === 'open' ? 1 : 2]);
    await event(db, ctx, 'tasks', id, 'assigned');
    if (task.status !== 'open') await event(db, { ...ctx, userId: task.user }, 'tasks', id, 'status_' + task.status, task.blocker || '');
  }
  await db.query(`INSERT INTO task_checklist(id,company_id,task_id,label) VALUES
    ($1,$2,$3,'Confirm the site contact'),($4,$2,$3,'Record the agreed visit window')`,
  [ids('checklist/contact'), companyId, ids('task/date'), ids('checklist/window')]);

  const applicationExamples = [
    { key: 'loan', reference: 'OWNER-LOAN-101', institution: 'Harbour Cooperative (Demo)', programme: 'Rooftop finance',
      stage: 'preparing', requested: '8000000', due: 0, next: 'Collect the customer’s consumption estimate.' },
    { key: 'subsidy', reference: 'OWNER-SUB-101', institution: 'District Energy Desk (Demo)', programme: 'Sample residential support',
      stage: 'under_review', requested: '3500000', due: 3, next: 'Check the supplied application reference.' }
  ];
  for (const [index, app] of applicationExamples.entries()) {
    const submitted = app.stage === 'under_review';
    await db.query(`INSERT INTO funding_applications(id,company_id,contact_id,project_id,kind,reference,institution,programme,
      status,requested_paise,assignee_id,follow_up,next_action,created_by,submitted_on,application_reference)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`, [
      ids('funding/' + app.key), companyId, contactId, chains[index].projectId, app.key, app.reference,
      app.institution, app.programme, app.stage, app.requested, staff.accounts, shiftDay(today, app.due), app.next, ownerId,
      submitted ? shiftDay(today, -2) : null, submitted ? 'DEMO-SUBMISSION-101' : ''
    ]);
  }
}

async function seedServiceAndReports(db, ctx, chains, today) {
  const { companyId, ownerId, contactId, staff, ids } = ctx;
  const chain = chains[1]; // This order has a triaged layout request and a project with a completed survey.
  const serviceId = definitionId('demo-order/' + chain.orderId + '/service');
  await db.query(`UPDATE service_requests SET assignee_id=$3,status='assigned',follow_up=$4,revision=revision+1
    WHERE id=$1 AND company_id=$2 AND status='triaged'`, [serviceId, companyId, staff.field_engineer, today]);
  await event(db, ctx, 'service', serviceId, 'status_assigned', 'Field engineer assigned to review the layout.', true);
  await db.query(`INSERT INTO equipment_assets(id,company_id,order_id,category,brand,model,serial,warranty_terms,recorded_by)
    VALUES ($1,$2,$3,'Inverter','Harbour Demo','Grid 5K','OWNER-DEMO-INV-5001','Sample supplier warranty starts on commissioning.',$4)`,
  [ids('equipment/inverter'), companyId, chain.orderId, ownerId]);
  await db.query(`INSERT INTO service_contracts(id,company_id,order_id,contact_id,reference,terms,start_at,end_at,next_visit,created_by)
    VALUES ($1,$2,$3,$4,'OWNER-AMC-101','Site preparation and two equipment inspections during the first year.',$5,$6,$7,$8)`,
  [ids('service-contract/site'), companyId, chain.orderId, contactId, today, shiftDay(today, 364), shiftDay(today, 7), ownerId]);

  const reports = [
    [ownerId, 'owner', 'Reviewed the open installation dates and supplier commitments.', 'Confirm site access with the field team.'],
    [staff.sales, 'sales', 'Collected the customer brief for the bakery rooftop system.', 'Request a copy of the latest electricity bill.'],
    [staff.field_engineer, 'field', 'Prepared the equipment list for the upcoming roof survey.', 'Measure the proposed array area at the site.']
  ];
  for (const [userId, key, summary, next] of reports) {
    await db.query(`INSERT INTO company_work_reports(id,company_id,user_id,operation_key,report_date,report_hour,work_summary,next_step)
      VALUES ($1,$2,$3,$4,$5,15,$6,$7)`, [ids('report/' + key), companyId, userId, ids('submit-report/' + key),
      shiftDay(today, -1), summary, next]);
  }
}

export async function seedOwnerDelivery(db, ctx, chains, today) {
  await seedFinance(db, ctx, chains, today);
  await seedProjectWork(db, ctx, chains, today);
  await seedServiceAndReports(db, ctx, chains, today);
}
