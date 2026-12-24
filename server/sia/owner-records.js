import {workListViews} from '../models/operations/work-list-views.js';
import {Bindings,definitions,has,readPermission,scope} from '../operations/core.js';
import {HttpError} from '../errors.js';
import {employeePage} from '../team/directory.js';
import {setupGuide} from '../setup/guide.js';
import {privateRegistrationProgress} from '../auth/setup-draft.js';
import {employeeReview,guideReply,nextSetupStep,registrationReply,ownerResources,recordActions} from '../../shared/vceo-owner.js';

const columns = {
  contacts:'r.kind', leads:'r.stage AS status,r.priority,r.follow_up', tasks:'r.status,r.priority,r.due_date',
  projects:'r.reference,r.status,r.scheduled_date', service:'r.status,r.priority,r.follow_up',
  funding:'r.status,r.follow_up', orders:'r.status,r.expected_date', purchases:'r.status,r.expected_date',
  inventory:`r.sku,r.warehouse,r.unit,(SELECT coalesce(sum(m.on_hand_delta-m.reserved_delta),0)/1000.0
    FROM inventory_movements m WHERE m.company_id=r.company_id AND m.item_id=r.id) AS available`,
  suppliers:'r.contact', invoices:`r.status,r.due_date,(SELECT outstanding/100.0 FROM invoice_financial_balances f
    WHERE f.company_id=r.company_id AND f.id=r.id) AS balance`, bills:'r.due_date'
};

// A narrow, tenant-scoped snapshot for chat. Fetch the full record again in the
// signed-in review form so private addresses and edit payloads stay out of history.
async function lookup(db,ctx,{resource:kind,value:query,status,recordId,priority,due}) {
  if (kind==='employees') {
    const filter=['active','inactive','pending'].includes(status)?{status}:{};
    const {employees,total} = await employeePage(db,ctx,{search:query,pageSize:'5',...filter});
    return {items:employees.map(({id,name,employeeId,status})=>({id,label:name,reference:employeeId,status})),total};
  }
  readPermission(ctx,kind);
  const [table,,,title] = definitions[kind];
  const b = new Bindings(), where = scope(ctx,kind,b);
  if (recordId) where.push('r.id='+b.add(recordId));
  if (priority) where.push('r.priority='+b.add(priority));
  if (due && Object.hasOwn(workListViews[kind]||{},due)) where.push(workListViews[kind][due]);
  if (status && Object.hasOwn(workListViews[kind]||{},status)) {
    where.push(workListViews[kind][status]);
  } else if (status && status!=='overdue') {
    const column=kind==='leads'?'stage':'status';
    if (status==='open' && kind==='leads') where.push("r.stage NOT IN ('won','lost')");
    else where.push('r.'+column+'='+b.add(status));
  }
  if (query) {
    const term = b.add(query);
    const names = [title,...(kind==='projects'?['reference']:kind==='inventory'?['sku']:kind==='contacts'?['phone','email']:[])];
    where.push('('+names.map(column=>'strpos(lower(r.'+column+'),lower('+term+'))>0').join(' OR ')+')');
  }
  const {rows} = await db.query('SELECT r.id,r.'+title+' AS label,'+columns[kind]+',count(*) OVER() AS total FROM '+
    table+' r WHERE '+where.join(' AND ')+' ORDER BY label,r.id LIMIT 5',b.values);
  return {items:rows,total:Number(rows[0]?.total||0)};
}

const sectionQueries = {
  '/distributor/quotations':['quotations.read',`SELECT reference||' · v'||version AS label,status,count(*) OVER() AS total
    FROM quotation_versions WHERE company_id=$1 ORDER BY created_at DESC,id LIMIT 5`],
  '/distributor/leads':['leads.read',`SELECT e.title AS label,e.status,count(*) OVER() AS total
    FROM enquiry_recipients w JOIN customer_enquiries e ON e.id=w.enquiry_id
    WHERE w.company_id=$1 ORDER BY w.created_at DESC,e.id LIMIT 5`],
  '/distributor/offers':['offers.read',`SELECT p.name AS label,o.status,count(*) OVER() AS total
    FROM distributor_offers o JOIN catalogue_products p ON p.id=o.product_id
    WHERE o.company_id=$1 ORDER BY o.updated_at DESC,o.id LIMIT 5`]
};

async function sectionReply(db,ctx,{label,path}) {
  const actions=[{label,path}];
  const query=sectionQueries[path];
  if (!query) return {evidence:{resource:label,navigation:true},actions};
  if (!has(ctx,query[0])) return {evidence:{access:false}};
  const {rows}=await db.query(query[1],[ctx.companyId]);
  const total=Number(rows[0]?.total||0);
  return {source:'Company records',evidence:{resource:label,operation:'read',matches:total},
    facts:rows.map((row,i)=>({id:'row'+i,label,text:row.label+' · '+row.status.replaceAll('_',' ')})),actions};
}

// A company awaiting activation can use its setup guide and prepare an
// employee form. Operational record lookups stay in the active workspace.
export async function companySetupReply(db,ctx,intent) {
  if (['add','draft'].includes(intent.kind) && has(ctx,'members.manage'))
    return {evidence:{draft:true,reviewRequired:true,employeeCreated:false},review:employeeReview(ctx.companyId,intent)};
  if (intent.kind==='setup') return setupStatus(db,ctx,intent);
  // Never answer an unrelated workspace question with account progress or a
  // checklist review. Previewing the menu doesn't activate operational data.
  return {actions:[],evidence:{lifecycle:ctx.lifecycle,operationalRecords:'available after activation',
    ...(intent.kind==='section' && {section:intent.label})}};
}

// The saved decision and the resulting checklist state can differ. In
// particular, planning to invite people or list an offer creates neither.
function setupBlocker(step,choices,counts) {
  if (step.state==='later') return 'deferred';
  if (step.state==='pending') return 'invitation awaiting acceptance';
  if (step.id==='offers' && counts.offers==null ||
      step.id==='team' && (counts.employees==null || counts.invitations==null)) return 'status unavailable';
  if (step.id==='offers' && choices.offers_mode==='use_offers') return 'first offer missing';
  if (step.id==='team' && choices.team_mode==='invite_team') return 'no active teammate or pending invitation';
  if (step.id==='communications') return 'review unconfirmed';
  if (['offers','team','opening'].includes(step.id)) return 'choice required';
  return 'details incomplete';
}

// Always rebuild this snapshot inside the current company authorization. The
// model must never receive the owner's name, addresses, history or identifiers.
export async function loadSetupGuide(db,ctx) {
  if (!ctx.companyId || !has(ctx,'company.setup.read'))
    throw new HttpError(403,'PERMISSION_DENIED','Company setup access is required.');
  const {rows:[row]}=await db.query(`SELECT c.id,c.revision,c.lifecycle,c.marketplace_status,c.storefront_published,
      o.profile_saved_at,o.brand_saved_at,o.business_saved_at
    FROM companies c JOIN company_onboarding o ON o.company_id=c.id WHERE c.id=$1`,[ctx.companyId]);
  if (!row) throw new HttpError(404,'NOT_FOUND','Company setup not found.');
  const {profile_saved_at,brand_saved_at,business_saved_at,...company}=row;
  const onboarding={profile_saved_at,brand_saved_at,business_saved_at};
  return {company,guide:await setupGuide(db,ctx,{company,onboarding})};
}

const choiceSteps=['offers','team','opening','communications'];
const setupCounts=['offers','publishedOffers','employees','invitations','coverage'];
const workspaceCounts=[...setupCounts,'customers','inventory','invoices','imports'];

function projectSetup({company,guide},{change,goal='status',step}={}) {
  const {actions,review}=guideReply({company,guide},change);
  const pending=guide.steps.filter(s=>['todo','later','pending'].includes(s.state));
  const first=nextSetupStep(pending);
  const recommendation=first ? {nextTitle:first.title,nextState:first.state} : {};
  if (['profile','identity','priority'].includes(goal)) {
    const profile=guide.steps.find(s=>s.id===(goal==='identity'?'identity':'company'));
    return {actions:goal==='priority'?actions:[{label:profile.title,path:profile.url}],
      evidence:{goal,profileSaved:profile.state==='saved',...(goal==='priority' && recommendation)}};
  }
  // A requested review can revisit a saved preference, but cannot supersede
  // an existing offer, employee membership or pending invitation.
  const next=step || goal==='question'
    ? guide.steps.find(s=>s.id===step && choiceSteps.includes(s.id) && !['saved','pending'].includes(s.state))
    : pending.find(s=>s.state!=='pending' && choiceSteps.includes(s.id));
  const inline=review?.operation==='decisions' && ['guide','blockers','question'].includes(goal) && Boolean(next);
  // setupGuide omits unauthorized counts by returning null. Keep real zeroes
  // distinct from unavailable data. Operational totals require activation.
  const fields=company.lifecycle==='active' ? workspaceCounts : setupCounts;
  const counts=Object.fromEntries(fields.filter(key=>Number.isSafeInteger(guide.counts[key]))
    .map(key=>[key,guide.counts[key]]));
  const {offers_mode,team_mode,opening_mode,communications_reviewed}=guide.choices;
  return {actions,review:inline ? {...review,inline:true} : review,evidence:{
    lifecycle:company.lifecycle,marketplace:company.marketplace_status,storefrontPublished:company.storefront_published,
    completed:guide.completed,total:guide.total,remaining:pending.map(s=>s.title),pending:pending.length,
    states:Object.fromEntries(guide.steps.map(s=>[s.id,s.state])),counts,
    choices:{offers:offers_mode,team:team_mode,opening:opening_mode,communicationsReviewed:communications_reviewed},
    blockers:pending.map(s=>setupBlocker(s,guide.choices,counts)),goal,inline,...(inline && {next:next.id}),
    ...(goal==='status' && recommendation),
    reviewRequired:inline || (Boolean(review) && Boolean(pending.length))}};
}

export function setupEvidence(snapshot,options) {
  return projectSetup(snapshot,options).evidence;
}

async function setupStatus(db,ctx,intent) {
  if (!has(ctx,'company.setup.read')) return {evidence:{setupAccess:false}};
  return projectSetup(await loadSetupGuide(db,ctx),intent);
}

export async function ownerReply(db,ctx,intent) {
  if (ctx.channel==='setup') {
    const draft = await privateRegistrationProgress(db,ctx.userId);
    const {actions,review}=registrationReply(draft,intent);
    return {actions,review,evidence:{registrationDraft:Boolean(draft),companyCreated:false,
      plannedPositions:draft?.team?.reduce((n,row)=>n+row.count,0)||0,reviewRequired:true,
      ...(draft?.flowVersion===3&&{step:draft.step+1,steps:6})}};
  }
  if (ctx.role!=='owner'||ctx.channel!=='company')return {evidence:{access:false}};
  if (intent.kind==='capabilities') return {
    evidence:{available:['record lookup','draft for review','navigation']},
    actions:[{label:'Company setup',path:'/distributor/setup'},{label:'Dashboard',path:'/distributor/dashboard'}]};
  if (intent.kind==='setup') return setupStatus(db,ctx,intent);
  if (intent.kind==='section') return sectionReply(db,ctx,intent);

  const {resource,operation,value,verb} = intent;
  const [label,route] = ownerResources[resource];
  const employee = resource==='employees';
  const [,read,write] = employee ? [null,'members.read','members.manage'] : definitions[resource];
  if (!has(ctx,read)) return {evidence:{access:false}};
  const list = {label:'View '+route.replaceAll('-',' '),path:'/distributor/'+route};
  const actions = [list];
  const evidence={resource,operation,reviewRequired:false};
  const reply = {source:'Company records',actions,evidence};
  const review = {companyId:ctx.companyId,resource,operation,value,verb};
  const special=recordActions[operation];
  if (operation!=='read' && !has(ctx,special?.[2] || write)) return {...reply,evidence:{...evidence,access:false}};
  if (operation==='create') {
    actions.unshift({label:'Full '+label.toLowerCase()+' form',path:employee?'/distributor/team?view=add':'/distributor/new?kind='+resource});
    return {...reply,evidence:{...evidence,draft:true,reviewRequired:true},review};
  }
  const {items,total} = await lookup(db,ctx,intent);
  evidence.matches=total;
  const text=[];
  for (const row of items) {
    const date = row.due_date || row.follow_up || row.scheduled_date || row.expected_date;
    text.push([row.label,row.reference,row.sku,row.warehouse,row.status?.replaceAll('_',' '),row.kind,
      row.available!=null && Number(row.available)+' '+row.unit+' available',
      row.balance!=null && row.status==='issued' && Number(row.balance).toLocaleString('en-IN',{style:'currency',currency:'INR'})+' outstanding',
      row.priority && row.priority+' priority',date && String(date).slice(0,10)].filter(Boolean).join(' · '));
  }
  if (!employee && items.length===1) {
    const row=items[0];
    actions.unshift({label:'Open record',path:'/distributor/record?kind='+resource+'&id='+row.id});
    reply.match={resource,id:row.id};
    if (intent.recordId || value && !['remove','deleteFile'].includes(operation))
      review.target={id:row.id,label:row.label,status:row.status};
  }
  if (intent.recordId && !total) return reply;
  if (operation==='remove' && resource!=='contacts') {
    const alternate={tasks:'cancel',projects:'cancel',employees:'archive',purchases:'cancel',
      invoices:'void',orders:'cancel',funding:'withdraw'}[resource];
    evidence.alternative=alternate||null;
    if(alternate)reply.review=review;
  } else if (operation==='deleteFile' && !['projects','service','funding','invoices','orders'].includes(resource)) {
    evidence.supported=false;
  } else if (employee && operation==='note' || operation==='update' &&
      (['bills','suppliers'].includes(resource) || resource==='purchases' && verb!=='approve')) {
    evidence.fullRecordRequired=true;
  } else if (operation!=='read') reply.review=review;
  evidence.reviewRequired=!!reply.review;
  reply.facts=text.map((line,i)=>({id:'row'+i,label,text:line}));
  return reply;
}
