import {withCompany} from '../../tenancy/context.js';
import {audit} from '../../db/pool.js';
import {limit} from '../../auth/security.js';
import {HttpError,badInput} from '../../errors.js';
import * as v from '../../validation.js';
import {sharedBrain} from '../../sia/brain.js';
import {authority,roster,outlook,visibleState} from '../../automation/intelligence.js';
import {memories,remember} from '../../automation/memory.js';
import {configured,currentPolicy,decidePlan,review} from '../../automation/autopilot.js';

const scope=req=>work=>withCompany(req,'automation.manage',async(db,ctx)=>{
  if(ctx.role!=='owner')throw new HttpError(403,'OWNER_ONLY','Only the business owner can manage Autopilot.');
  return work(db,ctx);
});

export async function getPilot(req,res) {
  v.body(req.query,[]);
  res.json(await scope(req)(async(db,ctx)=>{
    const access=await authority(db,ctx);
    if(configured()&&!sharedBrain.writerReady)sharedBrain.start();
    const p=await currentPolicy(db,ctx.companyId);
    const policy=p&&p.owner_id===ctx.userId?p:null;
    const runs=(await db.query(`SELECT r.id,r.plan,
        ${visibleState} AS state,
        r.created_at,r.expires_at,r.finished_at,r.trigger_kind,
        r.error_code,r.policy_revision,r.decided_by IS NOT NULL AS reviewed,
        coalesce((SELECT jsonb_object_agg(a.record_id,jsonb_build_object('task',t.status,'escalated',a.escalated_at IS NOT NULL))
          FROM executive_actions a JOIN business_tasks t ON t.id=a.task_id AND t.company_id=a.company_id
          WHERE a.company_id=r.company_id AND a.run_id=r.id),'{}') AS outcomes,
        coalesce((SELECT jsonb_object_agg(f.record_id,f.helpful) FROM executive_feedback f
          WHERE f.company_id=r.company_id AND f.run_id=r.id),'{}') AS feedback
        FROM executive_runs r WHERE company_id=$1 AND owner_id=$2 ORDER BY r.created_at DESC LIMIT 20`,[ctx.companyId,ctx.userId])).rows;
    return {policy:{mode:policy?.mode??'paused',revision:p?.revision??0,goal:policy?.goal??'balanced',
      staff:policy?.staff??[],dailyLimit:policy?.daily_limit??5,loadLimit:policy?.load_limit??10,
      nextRun:policy?.next_run,lastCheck:policy?.last_check,error:policy?.last_error},
      brain:!configured()?'disabled':sharedBrain.writerReady?'ready':'unavailable',
      roster:await roster(db,ctx.companyId),metrics:await outlook(db,ctx.companyId,access),runs,
      memories:await memories(db,ctx)};
  }));
}

export async function savePolicy(req,res){
  v.body(req.body,['mode','revision','staff','dailyLimit','loadLimit','goal','confirm']);
  const {mode,revision,staff,dailyLimit,loadLimit,goal,confirm}=req.body;
  v.choice(mode,['review','automatic'],'mode');
  v.choice(goal,['balanced','leads','delivery','collections'],'goal');
  if(confirm!==true||!Array.isArray(staff)||staff.length>30||new Set(staff).size!==staff.length||
     !Number.isInteger(loadLimit)||loadLimit<1||loadLimit>40||!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>20)
    throw badInput('Confirm the scope, employee list and daily limits.');
  for(const id of staff)v.uuid(id);
  if(!configured())throw new HttpError(503,'PLANNER_DISABLED','The local planner is disabled.');
  res.json(await scope(req)(async(db,ctx)=>{
    await authority(db,ctx);
    const p=await currentPolicy(db,ctx.companyId);
    if(revision!==(p?.revision??0))throw new HttpError(409,'STALE_POLICY','Refresh the current policy.');
    const eligible=await roster(db,ctx.companyId);
    if(staff.some(id=>!eligible.some(m=>m.id===id))||(mode==='automatic'&&!staff.length))
      throw badInput('Choose eligible employees for automatic assignments.');
    const next=revision+1;
    await db.query(`INSERT INTO executive_policies(company_id,owner_id,membership_id,revision,mode,goal,staff,daily_limit,load_limit)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(company_id) DO UPDATE SET owner_id=$2,membership_id=$3,
      revision=$4,mode=$5,goal=$6,staff=$7,daily_limit=$8,load_limit=$9,approved_at=now(),next_run=now()+interval '30 minutes',
      last_error=NULL,lease=NULL,lease_until=NULL`,[ctx.companyId,ctx.userId,ctx.membershipId,next,mode,goal,staff,dailyLimit,loadLimit]);
    await invalidate(db,ctx);
    await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'ummukulsu.policy_approved',
      metadata:{revision:next,mode,goal,staff,dailyLimit,loadLimit}});
    return {revision:next};
  }));
}

const invalidate=(db,ctx)=>db.query("UPDATE executive_runs SET state='superseded',finished_at=now() WHERE company_id=$1 AND state IN ('pending','planning')",[ctx.companyId]);

export async function pause(req,res){
  v.body(req.body,[]);
  res.json(await scope(req)(async(db,ctx)=>{
    await db.query(`UPDATE executive_policies SET mode='paused',revision=revision+1,lease=NULL,lease_until=NULL WHERE company_id=$1`,[ctx.companyId]);
    await invalidate(db,ctx);
    await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'ummukulsu.paused'});
    return {paused:true};
  }));
}

export async function plan(req,res){
  v.body(req.body,['requestId']);
  await limit(req,'autopilot',req.session.user_id,10,60);
  res.json(await review(scope(req),v.uuid(req.body.requestId)));
}

export async function decide(req,res){
  v.body(req.body,['decision']);
  const decision=v.choice(req.body.decision,['approve','reject'],'decision');
  res.json(await scope(req)((db,ctx)=>decidePlan(db,ctx,v.uuid(req.params.id),decision==='reject')));
}

export async function feedback(req,res){
  v.body(req.body,['recordId','helpful']);
  const id=v.uuid(req.params.id),record=v.uuid(req.body.recordId);
  if(typeof req.body.helpful!=='boolean')throw badInput();
  res.json(await scope(req)(async(db,ctx)=>{
    await authority(db,ctx);
    const run=(await db.query("SELECT plan FROM executive_runs WHERE company_id=$1 AND owner_id=$2 AND id=$3 AND state IN ('completed','declined')",
      [ctx.companyId,ctx.userId,id])).rows[0];
    const item=run?.plan.find(i=>i.id===record&&['allocate','followup'].includes(i.kind));
    if(!item)throw badInput('Select a reviewed assignment.');
    await db.query(`INSERT INTO executive_feedback(company_id,run_id,record_id,owner_id,employee_id,kind,helpful)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(company_id,run_id,record_id,employee_id)
      DO UPDATE SET helpful=$7,recorded_at=now()`,[ctx.companyId,id,record,ctx.userId,item.assignee,item.kind,req.body.helpful]);
    await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'ummukulsu.preference_corrected',target:id,
      metadata:{record,helpful:req.body.helpful}});
    return {saved:true};
  }));
}

export async function saveMemory(req,res){
  v.body(req.body,['question','answer']);
  const question=v.text(req.body.question,'question',180,5),answer=v.text(req.body.answer,'guidance',550,3);
  res.json(await scope(req)(async(db,ctx)=>{
    await authority(db,ctx);
    return remember(db,ctx,question,answer);
  }));
}

export async function forget(req,res){
  v.body(req.body,[]);
  res.json(await scope(req)(async(db,ctx)=>{
    const id=v.uuid(req.params.id);
    const deleted=await db.query("DELETE FROM executive_memory WHERE company_id=$1 AND owner_id=$2 AND id=$3",[ctx.companyId,ctx.userId,id]);
    if(!deleted.rowCount)throw new HttpError(404,'NOT_FOUND','Answer unavailable.');
    await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'ummukulsu.memory_removed',target:id});
    return {removed:true};
  }));
}
