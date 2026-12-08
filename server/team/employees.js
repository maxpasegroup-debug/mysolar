import { randomUUID } from 'node:crypto';
import * as v from '../validation.js';
import { badInput } from '../errors.js';
import { logo, revision } from '../setup/validation.js';
import { optionalDate } from '../operations/core.js';
import { ensureWorkPermissions } from '../operations/work-handoffs.js';
import { teamCapacity } from '../commercial/policy.js';
import { requireStaffEntitlement } from '../commercial/growth.js';
import { validateRoleProfile } from '../people-sales.js';
import { validateAccess } from './access.js';
import { conflict, employeeRecord, employmentTypes } from './directory.js';
import { logTeam, releaseDepartmentLeadership } from './structure.js';
import { inviteEmployee } from './invitations.js';

const fields = [
  'name',
  'email',
  'phone',
  'photo',
  'address',
  'joiningDate',
  'employmentType',
  'departmentId',
  'designationId',
  'branchId',
  'managerId',
  'teamId',
  'role',
  'roles',
  'permissions',
  'scope',
  'profileId'
];
const accessKeys = ['role', 'roles', 'scope', 'permissions', 'profileId'];
const optionalId = (value) => (value ? v.uuid(value) : null);
function photo(value) {
  if (!value || !String(value).startsWith('data:')) return logo(value || '');
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (match) {
    const image = Buffer.from(match[2], 'base64');
    const signature =
      match[1] === 'png'
        ? image.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
        : match[1] === 'jpeg'
          ? image.subarray(0, 3).toString('hex') === 'ffd8ff'
          : image.toString('ascii', 0, 4) === 'RIFF' && image.toString('ascii', 8, 12) === 'WEBP';
    if (image.length <= 8192 && signature) return value;
  }
  throw badInput('Use a JPEG, PNG or WebP profile thumbnail of at most 8 KB.');
}
const checkRevision = (existing, value) => {
  if (existing.revision !== revision(value))
    throw conflict('This employee changed. Refresh the profile and try again.');
};

async function validateReporting(db, company, id, manager, branch, scope) {
  if (manager) {
    const row = (
      await db.query(
        "SELECT id,role_id,branch_id,employee_scope FROM company_memberships WHERE id=$1 AND company_id=$2 AND status IN ('active','pending')",
        [manager, company]
      )
    ).rows[0];
    if (!row || manager === id)
      throw badInput('Choose a different active reporting manager from this company.');
    if (
      row.role_id !== 'owner' &&
      (row.employee_scope === 'branch' || (scope === 'branch' && row.branch_id)) &&
      row.branch_id !== branch
    )
      throw badInput('Choose a manager who can supervise this branch.');
    if (
      (
        await db.query(
          `WITH RECURSIVE chain AS (SELECT id,reporting_manager_id FROM company_memberships WHERE company_id=$1 AND id=$2
   UNION SELECT m.id,m.reporting_manager_id FROM company_memberships m JOIN chain c ON m.id=c.reporting_manager_id WHERE m.company_id=$1)
   SELECT 1 FROM chain WHERE id=$3`,
          [company, manager, id]
        )
      ).rowCount
    )
      throw badInput('A reporting relationship cannot form a cycle.');
  }
  if (
    (
      await db.query(
        "SELECT 1 FROM company_memberships WHERE company_id=$1 AND reporting_manager_id=$2 AND branch_id IS DISTINCT FROM $3 AND ($4='branch' OR (employee_scope='branch' AND $3 IS NOT NULL)) AND status IN ('active','pending')",
        [company, id, branch, scope]
      )
    ).rowCount
  )
    throw badInput('Reassign reports outside this branch before restricting this manager to the branch.');
}
async function validateEmployment(db, ctx, id, employee) {
  const { departmentId, designationId, branchId, teamId, managerId, scope } = employee,
    company = ctx.companyId;
  if (
    !(
      await db.query(
        `SELECT 1 FROM company_departments d JOIN company_designations s ON s.company_id=d.company_id AND s.department_id=d.id
  WHERE d.company_id=$1 AND d.id=$2 AND s.id=$3 AND d.status='active' AND s.status='active'`,
        [company, departmentId, designationId]
      )
    ).rowCount
  )
    throw badInput('Choose an active designation belonging to the selected department.');
  if (
    branchId &&
    !(await db.query('SELECT 1 FROM company_branches WHERE id=$1 AND company_id=$2', [branchId, company]))
      .rowCount
  )
    throw badInput('Choose a branch in this company.');
  if (
    teamId &&
    !(
      await db.query('SELECT 1 FROM company_teams WHERE id=$1 AND company_id=$2 AND active', [
        teamId,
        company
      ])
    ).rowCount
  )
    throw badInput('Choose an active team in this company.');
  if ((scope === 'branch' && !branchId) || (scope === 'team' && !teamId))
    throw badInput('Choose the branch or team required by the selected access scope.');
  if (
    (
      await db.query(
        "SELECT 1 FROM company_departments WHERE company_id=$1 AND head_id=$2 AND id<>$3 AND status='active'",
        [company, id, departmentId]
      )
    ).rowCount
  )
    throw conflict('Change the department head before transferring this employee.');
  await validateReporting(db, company, id, managerId, branchId, scope);
}
async function validateContact(db, ctx, id, email, phone) {
  const duplicate = await db.query(
    `SELECT 1 FROM company_memberships m LEFT JOIN users u ON m.user_id=u.id
  WHERE m.company_id=$1 AND m.id<>$2 AND (coalesce(m.employee_email,u.email)=$3 OR
  regexp_replace(coalesce(m.employee_phone,m.staff_details->>'phone'),'[^0-9]','','g')=$4)`,
    [ctx.companyId, id, email, phone.replace(/\D/g, '')]
  );
  if (duplicate.rowCount)
    throw conflict('An employee or owner with this email or mobile number already exists in this company.');
  if ((await db.query("SELECT 1 FROM users WHERE email=$1 AND account_type='customer'", [email])).rowCount)
    throw conflict('Use a business email address for this employee.');
  if (
    (
      await db.query(
        "SELECT 1 FROM company_invitations WHERE company_id=$1 AND email=$2 AND status='pending' AND expires_at>now() AND membership_id IS DISTINCT FROM $3",
        [ctx.companyId, email, id]
      )
    ).rowCount
  )
    throw conflict(
      'This email already has a pending invitation. Revoke it or complete it before creating an employee.'
    );
}
export async function saveEmployee(db, ctx, id, b) {
  v.body(
    b,
    [...fields, id ? 'revision' : 'delivery'],
    id ? ['revision'] : ['name', 'email', 'phone', 'departmentId', 'designationId']
  );
  const old = id ? await employeeRecord(db, ctx.companyId, id) : {};
  if (old.id) {
    checkRevision(old, b.revision);
    if (old.status === 'archived') throw conflict('This employee is archived.');
  }
  const d = { ...old, ...b },
    name = v.text(d.name, 'employee name'),
    email = v.email(d.email),
    phone = v.phone(d.phone);
  if (!phone) throw badInput('Enter the employee’s mobile number.');
  if (old.userId && email !== old.email)
    throw badInput('The sign-in email on a linked business account cannot be changed here.');
  const employeeId = id ?? randomUUID(),
    departmentId = v.uuid(d.departmentId),
    designationId = v.uuid(d.designationId),
    branchId = optionalId(d.branchId),
    managerId = optionalId(d.managerId),
    teamId = optionalId(d.teamId);
  const assignmentChanged = !old.id || accessKeys.some((k) => Object.hasOwn(b, k));
  const managed = !old.id || old.managed || assignmentChanged;
  const scope = managed ? (d.scope ?? 'records') : null,
    role = d.role ?? 'sales',
    roles = d.roles ?? [];
  if (old.id && !old.managed && role !== old.role && [role, old.role].includes('part_time_sales'))
    throw conflict('A legacy part-time sales membership requires a separately reviewed invitation to change its base role.');
  const permissions = managed
    ? await validateAccess(db, { role, roles, scope, permissions: d.permissions ?? [] })
    : null;
  const profileId = optionalId(d.profileId);
  if (profileId && (profileId !== old.profileId || role !== old.role))
    await validateRoleProfile(db, ctx.companyId, role, profileId);
  const employment = v.choice(d.employmentType ?? 'full_time', employmentTypes, 'employment type');
  const address = v.description(d.address ?? ''),
    joined = optionalDate(d.joiningDate ?? null),
    avatar = photo(d.photo ?? '');
  await validateEmployment(db, ctx, employeeId, {
    departmentId,
    designationId,
    branchId,
    managerId,
    teamId,
    scope
  });
  await validateContact(db, ctx, employeeId, email, phone);
  for (const r of new Set([role, ...roles])) await requireStaffEntitlement(db, ctx.companyId, r);
  if (old.userId && assignmentChanged) {
    const custom = profileId
      ? (
          await db.query(
            'SELECT active,permissions FROM company_role_profiles WHERE company_id=$1 AND id=$2',
            [ctx.companyId, profileId]
          )
        ).rows[0]
      : null;
    const effective = custom
      ? permissions.filter(
          (p) =>
            ['workspace.read', 'company.read'].includes(p) ||
            (custom.active && custom.permissions.includes(p))
        )
      : permissions;
    await ensureWorkPermissions(db, ctx, old.userId, effective);
  }
  if (!old.id) await teamCapacity(db, ctx.companyId);
  const args = [
    employeeId,
    ctx.companyId,
    name,
    email,
    phone,
    avatar,
    address,
    joined,
    employment,
    departmentId,
    designationId,
    branchId,
    managerId,
    teamId,
    role,
    [...new Set(roles.filter((r) => r !== role))],
    permissions,
    scope,
    profileId
  ];
  if (old.id) {
    await db.query(
      `UPDATE company_memberships SET employee_name=$3,employee_email=$4,employee_phone=$5,employee_photo=$6,employee_address=$7,
   joining_date=$8,employment_type=$9,department_id=$10,designation_id=$11,branch_id=$12,reporting_manager_id=$13,team_id=$14,
   role_id=$15,employee_roles=$16,employee_permissions=$17,employee_scope=$18,role_profile_id=$19,updated_at=now()
   WHERE id=$1 AND company_id=$2`,
      args
    );
    // The legacy revision trigger clears the old profile on role changes. Apply the verified replacement in this transaction.
    if (role !== old.role && profileId)
      await db.query('UPDATE company_memberships SET role_profile_id=$3 WHERE id=$1 AND company_id=$2', [
        employeeId,
        ctx.companyId,
        profileId
      ]);
    if ((email !== old.email || role !== old.role) && !old.userId)
      await cancelPending(db, ctx.companyId, employeeId);
  } else {
    await db.query(
      `INSERT INTO company_memberships(id,company_id,employee_name,employee_email,employee_phone,employee_photo,employee_address,
   joining_date,employment_type,department_id,designation_id,branch_id,reporting_manager_id,team_id,role_id,employee_roles,employee_permissions,employee_scope,role_profile_id,status)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'pending')`,
      args
    );
  }
  await logTeam(db, ctx, old.id ? 'employee.updated' : 'employee.created', employeeId, {
    fields: Object.keys(b).filter((k) => fields.includes(k)),
    departmentId,
    designationId
  });
  if (assignmentChanged)
    await logTeam(db, ctx, 'permissions.assigned', employeeId, {
      role,
      roles,
      scope,
      permissions,
      profileId
    });
  const receipt =
    b.delivery === undefined ? {} : await inviteEmployee(db, ctx, employeeId, { delivery: b.delivery });
  return {
    message: old.id ? 'Employee updated.' : 'Employee created.',
    ...receipt,
    employee: await employeeRecord(db, ctx.companyId, employeeId)
  };
}

async function cancelPending(db, company, id) {
  await db.query(
    "UPDATE company_invitations SET status='revoked' WHERE company_id=$1 AND membership_id=$2 AND status='pending'",
    [company, id]
  );
}
export async function changeStatus(db, ctx, id, b) {
  v.body(b, ['revision', 'status']);
  const current = await employeeRecord(db, ctx.companyId, id),
    status = v.choice(b.status, ['active', 'inactive', 'revoked', 'archived'], 'employee status');
  checkRevision(current, b.revision);
  if (current.status === 'archived') throw conflict('This employee is archived.');
  const stored =
    status === 'active'
      ? current.userId
        ? 'active'
        : 'pending'
      : status === 'inactive'
        ? 'suspended'
        : 'removed';
  if (stored === 'active' || stored === 'pending') {
    if (current.status !== 'active' && current.status !== 'pending') await teamCapacity(db, ctx.companyId);
    for (const role of [current.role, ...current.roles])
      await requireStaffEntitlement(db, ctx.companyId, role);
    if (current.departmentId) await validateEmployment(db, ctx, id, current);
  } else {
    // End access immediately. Keep historical work assignments and return active reports to the owner.
    const reports = await db.query(
      "UPDATE company_memberships SET reporting_manager_id=NULL WHERE company_id=$1 AND reporting_manager_id=$2 AND status IN ('active','pending') RETURNING id",
      [ctx.companyId, id]
    );
    for (const report of reports.rows)
      await logTeam(db, ctx, 'employee.manager_changed', report.id, {
        previousManagerId: id,
        managerId: null
      });
    await releaseDepartmentLeadership(db, ctx, id);
    await cancelPending(db, ctx.companyId, id);
  }
  await db.query(
    `UPDATE company_memberships SET status=$3,archived_at=CASE WHEN $4 THEN now() ELSE NULL END,
  employee_revoked_at=CASE WHEN $3 IN ('suspended','removed') THEN clock_timestamp() ELSE employee_revoked_at END,updated_at=now() WHERE id=$1 AND company_id=$2`,
    [id, ctx.companyId, stored, status === 'archived']
  );
  // Locked sessions run the same revision-time check in lockedUser, avoiding reverse lock order.
  if (current.userId && ['suspended', 'removed'].includes(stored))
    await db.query(
      `DELETE FROM sessions WHERE token_hash IN (
  SELECT token_hash FROM sessions WHERE user_id=$1 AND active_company_id=$2 FOR UPDATE SKIP LOCKED)`,
      [current.userId, ctx.companyId]
    );
  await logTeam(db, ctx, 'employee.status_changed', id, { previous: current.status, status });
  return { message: 'Employee access updated.', employee: await employeeRecord(db, ctx.companyId, id) };
}
