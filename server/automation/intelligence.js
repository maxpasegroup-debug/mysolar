import {createHash} from 'node:crypto';
import {HttpError} from '../errors.js';
import {companyPermissions} from '../permissions.js';
import {enabled,policy} from '../commercial/policy.js';
import {osAccess} from '../commercial/os-access.js';
import {requireStaffEntitlement} from '../commercial/growth.js';

export const today="(now() AT TIME ZONE 'Asia/Kolkata')::date";
export const visibleState=`CASE WHEN r.state='pending' AND r.expires_at<=now() THEN 'expired'
  WHEN r.state='planning' AND r.created_at<now()-interval '2 minutes' THEN 'failed' ELSE r.state END`;
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const required=['workspace.read','sia.read','automation.manage','automation.read','members.read',
  'crm.read','crm.manage','tasks.manage','tasks.own','customers.read','hr.attendance.manage'];

export async function authority(db,ctx) {
  const commercial=await policy(db,ctx.companyId);
  if(ctx.role!=='owner'||ctx.lifecycle!=='active'||!required.every(p=>ctx.permissions.includes(p))||
     !['sia_ceo','projects','team','crm'].every(key=>enabled(commercial,key))||
     !(await osAccess(db,ctx.companyId)).unlocked)
    throw new HttpError(403,'AUTOPILOT_ACCESS','An active owner workspace with automation, team, tasks and CRM access is required.');
  return {
    project:ctx.permissions.includes('projects.read'),
    service:ctx.permissions.includes('service.read')&&enabled(commercial,'service'),
    collection:ctx.permissions.includes('finance.read')&&enabled(commercial,'finance'),
    sales:ctx.permissions.includes('orders.read')&&enabled(commercial,'orders')
  };
}

// Compare two time series models on rolling holdouts. The range is empirical
// forecast error, not a confidence guarantee. Exclude the incomplete current day.
export function forecast(values) {
  if(values.length<4||!values.some(n=>n>0))return null;
  const models=[
    xs=>xs.reduce((a,b)=>a+b,0)/xs.length,
    xs=>xs.reduce((a,b)=>a*.5+b*.5)
  ];
  const scores=models.map(predict=>{
    const errors=values.slice(2).map((y,i)=>Math.abs(y-predict(values.slice(0,i+2))));
    return {estimate:Math.round(predict(values)),mae:Math.ceil(errors.reduce((a,b)=>a+b)/errors.length)};
  });
  const best=scores[1].mae<scores[0].mae?1:0;
  return {...scores[best],method:best?'exponential':'mean',weeks:values.length,last:values.at(-1)};
}

export async function outlook(db,company,access) {
  const rows=(await db.query(`WITH windows AS (
      SELECT day,day+7 AS stop FROM generate_series(1,8) AS n
      CROSS JOIN LATERAL (SELECT ${today}-7*n AS day) d
      WHERE day>=(SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date FROM companies WHERE id=$1)
    ) SELECT w.day,
    (SELECT count(*)::int FROM crm_leads l WHERE company_id=$1
        AND (l.created_at AT TIME ZONE 'Asia/Kolkata')::date>=w.day AND (l.created_at AT TIME ZONE 'Asia/Kolkata')::date<w.stop) AS leads,
    (SELECT count(*)::int FROM business_tasks t WHERE company_id=$1 AND status='completed'
        AND (completed_at AT TIME ZONE 'Asia/Kolkata')::date>=w.day AND (completed_at AT TIME ZONE 'Asia/Kolkata')::date<w.stop) AS closed,
    ${access.sales?`(SELECT coalesce(round(sum(total_paise)/100),0)::float8 FROM business_orders WHERE company_id=$1
        AND status IN ('confirmed','processing','partially_fulfilled','fulfilled')
        AND (confirmed_at AT TIME ZONE 'Asia/Kolkata')::date>=w.day AND (confirmed_at AT TIME ZONE 'Asia/Kolkata')::date<w.stop)`:'NULL'} AS sales
    FROM windows w ORDER BY w.day`,[company])).rows;
  const counts=(await db.query(`SELECT ${today}::text AS day,
    (SELECT count(*)::int FROM crm_leads WHERE company_id=$1 AND stage NOT IN ('won','lost')) AS open,
    (SELECT count(*)::int FROM crm_leads WHERE company_id=$1 AND assignee_id IS NULL AND stage NOT IN ('won','lost')) AS unassigned,
    (SELECT count(*)::int FROM business_tasks WHERE company_id=$1 AND status NOT IN ('completed','cancelled') AND due_date<${today}) AS overdue,
    (SELECT count(*)::int FROM business_tasks WHERE company_id=$1 AND status NOT IN ('completed','cancelled') AND due_date<${today}+7) AS due,
    (SELECT count(*)::int FROM executive_actions WHERE company_id=$1 AND created_at>=(${today}::timestamp AT TIME ZONE 'Asia/Kolkata')) AS used`,[company])).rows[0];
  const completed=forecast(rows.map(r=>r.closed));
  return {...counts,leads:forecast(rows.map(r=>r.leads)),completed,sales:access.sales?forecast(rows.map(r=>r.sales)):null,
    capacityGap:completed?Math.max(0,counts.due-completed.estimate):null};
}

export async function roster(db,company,staff=null) {
  if(staff?.length===0)return [];
  // Apply the policy list after the same directory cutoff the owner sees, but
  // before workload lookups and individual effective-permission checks.
  const members=(await db.query(`WITH directory AS (
     SELECT m.id,m.user_id,m.company_id,m.role_id,u.display_name AS name,m.staff_details->>'territory' AS territory
     FROM company_memberships m JOIN users u ON m.user_id=u.id
     WHERE m.company_id=$1 AND m.status='active' AND u.status='active' AND m.role_id<>'owner'
       AND m.employee_scope IS DISTINCT FROM 'tasks'
     ORDER BY m.id LIMIT 250
    ) SELECT m.user_id AS id,m.role_id,m.name,m.id AS membership,m.territory,
     coalesce((SELECT status FROM employee_attendance_revisions WHERE company_id=m.company_id
       AND employee_id=m.id AND work_date=${today} ORDER BY revision DESC LIMIT 1),'unknown') AS attendance,
     (SELECT count(*)::int FROM business_tasks t WHERE t.company_id=m.company_id AND t.assignee_id=m.user_id
       AND t.status NOT IN ('completed','cancelled')) AS tasks,
     (SELECT count(*)::int FROM crm_leads l WHERE l.company_id=m.company_id AND l.assignee_id=m.user_id
       AND l.stage NOT IN ('won','lost')) AS leads,
     (SELECT count(*)::int FROM executive_actions a WHERE a.company_id=m.company_id AND a.assignee_id=m.user_id
       AND a.created_at>now()-interval '7 days') AS recent
     FROM directory m WHERE ($2::uuid[] IS NULL OR m.user_id=ANY($2)) ORDER BY m.id`,[company,staff])).rows;
  const eligible=[];
  for(const m of members){
    const perms=await companyPermissions(db,m.role_id,company,m.id);
    if(!['crm.manage','crm.read','tasks.own'].every(p=>perms.includes(p)))continue;
    try{await requireStaffEntitlement(db,company,m.role_id);}
    catch(e){if(e instanceof HttpError)continue;throw e;}
    eligible.push({id:m.id,name:m.name,membership:m.membership,load:m.tasks+m.leads,territory:m.territory?.trim()||'',
      available:!['absent','leave'].includes(m.attendance),half:m.attendance==='half_day',recent:m.recent});
  }
  return eligible;
}

// Beta-Bernoulli update over the owner's explicit allocation preferences.
// These are matches to the routing policy, never employee performance ratings.
export function fit(member,feedback,kind,cap) {
  let yes=2,no=2;
  for(const f of feedback)if(f.employee_id===member.id&&f.kind===kind){
    if(f.helpful)yes++;else no++;
  }
  const room=1-member.load/cap;
  const rotation=1/(1+member.recent);
  return Math.round(100*(0.45*room+0.35*yes/(yes+no)+0.2*rotation));
}

export const sources={allocate:'leads',followup:'leads',project:'projects',service:'service',collection:'invoices'};
export const labels={allocate:'Assign lead and prepare follow-up',followup:'Review overdue lead follow-up',
  project:'Review delayed installation',service:'Review overdue service request',collection:'Review overdue invoice'};
const exclude=`NOT EXISTS(SELECT 1 FROM executive_actions a WHERE a.company_id=r.company_id AND a.record_id=r.id
  AND (a.resolved_at IS NULL OR a.revision=r.revision))`;

async function cases(db,company,access,canAssign) {
  const leads=canAssign?(await db.query(`SELECT r.id,r.revision,r.contact_id,r.location,r.assignee_id AS assignee,r.priority,r.title,
    CASE WHEN r.assignee_id IS NULL THEN 'allocate' ELSE 'followup' END AS kind,
    greatest(0,${today}-coalesce(r.follow_up,(r.created_at AT TIME ZONE 'Asia/Kolkata')::date)) AS days,
    (SELECT l.assignee_id FROM crm_leads l WHERE l.company_id=r.company_id AND l.contact_id=r.contact_id
     AND l.id<>r.id AND l.assignee_id IS NOT NULL AND l.stage NOT IN ('lost','won') ORDER BY l.created_at DESC,l.id LIMIT 1) AS continuity
    FROM crm_leads r WHERE r.company_id=$1 AND r.stage NOT IN ('won','lost')
    AND (r.assignee_id IS NULL OR r.follow_up<=${today}) AND (r.follow_up IS NULL OR r.follow_up<=${today})
    AND ${exclude} AND NOT EXISTS(SELECT 1 FROM business_tasks t WHERE t.company_id=r.company_id AND t.contact_id=r.contact_id
     AND t.status NOT IN ('completed','cancelled') AND (r.assignee_id IS NULL OR t.assignee_id=r.assignee_id))
    ORDER BY case r.priority when 'urgent' then 1 when 'high' then 2 when 'normal' then 3 else 4 end,days DESC,r.id LIMIT 48`,[company])).rows:[];
  const reviews=[];
  for(const [kind,table,due,condition] of [
    ['service','service_requests','follow_up',"status NOT IN ('resolved','closed')"],
    ['project','installation_projects','scheduled_date',"status NOT IN ('completed','cancelled')"],
    ['collection','customer_invoices','due_date',"status='issued' AND EXISTS(SELECT 1 FROM invoice_financial_balances b WHERE b.company_id=r.company_id AND b.id=r.id AND b.outstanding>0)"]
  ])if(access[kind]){
    const rows=(await db.query(`SELECT id,revision,reference AS title,${today}-${due} AS days,
      ${kind==='service'?"CASE WHEN priority IN ('urgent','high') THEN priority ELSE 'normal' END":"'normal'"} AS priority
      FROM ${table} r WHERE r.company_id=$1 AND ${condition} AND ${due}<${today} AND ${exclude}
      ORDER BY ${due},id LIMIT 2`,[company])).rows;
    reviews.push(...rows.map(r=>({...r,kind})));
  }
  return {leads,reviews};
}

export async function snapshot(db,ctx,p,access) {
  const company=ctx.companyId;
  const metrics=await outlook(db,company,access);
  const pool=(await roster(db,company,p.staff)).filter(m=>m.available);
  const work=await cases(db,company,access,pool.length>0);
  const feedback=(await db.query(`SELECT employee_id,kind,helpful FROM executive_feedback WHERE company_id=$1
    AND owner_id=$2 ORDER BY recorded_at DESC,run_id,employee_id LIMIT 400`,[company,ctx.userId])).rows;
  const options=[], reserved=new Set(), contacts=new Set(), alternatives=[];
  const add=(r,m,score)=>options.push({kind:r.kind,id:r.id,revision:r.revision,title:r.title,
    priority:r.priority,days:r.days,assignee:m.id,name:m.name,load:m.load,fit:score,due:metrics.day,
    continuity:Boolean(r.assignee||r.continuity),territoryMatch:Boolean(m.territory)});
  for(const row of work.leads){
    if(contacts.has(row.contact_id))continue;
    const location=row.location.toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
    const assigned=row.assignee||row.continuity;
    const candidates=pool.flatMap(m=>{
      const cap=m.half?Math.ceil(p.load_limit/2):p.load_limit;
      if((assigned&&assigned!==m.id)||m.load+(row.assignee?1:2)>cap)return [];
      if(m.territory&&!m.territory.toLowerCase().split(',').some(t=>location.includes(t.trim())))return [];
      return [{m,score:fit(m,feedback,row.kind,cap)}];
    }).sort((a,b)=>b.score-a.score || a.m.recent-b.m.recent);
    if(!candidates.length)continue;
    const best=candidates.find(c=>!reserved.has(c.m.id))||candidates[0];
    add(row,best.m,best.score);
    contacts.add(row.contact_id);
    reserved.add(best.m.id);
    const alternative=candidates.find(c=>c.m.id!==best.m.id&&c.score>=best.score-2);
    if(alternative)alternatives.push({row,...alternative});
    if(options.length>=4)break;
  }
  // Sensitive domains may only produce internal review tasks for the owner.
  const ordered=work.reviews.sort((a,b)=>Number(b.priority==='urgent')-Number(a.priority==='urgent')||b.days-a.days);
  const first=ordered.filter((r,i)=>ordered.findIndex(x=>x.kind===r.kind)===i);
  for(const r of first)
    add(r,{id:ctx.userId,name:'Owner',load:metrics.due},50);
  for(const {row,m,score} of alternatives.slice(0,8-options.length))add(row,m,score);
  const limit=Math.max(0,Math.min(3,p.daily_limit-metrics.used));
  const fingerprint=digest({revision:p.revision,metrics,options,limit,staff:pool,feedback});
  return {metrics,options,limit,fingerprint};
}
