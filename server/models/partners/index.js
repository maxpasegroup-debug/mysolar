import { digest } from '../../auth/security.js';
import { HttpError } from '../../errors.js';

export const unavailable = () =>
  new HttpError(
    400,
    'PARTNER_INVITATION_UNAVAILABLE',
    'This partner invitation is unavailable or belongs to another email.'
  );
export const fields =
  'id,company_id,partner_company_id,partner_name,email,status,expires_at,assignee_id,notes,revision,created_at,accepted_at';
export async function invite(db, token, email) {
  const row = (
    await db.query(
      `SELECT r.*,c.name AS company_name FROM company_partner_relationships r JOIN companies c ON c.id=r.company_id
 WHERE r.token_hash=$1 AND r.email=$2 AND r.status='pending' AND r.expires_at>now() AND c.status='active' AND c.lifecycle='active'
 AND EXISTS(SELECT 1 FROM company_memberships m JOIN users u ON u.id=m.user_id JOIN role_permissions p ON p.role_id=m.role_id WHERE m.company_id=r.company_id AND m.user_id=r.invited_by AND m.status='active' AND u.status='active' AND p.permission_id='partners.manage')`,
      [digest(token), email]
    )
  ).rows[0];
  if (!row) throw unavailable();
  return row;
}
