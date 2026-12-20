import { privateTeamSuggestions } from '../auth/setup-draft.js';
import { config } from '../config.js';
import { HttpError, badInput } from '../errors.js';
import * as v from '../validation.js';
import { accessOptions } from './access.js';
import { companyPermissions } from '../permissions.js';

export const notFound = () =>
  new HttpError(404, 'TEAM_RECORD_NOT_FOUND', 'This team record was not found in your company.');
export const conflict = (message) => new HttpError(409, 'TEAM_CONFLICT', message);
export const employmentTypes = ['full_time', 'part_time', 'contract', 'freelancer', 'intern', 'temporary'];

const employeeSelect = `SELECT m.id,m.user_id AS "userId", 'EMP-' || lpad(m.employee_number::text,greatest(5,length(m.employee_number::text)), '0') AS "employeeId",
 coalesce(m.employee_name,nullif(m.staff_details->>'name',''),u.display_name) AS name,coalesce(m.employee_email,u.email) AS email,
 coalesce(m.employee_phone,m.staff_details->>'phone','') AS phone,coalesce(m.employee_photo,'') AS photo,
 coalesce(m.employee_address,'') AS address,m.joining_date AS "joiningDate",coalesce(m.employment_type,
  CASE WHEN m.role_id='part_time_sales' THEN 'part_time' END) AS "employmentType",
 m.department_id AS "departmentId",m.designation_id AS "designationId",m.branch_id AS "branchId",
 m.reporting_manager_id AS "managerId",m.team_id AS "teamId",m.role_id AS role,m.employee_roles AS roles,
 m.role_profile_id AS "profileId",m.employee_permissions AS permissions,m.employee_scope AS scope,(m.employee_scope IS NOT NULL) AS managed,
 CASE WHEN m.archived_at IS NOT NULL THEN 'archived' WHEN m.status='removed' THEN 'revoked' WHEN m.status='suspended' THEN 'inactive' ELSE m.status END AS status,
 m.people_revision AS revision,i.state AS "invitationStatus",m.created_at AS "createdAt"
 FROM company_memberships m LEFT JOIN users u ON u.id=m.user_id
 LEFT JOIN LATERAL (SELECT CASE WHEN status='pending' AND expires_at<=now() THEN 'expired' ELSE status END AS state
 FROM company_invitations WHERE company_id=m.company_id AND membership_id=m.id ORDER BY created_at DESC,id DESC LIMIT 1) i ON true
 WHERE m.company_id=$1 AND m.role_id<>'owner'`;

const directoryFields = `id,"userId","employeeId",name,email,"departmentId","designationId","branchId","managerId",
 "teamId",role,roles,"profileId",scope,managed,status,revision,"invitationStatus","createdAt","employmentType"`;
function pageInteger(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > max)
    throw badInput('Choose a valid page and a page size of up to 100 employees.');
  return Number(value);
}
export async function employeePage(db, ctx, query) {
  v.body(
    query,
    ['page', 'pageSize', 'search', 'departmentId', 'designationId', 'branchId', 'employmentType', 'status'],
    []
  );
  const requested = pageInteger(query.page, 1, 2147483647),
    pageSize = pageInteger(query.pageSize, 12, 100),
    args = [ctx.companyId];
  const conditions = [];
  const param = (value) => {
    args.push(value);
    return '$' + args.length;
  };
  for (const key of ['departmentId', 'designationId', 'branchId']) {
    if (query[key]) conditions.push('"' + key + '"=' + param(v.uuid(query[key])));
  }
  if (query.employmentType)
    conditions.push(
      '"employmentType"=' + param(v.choice(query.employmentType, employmentTypes, 'employment type'))
    );
  if (query.status)
    conditions.push(
      'status=' +
        param(
          v.choice(query.status, ['pending', 'active', 'inactive', 'revoked', 'archived'], 'employee status')
        )
    );
  if (query.search) {
    const term = v.text(query.search, 'employee search', 100),
      needle = param(term.toLowerCase());
    let match = `position(${needle} in lower(concat_ws(' ',name,phone,"employeeId")))>0`;
    if (/^[+\d ().-]+$/.test(term) && /\d/.test(term))
      match +=
        ' OR position(' + param(term.replace(/\D/g, '')) + " in regexp_replace(phone,'[^0-9]','','g'))>0";
    conditions.push('(' + match + ')');
  }
  const filtered =
    ' FROM (' +
    employeeSelect +
    ') employees' +
    (conditions.length ? ' WHERE ' + conditions.join(' AND ') : '');
  const total = Number((await db.query('SELECT count(*)' + filtered, args)).rows[0].count);
  const page = Math.min(requested, Math.max(1, Math.ceil(total / pageSize)));
  // A directory page carries thumbnails; private addresses belong in individual profiles.
  const employees = (
    await db.query(
      'SELECT ' +
        directoryFields +
        ',phone,photo,"joiningDate"' +
        filtered +
        ' ORDER BY "createdAt" DESC,id LIMIT ' +
        param(pageSize) +
        ' OFFSET ' +
        param((page - 1) * pageSize),
      args
    )
  ).rows;
  return { employees, total, page, pageSize };
}

export async function employeeRecord(db, company, id) {
  const employee = (await db.query(employeeSelect + ' AND m.id=$2', [company, id])).rows[0];
  if (!employee) throw notFound();
  if (!employee.managed && employee.userId)
    employee.permissions = await companyPermissions(db, employee.role, company, employee.userId);
  return employee;
}

// The assistant needs counts and exact-name matches, never a directory export.
// Use the same names and lifecycle states as Team Management.
export async function rosterCounts(db,ctx,name=null) {
  if (ctx.role!=='owner' || !ctx.permissions.includes('members.read')) return null;
  const attendance = !name && ctx.permissions.includes('hr.attendance.manage');
  const result = await db.query(`
    WITH roster AS (SELECT id,status FROM (${employeeSelect}) directory
      WHERE status <> 'archived' AND ($2::text IS NULL OR lower(trim(name))=lower($2)))
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE r.status='active')::int AS active,
      count(*) FILTER (WHERE r.status='pending')::int AS pending
      ${attendance ? `,count(a.status)::int AS recorded,
        count(*) FILTER (WHERE a.status='present')::int AS present,
        count(*) FILTER (WHERE a.status='half_day')::int AS half_day` : ''}
    FROM roster r
    ${attendance ? `LEFT JOIN LATERAL (
        SELECT status FROM employee_attendance_revisions
        WHERE company_id=$1 AND employee_id=r.id AND work_date=(now() AT TIME ZONE 'Asia/Kolkata')::date
        ORDER BY revision DESC LIMIT 1
      ) a ON r.status='active'` : ''}`,[ctx.companyId,name]);
  return result.rows[0];
}

async function readActivity(db, company, employee) {
  const args = [company];
  const filter = employee
    ? ' AND (a.target_id=$2 OR a.actor_user_id=$3 OR EXISTS (SELECT 1 FROM company_invitations i WHERE i.id=a.target_id AND i.company_id=a.company_id AND i.membership_id=$2))'
    : " AND (a.action LIKE 'team.%' OR a.action LIKE 'member.%' OR a.action LIKE 'invitation.%')";
  if (employee) args.push(employee.id, employee.userId);
  return (
    await db.query(
      `SELECT a.id::text,a.action,a.target_id AS "targetId",u.display_name AS actor,a.created_at AS "createdAt"
  FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.company_id=$1` +
        filter +
        ' ORDER BY a.created_at DESC,a.id DESC LIMIT 200',
      args
    )
  ).rows;
}

export async function profile(db, ctx, id) {
  const employee = await employeeRecord(db, ctx.companyId, id);
  const args = [ctx.companyId, employee.userId];
  const assignments = {};
  if (employee.userId) {
    assignments.tasks = (
      await db.query(
        'SELECT id,title AS name,status FROM business_tasks WHERE company_id=$1 AND assignee_id=$2 ORDER BY title',
        args
      )
    ).rows;
    assignments.projects = (
      await db.query(
        `SELECT p.id,p.name,p.status FROM installation_projects p WHERE p.company_id=$1 AND (p.manager_id=$2
   OR EXISTS(SELECT 1 FROM project_assignments a WHERE a.project_id=p.id AND a.company_id=p.company_id AND a.user_id=$2)) ORDER BY p.name`,
        args
      )
    ).rows;
    assignments.customers = (
      await db.query(
        `SELECT DISTINCT c.id,c.name FROM crm_leads l JOIN company_contacts c ON c.id=l.contact_id AND c.company_id=l.company_id
   WHERE l.company_id=$1 AND l.assignee_id=$2 ORDER BY c.name`,
        args
      )
    ).rows;
  }
  return { employee, activity: await readActivity(db, ctx.companyId, employee), assignments };
}

export async function directory(db, ctx, _id, query = {}) {
  const company = [ctx.companyId];
  const rows = async (sql, args = company) => (await db.query(sql, args)).rows;
  const templates = await rows(
    `SELECT d.code,d.name,jsonb_agg(jsonb_build_object('code',s.code,'name',s.name,'level',s.level,'defaultRole',s.default_role,'defaultPermissions',s.default_permissions) ORDER BY s.name) AS designations
  FROM department_templates d JOIN designation_templates s ON s.department_code=d.code GROUP BY d.code,d.name,d.position ORDER BY d.position`,
    []
  );
  const departments =
    await rows(`SELECT d.id,d.code,d.name,d.template_code AS "templateCode",d.description,d.head_id AS "headId",d.status,
  count(m.id)::int AS "employeeCount" FROM company_departments d LEFT JOIN company_memberships m ON m.department_id=d.id AND m.company_id=d.company_id AND m.archived_at IS NULL
  WHERE d.company_id=$1 GROUP BY d.id ORDER BY d.name`);
  const designations =
    await rows(`SELECT id,department_id AS "departmentId",code,name,level,status,default_role AS "defaultRole",default_permissions AS "defaultPermissions"
  FROM company_designations WHERE company_id=$1 ORDER BY name`);
  const branches = await rows('SELECT id,name FROM company_branches WHERE company_id=$1 ORDER BY name');
  const profiles = await rows(
    'SELECT id,name,base_role AS "baseRole",permissions,active FROM company_role_profiles WHERE company_id=$1 ORDER BY name'
  );
  const teams = await rows('SELECT id,name FROM company_teams WHERE company_id=$1 AND active ORDER BY name');
  const employees = await rows(
    'SELECT ' + directoryFields + ' FROM (' + employeeSelect + ') employees ORDER BY "createdAt" DESC,id'
  );
  const invitations =
    await rows(`SELECT id,membership_id AS "employeeId", email,CASE WHEN status='pending' AND expires_at<=now() THEN 'expired' ELSE status END AS status,
  expires_at AS "expiresAt",created_at AS "createdAt",delivery FROM company_invitations WHERE company_id=$1 ORDER BY created_at DESC`);
  const [owner] = await rows(
    "SELECT m.id,u.display_name AS name FROM company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=$1 AND m.status='active' AND m.role_id='owner' ORDER BY m.created_at,m.id LIMIT 1"
  );
  const current = employees.filter((row) => row.status !== 'archived');
  const counts = (groups, key) => {
    const totals = new Map();
    for (const e of current) totals.set(e[key], 1 + (totals.get(e[key]) || 0));
    const result = groups.map(({ id, name }) => ({ id, name, count: totals.get(id) || 0 }));
    if (totals.has(null)) result.push({ id: null, name: 'Unassigned', count: totals.get(null) });
    return result;
  };
  const overview = {
    totalEmployees: current.length,
    activeEmployees: current.filter((e) => e.status === 'active').length,
    inactiveEmployees: current.filter((e) => ['inactive', 'revoked'].includes(e.status)).length,
    pendingInvitations: invitations.filter((i) => i.status === 'pending').length,
    activeDepartments: departments.filter((d) => d.status === 'active').length,
    byDepartment: counts(departments, 'departmentId'),
    byBranch: counts(branches, 'branchId'),
    recentEmployees: current.slice(0, 5)
  };
  return {
    ...(query.planned==='1' && {plannedMembers:await privateTeamSuggestions(db,ctx)}),
    templates,
    departments,
    designations,
    branches,
    teams,
    profiles,
    employees,
    invitations,
    owner,
    overview,
    activity: await readActivity(db, ctx.companyId),
    access: await accessOptions(db),
    emailAvailable: config.mailEnabled && Boolean(config.dataEncryptionKey)
  };
}
