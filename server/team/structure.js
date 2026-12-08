import { badInput } from '../errors.js';
import * as v from '../validation.js';
import { audit } from '../db/pool.js';
import { conflict, notFound } from './directory.js';
import { validateAccess } from './access.js';

export const logTeam = (db, ctx, action, target, metadata = {}) =>
  audit(db, { actor: ctx.userId, company: ctx.companyId, action: 'team.' + action, target, metadata });
export async function releaseDepartmentLeadership(db, ctx, membershipId) {
  const {rows} = await db.query(
    'UPDATE company_departments SET head_id=NULL WHERE company_id=$1 AND head_id=$2 RETURNING id',
    [ctx.companyId, membershipId]
  );
  for (const department of rows)
    await logTeam(db, ctx, 'department.head_changed', department.id, {previousHeadId: membershipId, headId: null});
}
const code = (value, name) => {
  const result = v
    .text(
      value ||
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, ''),
      'code',
      80
    )
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(result))
    throw badInput('Use letters, digits, underscores or hyphens for the code.');
  return result;
};
export async function addDepartment(db, ctx, b) {
  v.body(b, ['name', 'code', 'description', 'templateCode'], []);
  let name,
    short,
    template = null;
  if (b.templateCode) {
    template = (
      await db.query('SELECT * FROM department_templates WHERE code=$1', [
        v.text(b.templateCode, 'department template')
      ])
    ).rows[0];
    if (!template) throw badInput('Choose an existing department template.');
  }
  name = v.text(b.name ?? template?.name, 'department name');
  short = code(b.code ?? template?.code, name);
  const id = (
    await db.query(
      'INSERT INTO company_departments(company_id,template_code,code,name,description) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      [ctx.companyId, template?.code ?? null, short, name, v.description(b.description ?? '')]
    )
  ).rows[0].id;
  if (template)
    await db.query(
      `INSERT INTO company_designations(company_id,department_id,code,name,level,default_role,default_permissions)
  SELECT $1,$2,code,name,level,default_role,default_permissions FROM designation_templates WHERE department_code=$3`,
      [ctx.companyId, id, template.code]
    );
  await logTeam(db, ctx, 'department.created', id);
  return { id, message: 'Department is active.' };
}
export async function editDepartment(db, ctx, id, b) {
  v.body(b, ['name', 'code', 'description', 'headId', 'status'], []);
  const d = (
    await db.query('SELECT * FROM company_departments WHERE id=$1 AND company_id=$2 FOR UPDATE', [
      id,
      ctx.companyId
    ])
  ).rows[0];
  if (!d) throw notFound();
  const headId = b.headId === undefined ? d.head_id : b.headId ? v.uuid(b.headId) : null;
  if (
    headId &&
    !(
      await db.query(
        "SELECT 1 FROM company_memberships WHERE id=$1 AND company_id=$2 AND status='active' AND (department_id=$3 OR role_id='owner')",
        [headId, ctx.companyId, id]
      )
    ).rowCount
  )
    throw badInput('Choose an active employee of this department or the owner as department head.');
  const status = v.choice(b.status ?? d.status, ['active', 'archived'], 'department status');
  if (
    status === 'archived' &&
    (
      await db.query(
        "SELECT 1 FROM company_memberships WHERE company_id=$1 AND department_id=$2 AND status IN ('active','pending')",
        [ctx.companyId, id]
      )
    ).rowCount
  )
    throw conflict('Transfer active and pending employees before archiving their department.');
  await db.query(
    'UPDATE company_departments SET name=$3,code=$4,description=$5,head_id=$6,status=$7 WHERE id=$1 AND company_id=$2',
    [
      id,
      ctx.companyId,
      v.text(b.name ?? d.name, 'department name'),
      code(b.code ?? d.code, d.name),
      v.description(b.description ?? d.description),
      headId,
      status
    ]
  );
  await logTeam(db, ctx, 'department.updated', id, { status });
  return { id, message: 'Department updated.' };
}
export async function saveDesignation(db, ctx, id, b) {
  v.body(b, ['departmentId', 'name', 'code', 'level', 'defaultRole', 'defaultPermissions', 'status'], []);
  const d = id
    ? (
        await db.query('SELECT * FROM company_designations WHERE id=$1 AND company_id=$2 FOR UPDATE', [
          id,
          ctx.companyId
        ])
      ).rows[0]
    : {};
  if (!d) throw notFound();
  const department = v.uuid(b.departmentId ?? d.department_id);
  if (d.department_id && department !== d.department_id)
    throw badInput('Create the designation in its new department first.');
  if (
    !(
      await db.query("SELECT 1 FROM company_departments WHERE company_id=$1 AND id=$2 AND status='active'", [
        ctx.companyId,
        department
      ])
    ).rowCount
  )
    throw badInput('Choose an active department.');
  const name = v.text(b.name ?? d.name, 'designation name'),
    short = code(b.code ?? d.code, name),
    level = b.level ?? d.level ?? 4,
    role = b.defaultRole ?? d.default_role ?? 'sales',
    permissions = b.defaultPermissions ?? d.default_permissions ?? [],
    status = v.choice(b.status ?? d.status ?? 'active', ['active', 'archived'], 'designation status');
  if (!Number.isInteger(level) || level < 2 || level > 5)
    throw badInput('Select a reporting level from 2 to 5.');
  await validateAccess(db, { role, roles: [], permissions, scope: 'company' });
  if (
    id &&
    status === 'archived' &&
    (
      await db.query(
        "SELECT 1 FROM company_memberships WHERE designation_id=$1 AND company_id=$2 AND status IN ('active','pending')",
        [id, ctx.companyId]
      )
    ).rowCount
  )
    throw conflict('Transfer active and pending employees before archiving their designation.');
  const args = [ctx.companyId, department, name, short, level, role, permissions, status];
  const result = id
    ? await db.query(
        'UPDATE company_designations SET name=$3,code=$4,level=$5,default_role=$6,default_permissions=$7,status=$8 WHERE company_id=$1 AND department_id=$2 AND id=$9 RETURNING id',
        [...args, id]
      )
    : await db.query(
        'INSERT INTO company_designations(company_id,department_id,name,code,level,default_role,default_permissions,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        args
      );
  id = result.rows[0].id;
  await logTeam(db, ctx, d.id ? 'designation.updated' : 'designation.created', id, { status });
  return { id, message: 'Designation saved.' };
}
export async function addBranch(db, ctx, b) {
  v.body(b, ['name']);
  const id = (
    await db.query('INSERT INTO company_branches(company_id,name) VALUES($1,$2) RETURNING id', [
      ctx.companyId,
      v.text(b.name, 'branch name')
    ])
  ).rows[0].id;
  await logTeam(db, ctx, 'branch.created', id);
  return { id, message: 'Branch created.' };
}
