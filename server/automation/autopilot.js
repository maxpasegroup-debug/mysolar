import {randomUUID} from 'node:crypto';
import {transaction,audit} from '../db/pool.js';
import {HttpError} from '../errors.js';
import {companyPermissions} from '../permissions.js';
import {providerAvailable,settings} from '../sia/config.js';
import {sharedBrain} from '../sia/brain.js';
import {brainModel} from '../sia/ummukulsu.js';
import {authority, snapshot, digest} from './intelligence.js';
import {execute, monitor} from './executive-tools.js';

const conflict=message=>new HttpError(409,'AUTOPILOT_CHANGED',message);
const unavailable=()=>new HttpError(503,'PLANNER_UNAVAILABLE','Planning is unavailable. No business action was taken.');
export const configured=()=>providerAvailable()&&process.env.UMMUKULSU_LOCAL_LLM==='true';
export const currentPolicy=async(db,id)=>(await db.query(
  'SELECT * FROM executive_policies WHERE company_id=$1 FOR UPDATE',[id])).rows[0];

export function evidence({metrics,options,limit},goal){
  const cases=[...new Set(options.map(o=>o.id))],staff=[...new Set(options.map(o=>o.assignee))];
  return {model:brainModel,mode:'autopilot',goal,limit,openLeads:metrics.open,
    overdue:metrics.overdue,expected:metrics.leads?.estimate??null,
    options:options.map(o=>({case:cases.indexOf(o.id),staff:staff.indexOf(o.assignee),
      kind:o.kind,priority:o.priority,load:o.load,fit:o.fit,days:o.days}))};
}

export function selected(output,snapshot){
  const picks=output?.picks;
  if(!Array.isArray(picks)||Object.keys(output).length!==1||picks.length>snapshot.limit||
     picks.some(i=>!Number.isInteger(i)||i<0||i>=snapshot.options.length))throw unavailable();
  const items=picks.map(i=>snapshot.options[i]);
  if(new Set(items.map(x=>x.id)).size!==items.length||new Set(items.map(x=>x.assignee)).size!==items.length)
    throw unavailable();
  return items;
}

async function infer(input) {
  if(!configured())throw unavailable();
  if(!sharedBrain.writerReady){
    sharedBrain.start();
    throw unavailable();
  }
  return sharedBrain.respond(JSON.stringify(input),Math.min(settings.timeout,24000));
}

export async function expire(db,company){
  await db.query(`UPDATE executive_runs SET state=CASE WHEN state='pending' THEN 'expired' ELSE 'failed' END,
    finished_at=now(),error_code=CASE WHEN state='planning' THEN 'LEASE_EXPIRED' END
    WHERE company_id=$1 AND ((state='pending' AND expires_at<=now()) OR
    (state='planning' AND created_at<now()-interval '2 minutes'))`,[company]);
}

async function finish(db,run,state,items=[],actor=null,code=null){
  const completed=state!=='pending';
  const result=await db.query(`UPDATE executive_runs SET state=$3,plan=$4,decided_by=$5,error_code=$6,
    finished_at=CASE WHEN $7 THEN now() END WHERE id=$1 AND company_id=$2 AND state IN ('planning','pending') RETURNING id,state`,
    [run.id,run.company_id,state,JSON.stringify(items),actor,code,completed]);
  if(!result.rowCount)throw conflict('Plan is no longer active.');
  await db.query(`UPDATE executive_policies SET lease=NULL,lease_until=NULL,last_check=now(),last_error=$2,
      next_run=CASE WHEN $4 THEN least(next_run,now()+interval '5 minutes') ELSE next_run END
      WHERE company_id=$1 AND lease=$3`,[run.company_id,code,run.id,run.trigger_kind==='schedule'&&code==='MODEL_UNAVAILABLE']);
  await audit(db,{actor,company:run.company_id,action:'ummukulsu.plan_'+state,target:run.id,
    metadata:{service:'ummukulsu',policyRevision:run.policy_revision,count:items.length,authorizedBy:run.owner_id,code}});
  return result.rows[0];
}

// The caller holds the company lock. Inference runs only after this transaction commits.
async function prepare(db,ctx,id,scheduled){
  const p=await currentPolicy(db,ctx.companyId);
  if(!p||p.mode==='paused'||p.owner_id!==ctx.userId||p.membership_id!==ctx.membershipId)
    throw conflict('Review and enable your policy first.');
  const access=await authority(db,ctx);
  await expire(db,ctx.companyId);
  const previous=(await db.query(`SELECT id,state FROM executive_runs WHERE company_id=$1 AND id=$2`,[ctx.companyId,id])).rows[0];
  if(previous)return {result:previous};
  if(scheduled){
    const due=await db.query(`UPDATE executive_policies SET next_run=now()+interval '30 minutes',last_check=now()
      WHERE company_id=$1 AND next_run<=now() RETURNING company_id`,[ctx.companyId]);
    if(!due.rowCount)return {result:null};
    await monitor(db,ctx);
  }
  const active=(await db.query("SELECT id,state FROM executive_runs WHERE company_id=$1 AND state IN ('pending','planning')",[ctx.companyId])).rows[0];
  if(active)return {result:active};
  const data=await snapshot(db,ctx,p,access);
  if(scheduled){
    const recent=await db.query(`SELECT 1 FROM executive_runs WHERE company_id=$1 AND fingerprint=$2
      AND state IN ('idle','declined','deferred') AND created_at>now()-interval '12 hours' LIMIT 1`,
      [ctx.companyId,data.fingerprint]);
    if(recent.rowCount)return {result:null};
  }
  const record={mode:p.mode,goal:p.goal,staff:p.staff,load_limit:p.load_limit,daily_limit:p.daily_limit};
  const run=(await db.query(`INSERT INTO executive_runs(id,company_id,owner_id,policy_revision,policy,trigger_kind,state,fingerprint,forecast)
    VALUES($1,$2,$3,$4,$5,$6,'planning',$7,$8) RETURNING *`,
    [id,ctx.companyId,ctx.userId,p.revision,record,scheduled?'schedule':'owner',data.fingerprint,data.metrics])).rows[0];
  await db.query(`UPDATE executive_policies SET lease=$2,lease_until=now()+interval '2 minutes' WHERE company_id=$1`,[ctx.companyId,id]);
  if(!data.limit||!data.options.length)return {result:await finish(db,run,'idle',[],null,!data.limit?'DAILY_LIMIT':'NO_ELIGIBLE_WORK')};
  await audit(db,{company:ctx.companyId,action:'ummukulsu.planning',target:id,
    metadata:{service:'ummukulsu',policyRevision:p.revision,trigger:run.trigger_kind}});
  return {data,input:evidence(data,p.goal)};
}

async function conclude(db,ctx,id,decision){
  const p=await currentPolicy(db,ctx.companyId);
  const run=(await db.query(`SELECT *,expires_at<=now() AS expired FROM executive_runs
    WHERE id=$1 AND company_id=$2 AND owner_id=$3 FOR UPDATE`,[id,ctx.companyId,ctx.userId])).rows[0];
  if(!run)throw new HttpError(404,'PLAN_NOT_FOUND','Plan unavailable.');
  if(run.state==='completed' || run.state==='declined')return {id,state:run.state};
  if(!p||p.mode==='paused'||p.revision!==run.policy_revision||p.membership_id!==ctx.membershipId||
      p.owner_id!==ctx.userId||run.state!==(decision.review?'pending':'planning'))
    throw conflict('This plan is no longer active.');
  const access=await authority(db,ctx);
  if(run.expired)return finish(db,run,'expired',run.plan);
  if(!decision.review){
    if(p.lease!==id||Date.parse(p.lease_until)<=Date.now())return finish(db,run,'failed',[],null,'LEASE_EXPIRED');
    if(decision.failed)return finish(db,run,'failed',[],null,'MODEL_UNAVAILABLE');
  }
  if(decision.reject)return finish(db,run,'declined',run.plan,ctx.userId);
  const current=await snapshot(db,ctx,p,access);
  if(current.fingerprint!==run.fingerprint)return finish(db,run,'superseded',run.plan,null,'DATA_CHANGED');
  const items=decision.review?run.plan:decision.items;
  if(!items.length)return finish(db,run,'deferred');
  // Verify the exact approved parameters against this transaction's fresh view.
  if(items.length>current.limit||items.some(item=>!current.options.some(x=>digestFields(x)===digestFields(item))))
    throw conflict('Refresh the source data and create another plan.');
  if(!decision.review && (p.mode!=='automatic'||run.trigger_kind!=='schedule'||
      items.some(i=>!['allocate','followup'].includes(i.kind))))
    return finish(db,run,'pending',items);
  if(!configured())throw unavailable();
  const receipts=await execute(db,ctx,run,items,decision.review?'owner':'policy');
  return finish(db,run,'completed',receipts,decision.review?ctx.userId:null);
}

// PostgreSQL JSONB can reorder object keys.
function digestFields(item){return digest(Object.entries(item).sort(([a],[b])=>a.localeCompare(b)));}
export async function decidePlan(db,ctx,id,reject){return conclude(db,ctx,id,{review:true,reject});}

export async function review(scope,id,scheduled=false) {
  const prepared=await scope((db,ctx)=>prepare(db,ctx,id,scheduled));
  if('result' in prepared)return prepared.result;
  let decision;
  try{
    decision={items:selected(await infer(prepared.input),prepared.data)};
  }catch{
    decision={failed:true};
  }
  return scope((db,ctx)=>conclude(db,ctx,id,decision));
}

function workerScope(company){
  return work=>transaction(async db=>{
    const row=(await db.query(`SELECT p.owner_id,p.membership_id,c.lifecycle FROM executive_policies p
      JOIN companies c ON c.id=p.company_id JOIN company_memberships m ON m.company_id=c.id AND m.id=p.membership_id
      JOIN users u ON u.id=p.owner_id AND m.user_id=u.id WHERE p.company_id=$1 AND c.status='active'
      AND u.status='active' AND m.status='active' AND m.role_id='owner' FOR UPDATE OF c FOR SHARE OF m,u`,[company])).rows[0];
    if(!row)throw new HttpError(403,'OWNER_CHANGED','Owner access changed.');
    const ctx={companyId:company,userId:row.owner_id,membershipId:row.membership_id,role:'owner',lifecycle:row.lifecycle,
      permissions:await companyPermissions(db,'owner',company,row.owner_id)};
    return work(db,ctx);
  });
}

export async function runDue(){
  if(!configured())return;
  const due=await transaction(async db=>(await db.query(`SELECT company_id,revision FROM executive_policies WHERE mode<>'paused'
    AND next_run<=now() ORDER BY next_run LIMIT 3`)).rows);
  for(const {company_id:company,revision} of due){
    try{await review(workerScope(company),randomUUID(),true);}
    catch(error){
      const denied=error.status===403;
      await transaction(async db=>{
        await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE',[company]);
        const updated=await db.query(`UPDATE executive_policies SET last_error=$2,next_run=now()+interval '15 minutes',
          mode=CASE WHEN $3 THEN 'paused' ELSE mode END,revision=revision+CASE WHEN $3 THEN 1 ELSE 0 END
          WHERE company_id=$1 AND mode<>'paused' AND revision=$4`,
          [company,denied?'ACCESS_CHANGED':'RETRY_LATER',denied,revision]);
        if(denied&&updated.rowCount){
          await db.query("UPDATE executive_runs SET state='superseded',finished_at=now() WHERE company_id=$1 AND state IN ('planning','pending')",[company]);
          await audit(db,{company,action:'ummukulsu.access_paused',metadata:{service:'ummukulsu',policyRevision:revision}});
        }
      });
    }
  }
}

export function schedule(){
  if(!configured()||process.env.NODE_ENV==='test')return ()=>{};
  let running=false;
  const timer=setInterval(async()=>{
    if(running)return;
    running=true;
    try{await runDue();}
    catch{console.warn('Ummukulsu schedule unavailable. Check database readiness.');}
    finally{running=false;}
  },60000);
  timer.unref();
  return ()=>clearInterval(timer);
}
