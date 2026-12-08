import { randomUUID } from 'node:crypto';
import { digest, randomToken } from '../auth/security.js';
import { HttpError } from '../errors.js';
import { requireStaffEntitlement } from '../commercial/growth.js';
import { teamCapacity } from '../commercial/policy.js';
import { deliverInvitation, deliveryChoice, invitationUrl } from '../setup/invitation-delivery.js';
import { conflict, employeeRecord } from './directory.js';
import { logTeam } from './structure.js';
import * as v from '../validation.js';

export async function inviteEmployee(db, ctx, id, b) {
  v.body(b, ['delivery']);
  const delivery = deliveryChoice(b.delivery),
    employee = await employeeRecord(db, ctx.companyId, id);
  if (employee.status !== 'pending' || employee.userId)
    throw conflict('Only an employee awaiting activation can be invited.');
  for (const role of [employee.role, ...employee.roles]) await requireStaffEntitlement(db, ctx.companyId, role);
  // The company lock held by withCompany serializes resends and seat calculations.
  await db.query(
    "UPDATE company_invitations SET status='revoked' WHERE company_id=$1 AND (membership_id=$2 OR (email=$3 AND expires_at<=now())) AND status='pending'",
    [ctx.companyId, id, employee.email]
  );
  await teamCapacity(db, ctx.companyId);
  const token = randomToken(),
    inviteId = randomUUID();
  await db.query(
    `INSERT INTO company_invitations(id,company_id,membership_id,email,role_id,token_hash,delivery,invited_by,expires_at)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '48 hours')`,
    [inviteId, ctx.companyId, id, employee.email, employee.role, digest(token), delivery, ctx.userId]
  );
  const { name } = (await db.query('SELECT name FROM companies WHERE id=$1', [ctx.companyId])).rows[0];
  const receipt = await deliverInvitation(
    {
      delivery,
      email: employee.email,
      companyName: name,
      companyId: ctx.companyId,
      url: invitationUrl(token)
    },
    db
  );
  await logTeam(db, ctx, 'employee.invited', id, { inviteId, delivery });
  return receipt;
}

export async function revokeInvitation(db, ctx, id) {
  if (
    !(
      await db.query(
        "UPDATE company_invitations SET status='revoked' WHERE company_id=$1 AND id=$2 AND status='pending'",
        [ctx.companyId, id]
      )
    ).rowCount
  )
    throw conflict('There is no pending invitation to revoke.');
  await logTeam(db, ctx, 'invitation.revoked', id);
  return { message: 'Invitation revoked.' };
}

export async function activateReservedMembership(db, user, invite) {
  if (!user.email_verified_at)
    throw new HttpError(
      403,
      'VERIFIED_EMAIL_REQUIRED',
      'Verify the email address on your business account before accepting the invitation.'
    );
  const employee = (
    await db.query(
      `UPDATE company_memberships SET user_id=$1,status='active',updated_at=now()
  WHERE id=$2 AND company_id=$3 AND employee_email=$4 AND role_id=$5 AND role_id<>'owner'
  AND employee_scope IS NOT NULL AND status='pending' AND archived_at IS NULL AND user_id IS NULL RETURNING id,employee_roles`,
      [user.id, invite.membership_id, invite.company_id, user.email, invite.role_id]
    )
  ).rows[0];
  if (!employee) throw conflict('This employee invitation changed. Ask the owner for a new invitation.');
  for (const role of employee.employee_roles) await requireStaffEntitlement(db, invite.company_id, role);
  await logTeam(db, { userId: user.id, companyId: invite.company_id }, 'employee.activated', employee.id);
  return employee.id;
}
