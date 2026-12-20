import {ownerReply} from './owner-records.js';
import {employeeReview} from '../../shared/vceo-owner.js';
import {rosterCounts} from '../team/directory.js';
import {Bindings,has,scope} from '../operations/core.js';
import {salesSourcePredicate} from '../team/access.js';

const setup = {label:'Set up company',path:'/distributor/setup'};
const team = {label:'View team',path:'/distributor/team?view=employees'};
const add = {label:'Add employee',path:'/distributor/team?view=add'};
const customers = {label:'View customers',path:'/distributor/customers'};
const leads = {label:'View leads',path:'/distributor/crm'};
const count = (n,noun,plural=noun+'s') => n+' '+(n===1?noun:plural);

async function customerStatus(db,ctx) {
  const lines = [], actions = [];
  if (has(ctx,'customers.read')) {
    const b = new Bindings();
    const where = scope(ctx,'contacts',b);
    const {rows:[row]} = await db.query(`SELECT count(*)::int AS total FROM company_contacts r
      WHERE ${where.join(' AND ')}`,b.values);
    lines.push('You have '+count(row.total,'customer contact')+' on file.');
    actions.push(customers);
  }
  if (has(ctx,'leads.read')) {
    const b = new Bindings();
    const where = scope(ctx,'leads',b);
    const company = b.add(ctx.companyId);
    const assigned = salesSourcePredicate(ctx,b,'w.company_id','w.enquiry_id');
    const {rows:[row]} = await db.query(`SELECT count(*)::int AS open,
      count(*) FILTER (WHERE r.follow_up < (now() AT TIME ZONE 'Asia/Kolkata')::date)::int AS overdue,
      (SELECT count(*)::int FROM enquiry_recipients w
        WHERE w.company_id=${company} AND ${assigned} AND w.viewed_at IS NULL) AS unread
      FROM crm_leads r WHERE ${where.join(' AND ')} AND r.stage NOT IN ('won','lost')`,b.values);
    lines.push('Your pipeline has '+count(row.open,'open lead')+' and '+count(row.unread,'unread enquiry','unread enquiries')+'.');
    if (row.open) lines.push(count(row.overdue,'follow-up')+(row.overdue===1?' is':' are')+' overdue.');
    actions.push(leads);
  }
  if (!lines.length) return {text:'I don’t have access to customer or lead records in this workspace.'};
  return {source:'Company records',text:lines.join(' '),actions};
}

// Only called inside the current authenticated conversation's company transaction.
// A mention in chat is a draft, even when an earlier reply claimed success.
export async function recordReply(db,ctx,intent) {
  const {kind,draft,correct} = intent;
  if (['setup','section','records','capabilities'].includes(kind) ||
      ctx.channel==='setup' && ['add','draft','team'].includes(kind)) return ownerReply(db,ctx,intent);
  if (kind==='clarify') return {text:'Which person do you mean? Please give me their name.'};
  const name = (draft?.name || intent.name)?.replace(/^[a-z]/,letter=>letter.toUpperCase());
  const shift = draft?.shift.replace(/^(day|night)shift$/i,'$1 shift');
  const summary = draft ? name+' ('+[draft.role,shift].filter(Boolean).join(', ')+')' : '';
  const company = ctx.channel==='company';
  const canAdd = company && has(ctx,'members.manage');
  const actions = !company ? [setup] : canAdd ? [add] : has(ctx,'members.read') ? [team] : [];
  if (kind==='add' || kind==='draft') {
    const intro = draft ? 'These details are a draft for '+summary+'. ' : '';
    if (canAdd && ctx.role==='owner') return {text:intro+'Review the employee details and access before saving.',actions,
      review:employeeReview(ctx.companyId,intent)};
    return {text:intro+'Ask the company owner to review and add this employee.',actions};
  }
  const recall = (draft ? 'You mentioned '+summary+' in this chat. ' : '') +
    (correct ? 'I was wrong to say I added them. I didn’t change your roster. ' : draft ? 'That didn’t create an employee record. ' : '');
  if (!company) return {text:recall+'No company is set up for this account yet. I can’t check live records.',actions};
  if (kind==='customers') return customerStatus(db,ctx);
  const counts = await rosterCounts(db,ctx,name);
  if (!counts) return {text:recall+'I don’t have access to the employee directory.'};
  if (kind==='team') {
    const lines = ['Your roster has '+count(counts.active,'active employee')+', excluding the owner.'];
    if (counts.pending) lines.push(count(counts.pending,'employee profile')+(counts.pending===1?' is':' are')+' pending.');
    if (counts.active && counts.recorded!==undefined) {
      if (!counts.recorded) lines.push('No attendance has been recorded today for the active team.');
      else {
        const away = counts.recorded-counts.present-counts.half_day;
        lines.push(`Today’s attendance shows ${counts.present} present, ${counts.half_day} on a half day, ${away} absent or on leave and ${counts.active-counts.recorded} unrecorded.`);
      }
    }
    if (counts.active) lines.push('I can’t confirm who is free right now.');
    return {source:'Company records',text:lines.join(' '),actions:[team]};
  }
  if (!counts.total) return {text:recall+`I found no current employee with the exact name “${name}”.`,actions};
  const match = counts.total===1
    ? `One employee named “${name}” is listed as ${counts.active?'active':counts.pending?'pending':'inactive'}.`
    : `There are ${counts.total} employees named “${name}”. Check the directory to identify the right person.`;
  return {text:recall+match,actions:[team]};
}
