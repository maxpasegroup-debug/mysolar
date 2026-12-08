import { salesSourcePredicate } from '../../team/access.js';
import { HttpError } from '../../errors.js';
import * as c from '../../operations/core.js';

export const day = "(now() AT TIME ZONE 'Asia/Kolkata')::date";
const directory = {
  sales: ['Sales', ['crm.read', 'quotations.read', 'orders.read']],
  workload: ['Workload', ['tasks.own']],
  delays: ['Delays', ['tasks.own', 'projects.read', 'projects.assigned.read']],
  aging: ['Ageing leads and receivables', ['crm.read', 'finance.read']],
  expenses: ['Project expenses', ['finance.read']],
  procurement: ['Procurement', ['procurement.read']],
  service: ['After-sales service', ['service.read', 'service.assigned']]
};
export const availableReports = (ctx) =>
  Object.entries(directory)
    .filter(([, v]) => v[1].some((p) => c.has(ctx, p)))
    .map(([id, [label]]) => ({ id, label }));
export function reportQuery(q) {
  c.v.body(q, ['report', 'from', 'to', 'page'], []);
  const to = q.to ? c.date(q.to) : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
    from = q.from ? c.date(q.from) : to.slice(0, 8) + '01',
    page = q.page === undefined ? 1 : Number(q.page);
  if (
    from > to ||
    Date.parse(to) - Date.parse(from) > 366 * 86400000 ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000
  )
    throw c.badInput('Choose a valid period of up to 367 days and a valid page.');
  return { report: q.report || null, from, to, page };
}
export async function managementReport(db, ctx, q) {
  const available = availableReports(ctx),
    type = q.report || available[0]?.id;
  if (!available.some((x) => x.id === type))
    throw new HttpError(403, 'PERMISSION_DENIED', 'This report is not available for your current role.');
  const summary = [],
    groups = [],
    bindings = new c.Bindings(),
    company = bindings.add(ctx.companyId),
    from = bindings.add(q.from),
    to = bindings.add(q.to),
    period = (column) =>
      `(${column} AT TIME ZONE 'Asia/Kolkata')::date BETWEEN ${from}::date AND ${to}::date`,
    dated = (column) => `${column} BETWEEN ${from}::date AND ${to}::date`,
    metric = (label, value, format = 'count') => summary.push({ label, value: String(value ?? 0), format }),
    statement = (sql) =>
      'WITH report_parameters AS (SELECT ' +
      bindings.values
        .map((_, i) => '$' + (i + 1) + '::' + (i === 1 || i === 2 ? 'date' : 'uuid') + ' AS p' + i)
        .join(',') +
      ') ' +
      sql,
    query = async (sql) => (await db.query(statement(sql), bindings.values)).rows;
  const own = (kind, alias = 'r') => c.scope(ctx, kind, bindings, alias).join(' AND ');
  let recordSQL, notice;

  if (type === 'sales') {
    if (c.has(ctx, 'crm.read')) {
      const rows = await query(
        `SELECT pipeline_step AS label,count(*)::text AS count FROM crm_leads r WHERE ${own('leads')} AND ${period('created_at')} GROUP BY pipeline_step ORDER BY pipeline_step`
      );
      groups.push({ label: 'Lead creation cohort - current pipeline step code', items: rows });
      metric(
        'Leads created in period',
        rows.reduce((n, x) => n + Number(x.count), 0)
      );
    }
    if (c.has(ctx, 'crm.read'))
      groups.push({
        label: 'Recorded lead sources - staff supplied, not verified ad attribution',
        items: await query(
          `SELECT coalesce(g.source_channel,nullif(l.source,''),'unknown') AS label,count(*)::text AS count,count(g.first_response_at)::text AS responded FROM crm_leads l LEFT JOIN lead_growth_records g ON g.lead_id=l.id AND g.company_id=l.company_id WHERE ${own('leads', 'l')} AND ${period('l.created_at')} GROUP BY 1 ORDER BY 1`
        )
      });
    if (c.has(ctx, 'quotations.read')) {
      const r = (
        await query(
          `SELECT count(*)::text AS versions,count(DISTINCT enquiry_id)::text AS enquiries FROM quotation_versions q WHERE q.company_id=${company} AND ${salesSourcePredicate(ctx,bindings,'q.company_id','q.enquiry_id','q.source_lead_id')} AND ${period('created_at')}`
        )
      )[0];
      metric('Quotation versions created', r.versions);
      metric('Enquiries with quotation versions created', r.enquiries);
    }
    if (c.has(ctx, 'orders.read')) {
      const r = (
        await query(
          `SELECT count(*)::text AS count,coalesce(sum(total_paise),0)::text AS total FROM business_orders WHERE company_id=${company} AND status IN ('confirmed','processing','partially_fulfilled','fulfilled') AND ${period('confirmed_at')}`
        )
      )[0];
      metric('Currently confirmed orders agreed in period', r.count);
      metric('Agreed order value incl. recorded tax - not cash received', r.total, 'money');
    }
    notice =
      'Sales uses lead/quotation creation dates and actual order confirmation dates in India time. Quotation versions are not unique sales. Current cancelled orders are excluded. Only permitted modules appear.';
  } else if (type === 'workload') {
    const where = own('tasks');
    groups.push({
      label: 'Current open task workload by employee',
      items: await query(
        `SELECT coalesce(u.display_name,'Unassigned') AS label,count(*)::text AS count,count(*) FILTER(WHERE r.status='blocked')::text AS blocked,count(*) FILTER(WHERE r.due_date<${day})::text AS overdue FROM business_tasks r LEFT JOIN users u ON u.id=r.assignee_id WHERE ${where} AND r.status NOT IN ('completed','cancelled') GROUP BY r.assignee_id,u.display_name ORDER BY count(*) DESC,r.assignee_id`
      )
    });
    recordSQL = `SELECT r.id AS row_key,r.id,'tasks'::text AS kind,r.title AS label,r.status,r.due_date AS due,r.blocker_reason FROM business_tasks r WHERE ${where} AND r.status NOT IN ('completed','cancelled')`;
    notice =
      'Current open tasks across all saved dates. Managers see permitted company work; employees see only their own tasks. Task counts are not an estimate of hours or employee productivity.';
  } else if (type === 'delays') {
    const parts = [];
    if (c.has(ctx, 'tasks.own'))
      parts.push(
        `SELECT r.id AS row_key,r.id,'tasks'::text AS kind,r.title AS label,r.status,r.due_date AS due,r.blocker_reason FROM business_tasks r WHERE ${own('tasks')} AND r.status NOT IN ('completed','cancelled') AND (r.status='blocked' OR r.due_date<${day})`
      );
    if (c.has(ctx, 'projects.read') || c.has(ctx, 'projects.assigned.read'))
      parts.push(
        `SELECT m.id AS row_key,r.id,'projects'::text AS kind,r.name||' - '||m.title AS label,m.status,m.due_date AS due,m.blocker_reason FROM installation_projects r JOIN project_milestones m ON m.project_id=r.id AND m.company_id=r.company_id WHERE ${own('projects')} AND r.status NOT IN ('completed','cancelled') AND m.status NOT IN ('done','not_applicable') AND (m.status='blocked' OR m.due_date<${day})`
      );
    recordSQL = parts.join(' UNION ALL ');
    notice =
      'All currently blocked or overdue tasks and individual milestones, regardless of selected activity period. A project can appear once per affected milestone. Missing due dates are not treated as on-time proof.';
  } else if (type === 'aging') {
    if (c.has(ctx, 'crm.read'))
      groups.push({
        label: 'Open leads by days since creation',
        items: await query(
          `SELECT CASE WHEN ${day}-(created_at AT TIME ZONE 'Asia/Kolkata')::date<=7 THEN '0-7 days' WHEN ${day}-(created_at AT TIME ZONE 'Asia/Kolkata')::date<=30 THEN '8-30 days' ELSE '31+ days' END AS label,count(*)::text AS count FROM crm_leads r WHERE ${own('leads')} AND stage NOT IN ('won','lost') GROUP BY 1 ORDER BY 1`
        )
      });
    if (c.has(ctx, 'finance.read'))
      groups.push({
        label: 'Current issued receivables by recorded due date - INR paise',
        items: await query(
          `SELECT CASE WHEN due_date IS NULL THEN 'No due date' WHEN due_date>=${day} THEN 'Not overdue' WHEN ${day}-due_date<=30 THEN '1-30 days overdue' WHEN ${day}-due_date<=60 THEN '31-60 days overdue' WHEN ${day}-due_date<=90 THEN '61-90 days overdue' ELSE '91+ days overdue' END AS label,count(*)::text AS count,sum(outstanding)::text AS amount FROM invoice_financial_balances WHERE company_id=${company} AND status='issued' AND outstanding>0 GROUP BY 1 ORDER BY 1`
        )
      });
    notice =
      'Current all-date snapshot. Lead age means days since creation, not days without contact. Receivables use issued invoice balances after credits, settlements and refunds; they are not bank-verified.';
  } else if (type === 'expenses') {
    const rows = await query(
      `SELECT category AS label,count(*)::text AS count,sum(amount_paise)::text AS amount,CASE WHEN bool_and(tax_paise IS NOT NULL) THEN sum(amount_paise-tax_paise)::text END AS net FROM project_expenses WHERE company_id=${company} AND ${dated('posted_on')} GROUP BY category ORDER BY category`
    );
    groups.push({ label: 'Posted project expenses by category', items: rows });
    metric(
      'Net recorded gross expenses incl. reversals',
      rows.reduce((n, x) => n + BigInt(x.amount), 0n),
      'money'
    );
    recordSQL = `SELECT r.id AS row_key,r.project_id AS id,'projects'::text AS kind,r.category AS label,CASE WHEN r.reverses_id IS NULL THEN 'posted' ELSE 'reversal' END AS status,r.posted_on AS due,r.amount_paise::text AS amount FROM project_expenses r WHERE r.company_id=${company} AND ${dated('r.posted_on')}`;
    notice =
      'Selected posting dates, including signed reversal entries. Supplier bills and stock consumption are separate costs and are not added again. Unknown tax gives unavailable net cost; this is not company profit or statutory accounts.';
  } else if (type === 'procurement') {
    groups.push({
      label: 'Current purchases by status',
      items: await query(
        `SELECT status AS label,count(*)::text AS count FROM purchase_orders WHERE company_id=${company} GROUP BY status ORDER BY status`
      )
    });
    groups.push({
      label: 'Outstanding approved receipt quantities by unit - thousandths',
      items: await query(
        `SELECT i.unit AS label,count(*)::text AS count,sum(l.quantity_milli-l.received_milli)::text AS quantity_milli FROM purchase_order_items l JOIN purchase_orders p ON p.id=l.purchase_id AND p.company_id=l.company_id JOIN inventory_items i ON i.id=l.item_id AND i.company_id=l.company_id WHERE p.company_id=${company} AND p.status IN ('approved','partially_received') AND l.quantity_milli>l.received_milli GROUP BY i.unit ORDER BY i.unit`
      )
    });
    recordSQL = `SELECT r.id AS row_key,r.id,'purchases'::text AS kind,r.reference AS label,r.status,r.expected_date AS due FROM purchase_orders r WHERE r.company_id=${company} AND r.status IN ('approved','partially_received')`;
    notice =
      'Current all-date purchase/receipt snapshot. Quantities are grouped by maintained unit, never added across incompatible units. Receipt does not imply supplier payment or project consumption.';
  } else if (type === 'service') {
    const where = own('service');
    groups.push({
      label: 'All saved service requests by status and closure basis',
      items: await query(
        `SELECT r.status||' / '||r.closure_basis AS label,count(*)::text AS count FROM service_requests r WHERE ${where} GROUP BY r.status,r.closure_basis ORDER BY 1`
      )
    });
    const r = (
      await query(
        `SELECT count(*) FILTER(WHERE r.status='resolved' AND EXISTS(SELECT 1 FROM service_resolutions x WHERE x.company_id=r.company_id AND x.service_id=r.id AND x.cycle=r.resolution_cycle AND NOT EXISTS(SELECT 1 FROM service_feedback f WHERE f.resolution_id=x.id)))::text AS waiting,count(*) FILTER(WHERE r.status<>'closed' AND r.escalation_level>0)::text AS escalated FROM service_requests r WHERE ${where}`
      )
    )[0];
    metric('Awaiting customer resolution review', r.waiting);
    metric('Open escalated service requests', r.escalated);
    const feedback = (
      await query(
        `SELECT count(*)::text AS responses,count(*) FILTER(WHERE f.accepted)::text AS accepted,count(f.rating)::text AS rated,round(avg(f.rating),2)::text AS average FROM service_feedback f JOIN service_requests r ON r.id=f.service_id AND r.company_id=f.company_id WHERE ${where} AND ${period('f.created_at')}`
      )
    )[0];
    metric('Customer responses recorded in period', feedback.responses);
    metric('Customer acceptances recorded in period', feedback.accepted);
    metric('Rated responses recorded in period', feedback.rated);
    if (feedback.average !== null) metric('Average recorded rating (1-5)', feedback.average, 'decimal');
    recordSQL = `SELECT r.id AS row_key,r.id,'service'::text AS kind,r.reference AS label,r.status,least(r.follow_up,r.escalation_due) AS due FROM service_requests r WHERE ${where} AND r.status<>'closed'`;
    notice =
      'Service status is a current all-date snapshot; feedback uses the selected response dates. Repeat resolution cycles count as separate responses. Administrative and legacy closures are not customer-confirmed. Assigned employees see only assigned requests.';
  }
  let records = { items: [], total: 0, page: q.page, pageSize: 20 };
  if (recordSQL) {
    const count = (await query(`SELECT count(*)::int AS n FROM (${recordSQL}) report_rows`))[0].n;
    metric('Matching current records', count);
    const items = (
      await db.query(
        statement(
          `SELECT * FROM (${recordSQL}) report_rows ORDER BY due NULLS LAST,id,label,row_key LIMIT 20 OFFSET $${bindings.values.length + 1}`
        ),
        [...bindings.values, (q.page - 1) * 20]
      )
    ).rows;
    records = { ...records, items, total: count };
  }
  return {
    report: type,
    title: directory[type][0],
    available,
    asOf: new Date().toISOString(),
    period: { from: q.from, to: q.to, timezone: 'Asia/Kolkata' },
    scope:
      'Current company and your current module/assignment permissions. Aggregates cover all matching records; detail pages contain up to 20 rows.',
    notice,
    summary,
    groups,
    records
  };
}
