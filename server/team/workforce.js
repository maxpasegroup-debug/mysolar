import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { limit } from '../auth/security.js';
import { badInput, HttpError } from '../errors.js';
import { decimal } from '../purchase/money.js';
import { withCompany } from '../tenancy/context.js';
import * as v from '../validation.js';
import { conflict, notFound } from './directory.js';
import { logTeam } from './structure.js';

const grants = { attendance: 'hr.attendance.manage', payroll: 'hr.payroll.prepare' };
const denied = () => new HttpError(403, 'PERMISSION_DENIED', 'Your permissions do not allow this change.');
const stale = () => conflict('The record changed. Refresh the record before saving again.');
const actorFields = 'r.recorded_at AS "recordedAt", u.display_name AS "recordedBy"';
const attendanceFields = 'r.id, r.revision, r.work_date::text AS date, r.status, r.worked_minutes AS minutes, r.note, ' + actorFields;
const payrollFields = 'r.id, r.revision, r.period::text AS period, r.status, r.items, r.note, r.earnings_paise AS "earningsPaise", r.deductions_paise AS "deductionsPaise", (r.earnings_paise-r.deductions_paise) AS "netPaise", ' + actorFields;

function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))
    throw badInput('Enter a valid calendar date.');
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value)
    throw badInput('Enter a valid calendar date.');
  return value;
}

function validMonth(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(value))
    throw badInput('Choose a valid month.');
  return value + '-01';
}

function checkRevision(value, current) {
  if (!Number.isSafeInteger(value) || value < 0) throw badInput('Enter a valid revision.');
  if (value !== (current?.revision || 0)) throw stale();
}

// Employees can inspect their own published records. Delegates cannot author their own records.
// For assigned-record scopes, an explicitly assigned direct report is the employee record.
async function people(db, ctx, kind, employeeId = null) {
  const args = [ctx.companyId, ctx.membershipId];
  let managed = 'FALSE';
  if (ctx.role === 'owner') managed = 'TRUE';
  else if (ctx.permissions.includes(grants[kind])) {
    const group = {
      branch: ['branch_id',ctx.branchId], department: ['department_id',ctx.departmentId], team: ['team_id',ctx.teamId]
    }[ctx.employeeScope];
    if (ctx.employeeScope === 'company') managed = 'TRUE';
    else if (group && group[1]) {
      args.push(group[1]);
      managed = 'm.' + group[0] + '=$' + args.length;
    } else if (['records','custom'].includes(ctx.employeeScope)) managed = 'm.reporting_manager_id=$2';
    managed = '(' + managed + " AND m.status='active' AND m.id<>$2)";
  }
  let target = '';
  if (employeeId) {
    args.push(v.uuid(employeeId));
    target = ' AND m.id=$' + args.length;
  }
  const rows = (await db.query(`SELECT m.id, coalesce(m.employee_name,nullif(m.staff_details->>'name',''),u.display_name,m.employee_email) AS name,
    m.id=$2 AS self, coalesce(${managed},false) AS "canManage"
    FROM company_memberships m LEFT JOIN users u ON u.id=m.user_id
    WHERE m.company_id=$1 AND m.role_id<>'owner' AND (m.id=$2 OR ${managed})${target}
    ORDER BY self DESC, name, m.id`, args)).rows;
  return rows;
}

async function employee(db, ctx, kind, employeeId, write = false) {
  const [person] = await people(db, ctx, kind, employeeId);
  if (!person) throw notFound();
  if (write && !person.canManage) throw denied();
  return person;
}

async function readMonth(db, ctx, kind, query) {
  v.body(query, ['employeeId','month'], ['month']);
  const start = validMonth(query.month);
  const person = await employee(db, ctx, kind, v.uuid(query.employeeId ?? ctx.membershipId));
  const args = [ctx.companyId, person.id, start];
  if (kind === 'attendance') {
    const source = `FROM employee_attendance_revisions r JOIN users u ON u.id=r.recorded_by
      WHERE r.company_id=$1 AND r.employee_id=$2 AND r.work_date>=$3::date AND r.work_date<($3::date+interval '1 month')`;
    const records = (await db.query('SELECT DISTINCT ON (r.work_date) ' + attendanceFields + ' ' + source + ' ORDER BY r.work_date DESC,r.revision DESC',args)).rows;
    const history = (await db.query('SELECT '+attendanceFields+' '+source+' ORDER BY r.recorded_at DESC,r.revision DESC,r.id LIMIT 60',args)).rows;
    return { employee:person, records, history };
  }
  const statements = (await db.query('SELECT '+payrollFields+
    ' FROM employee_payroll_revisions r JOIN users u ON u.id=r.recorded_by WHERE r.company_id=$1 AND r.employee_id=$2 AND r.period=$3::date'+
    (person.canManage ? '' : " AND r.status='final'")+' ORDER BY r.revision DESC LIMIT 60',args)).rows;
  return { employee:person, statement:statements[0] || null, history:statements, canFinalize:ctx.role==='owner' };
}

async function recordAttendance(db,ctx,input) {
  v.body(input,['employeeId','date','status','minutes','note','revision'],['employeeId','date','status','minutes','revision']);
  const person = await employee(db,ctx,'attendance',v.uuid(input.employeeId),true);
  const date = validDate(input.date);
  const status = v.choice(input.status,['present','absent','leave','half_day'],'attendance status');
  const minutes = input.minutes;
  if (!Number.isSafeInteger(minutes) || minutes<0 || minutes>1440 ||
      (['absent','leave'].includes(status) && minutes!==0))
    throw badInput('Worked minutes must be 0–1440 and must be zero for leave or absence.');
  const note = v.description(input.note ?? '');
  const current = (await db.query('SELECT id,revision FROM employee_attendance_revisions WHERE company_id=$1 AND employee_id=$2 AND work_date=$3 ORDER BY revision DESC LIMIT 1',[ctx.companyId,person.id,date])).rows[0];
  checkRevision(input.revision,current);
  const id = current?.id || randomUUID(), revision = input.revision+1;
  await db.query(`INSERT INTO employee_attendance_revisions(id,revision,company_id,employee_id,work_date,status,worked_minutes,note,recorded_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[id,revision,ctx.companyId,person.id,date,status,minutes,note,ctx.userId]);
  await logTeam(db,ctx,current ? 'attendance.corrected' : 'attendance.recorded',person.id,{recordId:id,revision});
  return {id,revision};
}

function payLines(items) {
  if (!Array.isArray(items) || !items.length || items.length>40)
    throw badInput('Include between 1 and 40 payroll items.');
  let earnings = 0n, deductions = 0n;
  const lines = items.map(item => {
    v.body(item,['kind','label','amount']);
    const kind = v.choice(item.kind,['earning','deduction'],'payroll item type');
    const label = v.text(item.label,'payroll item label',100);
    const amount = decimal(item.amount,2,'INR amount');
    if (!amount) throw badInput('Each payroll amount must be greater than zero.');
    if (kind==='earning') earnings += amount;
    else deductions += amount;
    return {kind,label,amountPaise:String(amount)};
  });
  if (!earnings || deductions>earnings)
    throw badInput('Include earnings sufficient to cover the deductions.');
  return {lines,earnings:String(earnings),deductions:String(deductions)};
}

async function savePayroll(db,ctx,input) {
  v.body(input,['employeeId','month','items','note','revision'],['employeeId','month','items','revision']);
  const person = await employee(db,ctx,'payroll',v.uuid(input.employeeId),true);
  const start = validMonth(input.month);
  const current = (await db.query('SELECT id,status,revision FROM employee_payroll_revisions WHERE company_id=$1 AND employee_id=$2 AND period=$3 ORDER BY revision DESC LIMIT 1',[ctx.companyId,person.id,start])).rows[0];
  checkRevision(input.revision,current);
  if (current?.status==='final') throw conflict('This payroll statement is already final.');
  const {lines,earnings,deductions} = payLines(input.items);
  const id=current?.id || randomUUID(), revision=input.revision+1;
  await db.query(`INSERT INTO employee_payroll_revisions(id,revision,company_id,employee_id,period,status,items,earnings_paise,deductions_paise,note,recorded_by)
    VALUES($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10)`,[id,revision,ctx.companyId,person.id,start,JSON.stringify(lines),earnings,deductions,v.description(input.note??''),ctx.userId]);
  await logTeam(db,ctx,'payroll.draft_saved',person.id,{recordId:id,revision});
  return {id,revision};
}

async function finalize(db,ctx,id,input) {
  if (ctx.role!=='owner') throw denied();
  v.body(input,['revision']);
  const current = (await db.query('SELECT employee_id,status,revision FROM employee_payroll_revisions WHERE company_id=$1 AND id=$2 ORDER BY revision DESC LIMIT 1',[ctx.companyId,id])).rows[0];
  if (!current) throw notFound();
  checkRevision(input.revision,current);
  if (current.status==='final') throw conflict('This payroll statement is already final.');
  await db.query(`INSERT INTO employee_payroll_revisions(id,revision,company_id,employee_id,period,status,items,earnings_paise,deductions_paise,note,recorded_by)
    SELECT id,revision+1,company_id,employee_id,period,'final',items,earnings_paise,deductions_paise,note,$4
    FROM employee_payroll_revisions WHERE company_id=$1 AND id=$2 AND revision=$3`,[ctx.companyId,id,current.revision,ctx.userId]);
  await logTeam(db,ctx,'payroll.finalized',current.employee_id,{recordId:id,revision:current.revision+1});
  return {id,revision:current.revision+1,status:'final'};
}

function route(permission,action) {
  return async(req,res) => {
    if (req.method==='POST') await limit(req,'team-workforce',req.session.user_id,180,900);
    res.json(await withCompany(req,permission,(db,ctx) => action(db,ctx,req)));
  };
}

export const workforceRoutes = Router();
for (const kind of ['attendance','payroll']) {
  workforceRoutes.get('/'+kind+'/people',route('workspace.read',async(db,ctx,req) => {
    v.body(req.query,[],[]);
    return {people:await people(db,ctx,kind)};
  }));
  workforceRoutes.get('/'+kind,route('workspace.read',(db,ctx,req) => readMonth(db,ctx,kind,req.query)));
}
workforceRoutes.post('/attendance',route(grants.attendance,(db,ctx,req) => recordAttendance(db,ctx,req.body)));
workforceRoutes.post('/payroll',route(grants.payroll,(db,ctx,req) => savePayroll(db,ctx,req.body)));
workforceRoutes.post('/payroll/:id/finalize',route('members.manage',(db,ctx,req) => finalize(db,ctx,v.uuid(req.params.id),req.body)));
