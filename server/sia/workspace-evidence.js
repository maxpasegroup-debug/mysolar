// Resolve trained help topics against the signed-in account on every turn.
// No paths, identities, SQL, user-entered fields or access tokens go to Qwen.
import {definitions} from '../operations/core.js';
import {businessOverview} from '../operations/read.js';
import {authority,labels,visibleState} from '../automation/intelligence.js';
import {configured} from '../automation/autopilot.js';
import {policy,enabled,operationFeature} from '../commercial/policy.js';
import {HttpError} from '../errors.js';
import {ownerResources,recordActions} from '../../shared/vceo-owner.js';
import {autopilotModes,planStates} from '../../shared/owner-workspace.js';
import {screenByName,topics} from './workspace-model.js';
import {visibleTab} from './dashboard-tabs.js';

const centre={label:'Automation Centre',path:'/distributor/vceo?view=automation'};
const overview={label:'Business overview',path:'/distributor/dashboard?view=business'};

function permitted(ctx,key,commercial,operation){
  const [,read,write]=key==='employees' ? [null,'members.read','members.manage'] : definitions[key];
  const has=p=>ctx.permissions.includes(p);
  if(!has(read))return;
  const {name,route,parent,group,label}=topics.get(key);
  const operations=['read'];
  const writable=enabled(commercial,operationFeature(key));
  if(writable && has(write))operations.push('prepare changes for owner review');
  for(const [id,[kind,title,permission]] of Object.entries(recordActions)){
    if(kind===key && (!operation || operation===id) && writable && has(permission))operations.push(title);
  }
  return {name,section:parent,group,screen:label,operations,
    action:{label,path:'/distributor/'+route}};
}

async function planningAccess(db,ctx){
  try{
    return await authority(db,ctx);
  }catch(error){
    if(error instanceof HttpError && error.code==='AUTOPILOT_ACCESS')return null;
    throw error;
  }
}

// Exact lookups are projections of application data. Never ask the writer
// to guess a private name, reorder the hierarchy or paraphrase policy state.
export function workspaceReadout({evidence,companyName}){
  if(!evidence)return;
  const {goal,workspace,section,group,screen,task,mode,control,pending}=evidence;
  if(goal==='company' && companyName)return workspace;
  if(goal==='guide'||goal==='screen')
    return [[section,group,screen].filter(Boolean).join(' → '),task].filter(Boolean).join('\n');
  if(goal==='plan' && Object.hasOwn(autopilotModes,mode))
    return [centre.label,autopilotModes[mode],planStates[pending]||control].join(' · ');
}

export async function workspaceEvidence(db,ctx,intent){
  const {goal,resource}=intent;
  if(ctx.channel!=='company'||ctx.role!=='owner'||ctx.lifecycle!=='active'||
    !ctx.companyId||!ctx.permissions.includes('workspace.read')){
    return {evidence:{goal:'restricted',workspace:ctx.channel==='setup'?'Company setup':'Limited workspace',
      requirement:'active business owner workspace'}};
  }
  const evidence={goal,workspace:'MY SOLAR Business Owner dashboard'};
  if(goal==='company'){
    const company=(await db.query('SELECT name FROM companies WHERE id=$1',[ctx.companyId])).rows[0];
    if(!company)return {evidence:{goal:'restricted',requirement:'active company'}};
    return {source:'Company records',evidence,companyName:company.name};
  }
  if(goal==='screen'){
    const item=screenByName(resource);
    if(!item || !visibleTab(ctx,item) || (item.group&&!visibleTab(ctx,item.group)) || (item.view&&!ctx.permissions.includes('sia.read')))
      return {evidence:{goal:'restricted',requirement:'module permission'}};
    return {evidence:{...evidence,section:item.parent,group:item.group?.label,screen:item.label},
      actions:[{label:item.label,path:item.path||'/distributor/vceo?view='+item.view}]};
  }
  if(goal==='guide'){
    const item=topics.has(resource)&&permitted(ctx,resource,await policy(db,ctx.companyId),intent.operation);
    if(!item)return {evidence:{goal:'restricted',requirement:'module permission'}};
    const {action,screen,section,group,operations}=item;
    const requested=recordActions[intent.operation]?.[1];
    const task=requested && operations.includes(requested) ? requested : undefined;
    if(requested && !task)return {evidence:{goal:'restricted',requirement:'permission for '+requested},actions:[action]};
    return {evidence:{...evidence,section,group,screen,task,readOnly:operations.length===1},actions:[action]};
  }
  const access=await planningAccess(db,ctx);
  if(goal==='plan'){
    if(!access)return {evidence:{goal:'restricted',requirement:'Autopilot entitlement and owner permissions'}};
    const policy=(await db.query('SELECT mode FROM executive_policies WHERE company_id=$1 AND owner_id=$2 AND membership_id=$3',
      [ctx.companyId,ctx.userId,ctx.membershipId])).rows[0];
    const mode=policy?.mode||'paused';
    const pending=mode!=='paused' && (await db.query(`SELECT state FROM (
      SELECT ${visibleState} AS state FROM executive_runs r WHERE company_id=$1 AND owner_id=$2
      ) plans WHERE state IN ('planning','pending') LIMIT 1`,
      [ctx.companyId,ctx.userId])).rows[0]?.state;
    const control=mode==='paused'?'Set up':configured()?'Prepare plan':'Refresh Autopilot';
    return {actions:[centre],evidence:{...evidence,mode,control,pending:pending||undefined,
      plannerEnabled:configured(),executed:false},pilot:true};
  }
  if(goal==='overview'){
    const {cards}=await businessOverview(db,ctx);
    // Only integer counts. Outstanding balances, free text and event history
    // stay in the existing reporting tools with their own access checks.
    const metrics=cards.filter(row=>!row.money && Number.isSafeInteger(row.value));
    // Keep counts next to their original labels in the UI. The language
    // model only needs the highest-priority active subject to propose a step.
    const urgency=row=>row.value>0 && /overdue|unread|threshold|awaiting/i.test(row.label)?1:0;
    metrics.sort((a,b)=>urgency(b)-urgency(a)||b.value-a.value);
    const active=metrics.filter(row=>row.value>0);
    const actions=[];
    for(const {kind} of active){
      const link=topics.has(kind)?permitted(ctx,kind)?.action:
        kind==='quotations'?{label:'All quotations',path:'/distributor/quotations'}:
        kind==='enquiries'?{label:'My Solar Leads',path:'/distributor/leads'}:undefined;
      if(link && !actions.some(a=>a.path===link.path))actions.push(link);
      if(actions.length===2)break;
    }
    if(access)actions.push(centre);
    return {source:'Company records',summary:true,actions:[overview,...actions],
      evidence:{...evidence,priority:active[0]?.label,screen:actions[0]?.label||overview.label},
      facts:metrics.map(({label,value},i)=>({id:'metric'+i,label,text:String(value)}))};
  }
  const commercial=await policy(db,ctx.companyId);
  const features=Object.keys(ownerResources).map(key=>permitted(ctx,key,commercial)).filter(Boolean);
  const examples=['leads','employees','tasks','invoices','projects','service']
    .map(key=>permitted(ctx,key,commercial)).filter(item=>item?.operations.length>1).slice(0,3);
  const available=access ? Object.entries(labels).filter(([key])=>
    !['collection','service','project'].includes(key)||access[key]).map(([,name])=>name) : [];
  return {actions:[overview,...examples.slice(0,2).map(c=>c.action),...(access?[centre]:[])],
    evidence:{...evidence,readable:features.map(f=>f.name),reviewForms:examples.map(f=>f.name),
      planning:available,...(intent.code&&{source:'app navigation and action definitions',rawSourceAccess:false})}};
}
