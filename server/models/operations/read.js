import { salesSourcePredicate } from '../../team/access.js';
import { bossSummary } from '../../operations/boss-summary.js';
import { financeSummary } from '../../operations/finance-ledger.js';
import * as c from '../../operations/core.js';
import { workListViews } from './work-list-views.js';

export const select = {
  funding:
    'r.id,r.kind,r.reference,r.status,r.decision,r.requested_paise,r.approved_paise,r.disbursed_paise,r.institution,r.assignee_id,r.follow_up,r.next_action,r.revision',
  contacts: 'r.id,r.name,r.kind,r.email,r.phone,r.user_id,r.revision',
  leads:
    'r.pipeline_step,r.id,r.title,r.stage AS status,r.priority,r.next_action,r.follow_up,r.assignee_id,r.contact_id,r.enquiry_id,r.revision',
  orders: 'r.id,r.reference,r.status,r.contact_id,r.total_paise,r.expected_date,r.acceptance_mode,r.revision',
  inventory: `r.*,(SELECT coalesce(sum(m.on_hand_delta),0)::text FROM inventory_movements m WHERE m.company_id=r.company_id AND m.item_id=r.id) AS on_hand,(SELECT coalesce(sum(m.reserved_delta),0)::text FROM inventory_movements m WHERE m.company_id=r.company_id AND m.item_id=r.id) AS reserved`,
  suppliers: 'r.id,r.name,r.contact,r.email,r.phone',
  purchases: 'r.id,r.reference,r.status,r.expected_date,r.supplier_id,r.total_paise,r.tax_mode,r.revision',
  projects: 'r.id,r.name,r.reference,r.status,r.contact_id,r.scheduled_date,r.capacity,r.revision',
  tasks: `r.id,r.title,r.status,r.priority,r.due_date,r.assignee_id,r.revision,(${workListViews.tasks.overdue}) AS overdue`,
  invoices: `r.id,r.reference,r.status,r.contact_id,r.due_date,r.total_paise,r.revision,(SELECT settled::text FROM invoice_financial_balances f WHERE f.company_id=r.company_id AND f.id=r.id) AS collected,(SELECT outstanding::text FROM invoice_financial_balances f WHERE f.company_id=r.company_id AND f.id=r.id) AS outstanding,(${workListViews.invoices.overdue}) AS overdue`,
  bills: 'r.id,r.reference,r.supplier_id,r.amount_paise,r.tax_mode,r.due_date',
  service: 'r.id,r.reference,r.status,r.priority,r.assignee_id,r.contact_id,r.follow_up,r.revision'
};
export async function businessOverview(db, ctx) {
  const cards = [];
  async function count(kind, label, condition = 'true') {
    try {
      c.readPermission(ctx, kind);
    } catch {
      return;
    }
    const b = new c.Bindings(),
      where = c.scope(ctx, kind, b);
    where.push(condition);
    const value = (
      await db.query(
        `SELECT count(*)::int AS count FROM ${c.definitions[kind][0]} r WHERE ${where.join(' AND ')}`,
        b.values
      )
    ).rows[0].count;
    cards.push({ kind, label, value });
  }
  await count('leads', 'Active opportunities', "r.stage NOT IN ('won','lost')");
  await count('orders', 'Confirmed orders', workListViews.orders.pending);
  await count('projects', 'Active installation projects', "r.status IN ('pending','active','on_hold')");
  await count('purchases', 'Purchases awaiting receipt', "r.status IN ('approved','partially_received')");
  await count('service', 'Open service requests', "r.status<>'closed'");
  if (ctx.employeeScope) await count('funding','Open financing applications',"r.status NOT IN ('closed','withdrawn')");
  await count(
    'tasks',
    'My open tasks',
    `r.assignee_id='${ctx.userId}'::uuid AND r.status NOT IN ('completed','cancelled')`
  );
  async function workflowCount(table, source, condition){
    const b=new c.Bindings(), tenant=b.add(ctx.companyId);
    const assigned=salesSourcePredicate(ctx,b,'w.company_id','w.enquiry_id',source);
    return (await db.query(`SELECT count(*)::int AS count FROM ${table} w WHERE w.company_id=${tenant} AND ${assigned} AND (${condition})`,b.values)).rows[0].count;
  }
  if (c.has(ctx, 'leads.read'))
    cards.push({
      kind: 'enquiries',
      label: 'Unread enquiries',
      value: await workflowCount('enquiry_recipients',null,'w.viewed_at IS NULL')
    });
  if (c.has(ctx, 'quotations.read'))
    cards.push({
      kind: 'quotations',
      label: 'Quotations awaiting action',
      value: await workflowCount('quotation_versions','w.source_lead_id',"w.status='draft' OR w.status='sent' AND w.request_type<>'' AND w.valid_until>=(now() AT TIME ZONE 'Asia/Kolkata')::date")
    });
  await count('inventory', 'Maintained stock at/below threshold', workListViews.inventory.low);
  if (c.has(ctx, 'finance.read')) {
    await count('invoices', 'Issued invoices outstanding', workListViews.invoices.outstanding);
    await count('invoices', 'Overdue invoices', workListViews.invoices.overdue);
    cards.push({
      kind: 'invoices',
      label: 'Invoice settlement recorded · INR',
      money: true,
      value: (
        await db.query(
          "SELECT coalesce(sum(settled),0)::text AS amount FROM invoice_financial_balances WHERE company_id=$1 AND status='issued'",
          [ctx.companyId]
        )
      ).rows[0].amount
    });
  }
  const b = new c.Bindings(),
    visible = [];
  for (const kind of Object.keys(c.definitions)) {
    try {
      c.readPermission(ctx, kind);
    } catch {
      continue;
    }
    const conditions = c.scope(ctx, kind, b);
    conditions.push('r.id=e.record_id');
    visible.push(
      `(e.record_type=${b.add(kind)} AND EXISTS(SELECT 1 FROM ${c.definitions[kind][0]} r WHERE ${conditions.join(' AND ')}))`
    );
  }
  const events = (
    await db.query(
      `SELECT e.record_type,e.record_id,e.action,e.created_at FROM operations_events e WHERE e.company_id=${b.add(ctx.companyId)} AND (${visible.join(' OR ') || 'false'}) ORDER BY e.id DESC LIMIT 15`,
      b.values
    )
  ).rows;
  return { cards, events, permissions: ctx.permissions };
}
export async function priorityWork(db, ctx) {
  const groups = [];
  for (const [kind, title, condition, fields] of [
    [
      'leads',
      'Follow up with customers',
      workListViews.leads.attention,
      'r.title AS label,r.follow_up AS due_date'
    ],
    [
      'funding',
      'Loan and subsidy follow-ups',
      workListViews.funding.attention,
      'r.reference AS label,r.follow_up AS due_date'
    ],
    [
      'tasks',
      c.has(ctx, 'tasks.manage') ? 'Team tasks needing attention' : 'My tasks needing attention',
      workListViews.tasks.attention,
      'r.title AS label,r.due_date'
    ],
    [
      'projects',
      'Installations needing attention',
      workListViews.projects.attention,
      'r.name AS label,r.scheduled_date AS due_date'
    ],
    [
      'service',
      'Customer service follow-ups',
      workListViews.service.attention,
      'r.reference AS label,r.follow_up AS due_date'
    ],
    [
      'invoices',
      'Overdue collections',
      workListViews.invoices.overdue,
      'r.reference AS label,r.due_date'
    ]
  ]) {
    try {
      c.readPermission(ctx, kind);
    } catch {
      continue;
    }
    const b = new c.Bindings(),
      where = c.scope(ctx, kind, b);
    where.push(condition);
    const items = (
      await db.query(
        `SELECT r.id,${fields} FROM ${c.definitions[kind][0]} r WHERE ${where.join(' AND ')} ORDER BY due_date ASC NULLS LAST,r.created_at,r.id LIMIT 4`,
        b.values
      )
    ).rows;
    groups.push({ kind, title, items });
  }
  return groups;
}
export async function gettingStarted(db, ctx) {
  const result = {};
  for (const [key, kind] of [
    ['customers', 'contacts'],
    ['leads', 'leads']
  ]) {
    try {
      c.readPermission(ctx, kind);
    } catch {
      continue;
    }
    const b = new c.Bindings(),
      where = c.scope(ctx, kind, b);
    result[key] = (
      await db.query(
        `SELECT count(*)::int AS count FROM ${c.definitions[kind][0]} r WHERE ${where.join(' AND ')}`,
        b.values
      )
    ).rows[0].count;
  }
  if (c.has(ctx,'quotations.read')) {
    const b=new c.Bindings(), company=b.add(ctx.companyId);
    const assigned=salesSourcePredicate(ctx,b,'q.company_id','q.enquiry_id','q.source_lead_id');
    result.quotations=(await db.query(`SELECT count(*)::int AS count FROM quotation_versions q WHERE q.company_id=${company} AND ${assigned}`,b.values)).rows[0].count;
  }
  if (c.has(ctx, 'members.read'))
    result.employees = (
      await db.query(
        "SELECT count(*)::int AS count FROM company_memberships WHERE company_id=$1 AND role_id<>'owner' AND status='active'",
        [ctx.companyId]
      )
    ).rows[0].count;
  return result;
}

export async function dashboard(db, ctx) {
  const data = await businessOverview(db, ctx);
  let outstanding = null;
  if (c.has(ctx, 'finance.read')) outstanding = (await financeSummary(db, ctx.companyId)).outstanding;
  const company = ctx.permissions.includes('company.setup.read')
    ? (
        await db.query(
          'SELECT lifecycle,marketplace_status,storefront_published FROM companies WHERE id=$1',
          [ctx.companyId]
        )
      ).rows[0]
    : null;
  return {
    ...data,
    boss: ctx.role === 'owner' ? await bossSummary(db, ctx) : null,
    company,
    gettingStarted: await gettingStarted(db, ctx),
    priorities: await priorityWork(db, ctx),
    outstanding,
    asOf: new Date().toISOString(),
    scope:
      'Current saved records for this company and your authorized assignments. Due dates use India time. Counts cover recorded history; priority lists show up to four records per section.'
  };
}
