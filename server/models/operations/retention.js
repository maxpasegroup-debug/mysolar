import * as c from '../../operations/core.js';

export const required = (value, name, max = 500) => c.plain(value, name, max, 1);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export function actualDate(value) {
  const d = c.date(value);
  if (d > today()) throw c.badInput('Use the actual date, not a future date.');
  return d;
}
export async function openTasks(db, s) {
  if (
    (
      await db.query(
        "SELECT 1 FROM business_tasks WHERE company_id=$1 AND service_id=$2 AND status NOT IN ('completed','cancelled') LIMIT 1",
        [s.company_id, s.id]
      )
    ).rowCount
  )
    throw c.fail('Complete or cancel outstanding service tasks before proposing or closing a resolution.');
}
export async function shared(db, ctx, s, action, message) {
  await c.event(db, ctx, 'service', s.id, action, message, true);
  const contact = await c.relation(db, ctx, 'contacts', s.contact_id);
  if (contact.user_id) await c.notify(db, ctx, 'service', s.id, message, { customer: contact.user_id });
}
export async function reopenService(db, ctx, s, reason) {
  if (!['resolved', 'closed'].includes(s.status))
    throw c.fail('Only a resolved or closed request can be reopened.');
  const text = required(reason, 'reason for reopening');
  if (s.assignee_id) {
    try {
      await c.employee(db, ctx, s.assignee_id, ['service.manage', 'service.assigned']);
    } catch (error) {
      if (![400, 403, 409].includes(error.status)) throw error;
      s.assignee_id = null;
    }
  }
  await db.query(
    "UPDATE service_requests SET status=CASE WHEN $3::uuid IS NULL THEN 'triaged' ELSE 'in_progress' END,assignee_id=$3,closure_basis='none',revision=revision+1 WHERE id=$1 AND company_id=$2",
    [s.id, s.company_id, s.assignee_id]
  );
  await shared(db, ctx, s, 'reopened', text);
  await c.notify(db, ctx, 'service', s.id, 'A service request was reopened.', { assignee: s.assignee_id });
  return { message: 'Service request reopened. Previous resolutions and feedback remain in the history.' };
}
