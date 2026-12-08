import * as c from '../../operations/core.js';

export const closedTask = (t) => ['completed', 'cancelled'].includes(t.status);
export async function taskProject(db, ctx, task) {
  return (
    (
      await db.query(
        `SELECT p.* FROM installation_projects p WHERE p.company_id=$1 AND (p.id=$2 OR p.order_id=$3 OR EXISTS(SELECT 1 FROM service_requests s WHERE s.id=$4 AND s.company_id=p.company_id AND (s.project_id=p.id OR s.order_id=p.order_id))) ORDER BY p.id LIMIT 1`,
        [ctx.companyId, task.project_id, task.order_id, task.service_id]
      )
    ).rows[0] || null
  );
}
export async function requireOpenTaskProject(db, ctx, task) {
  const p = await taskProject(db, ctx, task);
  if (p && ['completed', 'cancelled'].includes(p.status))
    throw c.fail('This task belongs to a closed project. Its history is read-only.');
  return p;
}
