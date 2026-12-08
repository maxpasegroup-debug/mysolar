import { HttpError, badInput } from '../errors.js';
import { staffRoles } from '../permissions.js';

export const accessScopes = ['company', 'branch', 'department', 'team', 'records', 'tasks', 'custom'];
const basic = ['workspace.read', 'company.read'];
const recordPermissions = [
  'hr.attendance.manage', 'hr.payroll.prepare',
  ...basic, 'customers.read', 'crm.read', 'crm.manage', 'leads.read', 'enquiries.manage', 'quotations.read', 'quotations.manage', 'quotations.send', 'projects.assigned.read', 'projects.progress', 'service.assigned',
  'tasks.own', 'workreports.own', 'funding.assigned.read', 'funding.assigned.update',
  'funding.assigned.create', 'funding.assigned.decision', 'employee.files.read', 'employee.files.manage'
];
const grantable = [...recordPermissions,
  'customers.manage', 'orders.read', 'orders.manage', 'inventory.read', 'inventory.manage',
  'inventory.adjust', 'procurement.read', 'procurement.manage', 'procurement.receive',
  'projects.read', 'projects.manage', 'tasks.manage', 'workreports.team', 'workreports.review',
  'service.read', 'service.manage', 'finance.read', 'finance.manage', 'finance.post',
  'accounts.read', 'funding.read', 'funding.manage', 'offers.read', 'offers.manage', 'offers.deactivate'
];
const managedExtras = {
  sales: ['funding.assigned.create', 'funding.assigned.decision', 'employee.files.read', 'employee.files.manage'],
  accounts: ['finance.post', 'employee.files.read', 'employee.files.manage', 'funding.assigned.decision', 'hr.payroll.prepare'],
  field_engineer: ['employee.files.read', 'employee.files.manage'],
  supervisor: ['employee.files.read', 'employee.files.manage', 'hr.attendance.manage','hr.payroll.prepare']
};
const permissionsByScope = Object.fromEntries(accessScopes.map(scope => [scope,
  scope === 'company' ? grantable : scope === 'tasks' ? [...basic, 'tasks.own', 'workreports.own'] : recordPermissions
]));

const suggestions = [
  ['management','Management','supervisor','department',['tasks.own','workreports.own']],
  ['sales','Sales & Marketing','sales','records',['crm.read','crm.manage','tasks.own']],
  ['telecaller','Telecaller','sales','records',['crm.read','crm.manage','tasks.own']],
  ['engineering','Technical & Engineering','field_engineer','records',['projects.assigned.read','projects.progress','tasks.own']],
  ['installation','Installation & Projects','field_engineer','records',['projects.assigned.read','projects.progress','tasks.own']],
  ['service','Service & Maintenance','field_engineer','records',['service.assigned','tasks.own']],
  ['inventory','Purchase & Inventory','inventory_manager','company',['inventory.read','procurement.read','tasks.own']],
  ['logistics','Logistics & Distribution','field_engineer','tasks',['tasks.own']],
  ['finance','Accounts & Finance','accounts','company',['finance.read','tasks.own']],
  ['hr','Administration & HR','supervisor','tasks',['tasks.own']],
  ['support','Customer Support','field_engineer','records',['service.assigned','tasks.own']],
  ['documentation','Documentation & Approvals','field_engineer','records',['projects.assigned.read','tasks.own']],
  ['financing','Loan & Customer Financing','sales','records',['funding.assigned.read','funding.assigned.update','tasks.own']],
  ['loan_coordination_officer','Loan Coordination Officer (LCO)','sales','records',['customers.read','funding.assigned.read','funding.assigned.update','funding.assigned.create','tasks.own']]
];
function allowedForRole(id, permissions) {
  if (!staffRoles.includes(id)) return [];
  return [...new Set([...permissions.filter(p => grantable.includes(p)), ...(managedExtras[id] || [])])];
}

export async function accessOptions(db) {
  const {rows} = await db.query(`SELECT r.id,r.label AS name,array_agg(p.permission_id ORDER BY p.permission_id) AS permissions
    FROM roles r JOIN role_permissions p ON p.role_id=r.id WHERE r.scope='company' AND r.id=ANY($1::text[])
    GROUP BY r.id,r.label ORDER BY r.label`, [staffRoles]);
  const roles = rows.map(r => ({...r, permissions: allowedForRole(r.id, r.permissions)}));
  const permissions = [...new Set(roles.flatMap(r => r.permissions))].sort();
  const templates = suggestions.map(([code,label,role,scope,grants]) => ({
    code, label, role, scope, department: code === 'telecaller' ? 'sales' : code === 'loan_coordination_officer' ? 'financing' : code,
    permissions: [...basic,...grants].filter(p => roles.find(r => r.id === role)?.permissions.includes(p))
  }));
  return {roles, permissions, scopes:accessScopes, permissionsByScope, templates};
}

function grantsFor(roles, scope, requested) {
  const allowed = new Set(roles.flatMap(r => r.permissions));
  return [...new Set([...basic,...requested])].filter(p => allowed.has(p) && permissionsByScope[scope]?.includes(p));
}

export async function validateAccess(db, {role,roles = [], permissions = [],scope}) {
  if (!accessScopes.includes(scope) || !staffRoles.includes(role) || !Array.isArray(roles)
    || roles.some(id => !staffRoles.includes(id)) || !Array.isArray(permissions) || permissions.some(p => typeof p !== 'string'))
    throw badInput('Choose valid staff roles, access scope and permissions.');
  const options = await accessOptions(db);
  const selected = options.roles.filter(r => [role,...roles].includes(r.id));
  const allowed = grantsFor(selected, scope, permissions);
  if (permissions.some(p => !allowed.includes(p))) throw badInput('A selected permission is unavailable for these staff roles or this access scope.');
  return allowed;
}

export async function effectiveManagedPermissions(db, member) {
  if (!accessScopes.includes(member.employee_scope) || !staffRoles.includes(member.role_id)) return [];
  const ids = [member.role_id,...(member.employee_roles || [])].filter(id => staffRoles.includes(id));
  const {rows} = await db.query('SELECT role_id,permission_id FROM role_permissions WHERE role_id=ANY($1::text[])', [ids]);
  const roles = ids.map(id => ({permissions:allowedForRole(id, rows.filter(r => r.role_id === id).map(r => r.permission_id))}));
  const effective = grantsFor(roles, member.employee_scope, member.employee_permissions || []);
  if (!member.role_profile_id) return effective;
  if (!member.active || member.base_role !== member.role_id) return effective.filter(p => basic.includes(p));
  return effective.filter(p => basic.includes(p) || member.permissions?.includes(p));
}

const denied = () => new HttpError(403,'PERMISSION_DENIED','Your employee permissions or assigned scope do not allow this action.');
export function requireManagedPermission(ctx, permission) {
  if (ctx.employeeScope && !ctx.permissions.includes(permission)) throw denied();
}
export function restrictedScope(ctx) {
  return Boolean(ctx.employeeScope && ctx.employeeScope !== 'company');
}

// Each included controller must check its own permission and use the assignment-scoped
// record repository. Legacy endpoints that assume a company-wide audience stay closed.
const scopedReads = [
  /^\/team\/(attendance|payroll)(?:\/people)?$/,
  /^\/team\/personnel\/me\/documents(?:\/[\da-f-]+\/download)?$/,
  /^\/(?:enquiries|quotations)(?:\/[\da-f-]+)?$/,
  /^\/manual-leads\/[\da-f-]+$/,
  /^\/quotation-sources$/,
  /^\/records\/quotations\/[\da-f-]+\/print$/,
  /^\/operations\/(?:dashboard|field|reports|notifications|options)$/,
  /^\/operations\/list\/[^/]+$/,
  /^\/operations\/record\/[^/]+\/[\da-f-]+$/
];
const scopedCommands = [
  /^\/team\/(attendance|payroll)$/,
  /^\/enquiries\/[\da-f-]+\/(?:view|messages|notes|quotations)$/,
  /^\/manual-leads\/[\da-f-]+\/quotations$/,
  /^\/quotations\/[\da-f-]+(?:\/(?:actions|review))?$/,
  /^\/operations\/leads(?:\/[\da-f-]+\/(?:update|response|qualification))?$/,
  /^\/operations\/tasks\/[\da-f-]+\/(?:update|checklist\/[\da-f-]+)$/,
  /^\/operations\/projects\/[\da-f-]+\/(?:milestones|installation\/checks\/[\da-f-]+)$/,
  /^\/operations\/service\/[\da-f-]+\/update$/,
  /^\/operations\/funding(?:\/[\da-f-]+\/(?:progress|decision))?$/,
  /^\/operations\/notifications\/\w+\/[\da-f-]+\/read$/,
  /^\/operations\/record\/[^/]+\/[\da-f-]+\/(?:notes|documents)$/
];
const scopedResources = [
  /^\/files(?:\/[\da-f-]+)?$/,
  /^\/projects\/[\da-f-]+\/surveys$/,
  /^\/operations\/work-reports$/
];

export function authorizeEmployeeRoute(req, ctx) {
  if (!ctx.employeeScope) return;
  const path = req.originalUrl.split('?')[0].replace(/\/{2,}/g,'/').replace(/\/$/,'').toLowerCase();
  const prefix='/api/companies/current';
  const local = path.startsWith(prefix) ? path.slice(prefix.length) : path;
  const read = req.method === 'GET' || req.method === 'HEAD';
  if (/^\/files(?:\/|$)/.test(local)) requireManagedPermission(ctx, read ? 'employee.files.read' : 'employee.files.manage');
  if (!read && /^\/operations\/(?:finance\/|invoices\/[^/]+\/collections$|collections\/)/.test(local))
    requireManagedPermission(ctx,'finance.post');
  if (!read && /^\/operations\/record\/[^/]+\/[^/]+\/documents$/.test(local))
    requireManagedPermission(ctx,'employee.files.manage');
  if (!restrictedScope(ctx) || (read && local === '')) return;
  const routes = read ? scopedReads : scopedCommands;
  if (!scopedResources.some(r => r.test(local)) && !routes.some(r => r.test(local))) throw denied();
}

// Operational records use their responsible employee (or project assignment). Branch,
// department and team scopes include records assigned to active members of that group.
function assigneePredicate(ctx,bind,field) {
  const grouping = {branch:['branch_id',ctx.branchId],department:['department_id',ctx.departmentId],team:['team_id',ctx.teamId]}[ctx.employeeScope];
  if (!grouping) return field + '=' + bind.add(ctx.userId);
  if (!grouping[1]) return 'FALSE';
  return field + ' IN (SELECT sm.user_id FROM company_memberships sm WHERE sm.company_id=' + bind.add(ctx.companyId) +
    " AND sm.status='active' AND sm." + grouping[0] + '=' + bind.add(grouping[1]) + ')';
}

export function managedRecordPredicate(ctx,kind,bind,alias) {
  if (!restrictedScope(ctx)) return null;
  if (kind === 'contacts' && ctx.employeeScope !== 'tasks') return managedContactPredicate(ctx,bind,alias);
  if (kind === 'tasks' || (ctx.employeeScope !== 'tasks' && ['leads','service','funding'].includes(kind)))
    return assigneePredicate(ctx,bind,alias+'.assignee_id');
  if (ctx.employeeScope !== 'tasks' && kind === 'projects')
    return 'EXISTS(SELECT 1 FROM project_assignments pa WHERE pa.company_id='+alias+'.company_id AND pa.project_id='+alias+'.id AND '+assigneePredicate(ctx,bind,'pa.user_id')+')';
  return 'FALSE';
}

export function managedContactPredicate(ctx,bind,alias) {
  // A customer is in the employee's portfolio through a visible assignment.
  const candidates = [
    ['crm.read','leads','crm_leads'], ['funding.assigned.read','funding','funding_applications'],
    ['tasks.own','tasks','business_tasks'], ['service.assigned','service','service_requests'],
    ['projects.assigned.read','projects','installation_projects']
  ];
  const assigneeCtx = restrictedScope(ctx) ? ctx : {...ctx, employeeScope:'records'};
  const conditions = candidates.filter(([permission]) => ctx.permissions.includes(permission)).map(([,kind,table]) =>
    'EXISTS(SELECT 1 FROM '+table+' ar WHERE ar.company_id='+alias+'.company_id AND ar.contact_id='+alias+'.id AND '+
    managedRecordPredicate(assigneeCtx,kind,bind,'ar')+')');
  return '('+(conditions.join(' OR ') || 'FALSE')+')';
}

// A marketplace enquiry belongs to the portfolio of the employee responsible for its
// linked CRM lead. A manual quotation uses its immutable source lead instead.
export function salesSourcePredicate(ctx,bind,company,enquiry,lead=null) {
  if (!ctx || !restrictedScope(ctx)) return 'TRUE';
  const source = lead ? '('+lead+'=assigned_lead.id OR '+enquiry+'=assigned_lead.enquiry_id)' : enquiry+'=assigned_lead.enquiry_id';
  return 'EXISTS(SELECT 1 FROM crm_leads assigned_lead WHERE assigned_lead.company_id='+company+
    ' AND '+source+' AND '+managedRecordPredicate(ctx,'leads',bind,'assigned_lead')+')';
}
