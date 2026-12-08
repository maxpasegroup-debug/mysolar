import * as c from '../../operations/core.js';
import { companyPermissions } from '../../permissions.js';

export const money = (value, label) => c.decimal(value, 2, label, 999999999999n);
export async function actualDate(db, value) {
  const date = c.date(value);
  if ((await db.query("SELECT 1 WHERE $1::date>(now() AT TIME ZONE 'Asia/Kolkata')::date", [date])).rowCount)
    throw c.badInput('Use the actual recorded date, not a future decision or receipt.');
  return date;
}
export async function responsible(db, ctx, id) {
  const user = await c.employee(db, ctx, c.v.uuid(id), ['funding.manage', 'funding.assigned.update']),
    m = (
      await db.query('SELECT role_id FROM company_memberships WHERE company_id=$1 AND user_id=$2', [
        ctx.companyId,
        user
      ])
    ).rows[0],
    grants = await companyPermissions(db, m.role_id, ctx.companyId, user);
  if (!grants.includes('funding.read') && !grants.includes('funding.assigned.read'))
    throw c.badInput('The responsible employee needs effective funding read and update permission.');
  return user;
}
export async function links(db, ctx, contactId, projectId) {
  const contact = await c.relation(db, ctx, 'contacts', c.v.uuid(contactId)),
    project = await c.relation(db, ctx, 'projects', c.optionalId(projectId));
  if (project && project.contact_id !== contact.id)
    throw c.badInput('The project must belong to this customer.');
  return { contact, project };
}
export const confirmed = (d) => {
  if (d.confirmRecord !== true)
    throw c.badInput('Explicitly confirm that you are recording actual supporting information.');
};
