import { workforceTemplates } from '../../workforce-templates.js';
import * as c from '../../operations/core.js';
import { staffRoles, permissionsFor } from '../../permissions.js';

export const categories = ['new', 'contacted', 'qualified', 'opportunity', 'won', 'lost'];
export const reason = (value) => c.plain(value, 'reason', 300, 10);
export const revision = (value) => {
  if (!Number.isSafeInteger(value) || value < 1) throw c.badInput('Refresh this configuration.');
  return value;
};
export const bp = (value) => {
  if (!Number.isInteger(value) || value < 0 || value > 10000)
    throw c.badInput('Discount limits must be between 0 and 10000 basis points.');
  return value;
};
export async function salesPolicy(db, company) {
  const row = (await db.query('SELECT * FROM company_sales_controls WHERE company_id=$1', [company])).rows[0];
  if (!row) throw c.fail('Sales controls are not initialized. Ask the owner to contact support.');
  return row;
}
export async function peopleData(db, ctx) {
  const profiles = (
    await db.query('SELECT * FROM company_role_profiles WHERE company_id=$1 ORDER BY name', [ctx.companyId])
  ).rows;
  const teams = (
    await db.query('SELECT * FROM company_teams WHERE company_id=$1 ORDER BY name', [ctx.companyId])
  ).rows;
  const people = (
    await db.query(
      'SELECT m.id,m.user_id,u.display_name AS name,u.status AS user_status,m.role_id,m.status,m.role_profile_id,m.team_id,m.reporting_manager_id,m.people_revision FROM company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=$1 ORDER BY u.display_name',
      [ctx.companyId]
    )
  ).rows;
  const bases = {};
  for (const role of staffRoles) {
    bases[role] = await permissionsFor(db, role);
    if (bases[role].includes('quotations.read')) bases[role].push('quotations.approve');
  }
  return {
    templates: await workforceTemplates(db),
    profiles,
    teams,
    people,
    bases,
    policy: await salesPolicy(db, ctx.companyId),
    owner: ctx.role === 'owner'
  };
}
