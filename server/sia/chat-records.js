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
async function customerStatus(db,ctx) {
  const evidence = {}, actions = [];
  if (has(ctx,'customers.read')) {
    const b = new Bindings();
    const where = scope(ctx,'contacts',b);
    const {rows:[row]} = await db.query(`SELECT count(*)::int AS total FROM company_contacts r
      WHERE ${where.join(' AND ')}`,b.values);
    evidence.contacts=row.total;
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
    Object.assign(evidence,{openLeads:row.open,unreadEnquiries:row.unread,overdueFollowUps:row.overdue});
    actions.push(leads);
  }
  return {source:'Company records',evidence:actions.length?evidence:{access:false},actions};
}

// Only called inside the current authenticated conversation's company transaction.
// A mention in chat is a draft, even when an earlier reply claimed success.
export async function recordReply(db,ctx,intent) {
  const {kind,draft,correct} = intent;
  if (['setup','section','records','capabilities'].includes(kind) ||
      ctx.channel==='setup' && ['add','draft','team'].includes(kind)) return ownerReply(db,ctx,intent);
  if (kind==='clarify') return {evidence:{person:'ambiguous'}};
  const name = (draft?.name || intent.name)?.replace(/^[a-z]/,letter=>letter.toUpperCase());
  const company = ctx.channel==='company';
  const canAdd = company && has(ctx,'members.manage');
  const actions = !company ? [setup] : canAdd ? [add] : has(ctx,'members.read') ? [team] : [];
  const context = {draft:Boolean(draft),...(correct&&{previousClaimIncorrect:true}),employeeCreated:false};
  if (kind==='add' || kind==='draft') {
    const allowed=canAdd && ctx.role==='owner';
    return {evidence:{...context,reviewRequired:true,canReview:allowed},actions,
      ...(allowed&&{review:employeeReview(ctx.companyId,intent)})};
  }
  if (!company) return {evidence:{...context,companyCreated:false},actions};
  if (kind==='customers') return customerStatus(db,ctx);
  const counts=await rosterCounts(db,ctx,name);
  if (!counts) return {evidence:{...context,directoryAccess:false}};
  const {active,pending,recorded,present,half_day:halfDay}=counts;
  const evidence=kind==='team'
    ? {activeEmployeesExcludingOwner:active,pending,recorded,present,halfDay,availability:'unknown'}
    : {...context,matches:counts.total,active,pending};
  return {source:'Company records',evidence,actions:[team]};
}
