import * as c from '../../operations/core.js';
import { reportQuery, managementReport, day } from '../../models/operations/reporting.js';

export async function getReports(req, res) {
  const q = reportQuery(req.query);
  res.json(await c.context(req, (db, ctx) => managementReport(db, ctx, q)));
}

export async function getField(req, res) {
  c.v.body(req.query, ['view', 'page'], []);
  const view = c.v.choice(
      req.query.view || 'open',
      ['open', 'today', 'overdue', 'blocked', 'all'],
      'field work filter'
    ),
    page = Number(req.query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw c.badInput('Invalid page.');
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'tasks.own');
      const b = new c.Bindings(),
        where = c.scope(ctx, 'tasks', b);
      where.push(`r.assignee_id=${b.add(ctx.userId)}`);
      if (view !== 'all') where.push("r.status NOT IN ('completed','cancelled')");
      if (view === 'today') where.push(`r.due_date=${day}`);
      if (view === 'overdue') where.push(`r.due_date<${day}`);
      if (view === 'blocked') where.push("r.status='blocked'");
      return {
        ...(await c.paged(
          db,
          `r.id,r.title,r.status,r.priority,r.due_date,r.blocker_reason,r.evidence_required,(r.due_date<${day} AND r.status NOT IN ('completed','cancelled')) AS overdue,(SELECT count(*)::int FROM task_checklist c WHERE c.company_id=r.company_id AND c.task_id=r.id AND c.active AND c.required AND NOT c.done) AS checklist_remaining,(SELECT count(*)::int FROM task_dependencies d JOIN business_tasks t ON t.id=d.depends_on_id AND t.company_id=d.company_id WHERE d.company_id=r.company_id AND d.task_id=r.id AND t.status<>'completed') AS prerequisites_remaining`,
          'FROM business_tasks r',
          where.join(' AND '),
          b,
          page,
          "CASE WHEN r.status='blocked' THEN 0 WHEN r.priority='urgent' THEN 1 ELSE 2 END,r.due_date NULLS LAST,r.id"
        )),
        view,
        asOf: new Date().toISOString(),
        notice:
          'Only your own assigned tasks. Progress, evidence and checklist completion use existing authorised task screens. An internet connection is required; offline submissions are not queued.'
      };
    })
  );
}
