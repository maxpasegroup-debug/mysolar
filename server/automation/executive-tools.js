import {randomUUID} from 'node:crypto';
import {audit} from '../db/pool.js';
import * as c from '../operations/core.js';
import {labels,sources,today} from './intelligence.js';

async function event(db,ctx,run,kind,id,action,approval) {
  const metadata={service:'ummukulsu',runId:run.id,policyRevision:run.policy_revision,
    authorizedBy:run.owner_id,approval};
  await db.query(`INSERT INTO operations_events(company_id,record_type,record_id,action,notes,metadata,executive_run_id)
    VALUES($1,$2,$3,$4,'Ummukulsu Autopilot',$5,$6)`,[ctx.companyId,kind,id,action,metadata,run.id]);
  await audit(db,{company:ctx.companyId,action:'ummukulsu.'+action,target:id,metadata});
}

// Only this module can turn a validated selection into work. No SQL, free-form
// model text, caller-supplied task content or customer communication is accepted.
export async function execute(db,ctx,run,selection,approval) {
  const company=ctx.companyId;
  c.permit(ctx,'tasks.manage');
  const receipts=[];
  for(const item of selection){
    const kind=sources[item.kind], lead=kind==='leads';
    if(!kind||(!lead&&(approval!=='owner'||item.assignee!==ctx.userId)))throw c.fail('Owner review is required.');
    const row=await c.record(db,ctx,kind,item.id,{lock:true,write:lead});
    c.expect(row,item.revision);
    const assigned=await c.employee(db,ctx,item.assignee,['tasks.own']);
    let revision=row.revision;
    if(lead){
      await c.employee(db,ctx,assigned,['crm.manage']);
      if((item.kind==='allocate'?row.assignee_id!==null:row.assignee_id!==assigned)||
         ['won','lost'].includes(row.stage))throw c.fail('The assignment changed.');
      const saved=await db.query(`UPDATE crm_leads SET assignee_id=$1,follow_up=$2,
          revision=revision+1 WHERE company_id=$3 AND id=$4 AND revision=$5
          RETURNING revision,assignee_id,follow_up::text AS due`,[assigned,item.due,company,row.id,revision]);
      if(saved.rows[0]?.assignee_id!==assigned||saved.rows[0].due!==item.due)throw c.fail('Assignment could not be verified.');
      revision=saved.rows[0].revision;
      await event(db,ctx,run,kind,item.id,item.kind==='allocate'?'autopilot_assigned':'autopilot_followup',approval);
    }
    const task=randomUUID();
    const title=(lead?'Review lead and next step':labels[item.kind])+' · '+(lead?row.id.slice(0,8):row.reference.slice(0,90));
    const description=lead?'Check the requirement, contact permission and next step in Leads.':
      'Review the source record in MY SOLAR. Escalate unresolved issues to the responsible manager.';
    const created=(await db.query(`INSERT INTO business_tasks(id,company_id,title,description,contact_id,assignee_id,priority,due_date)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,assignee_id,due_date::text AS due,status`,
      [task,company,title,description,lead?row.contact_id:null,assigned,item.priority,item.due])).rows[0];
    if(created?.id!==task||created.assignee_id!==assigned||created.due!==item.due||created.status!=='open')
      throw c.fail('Task could not be verified.');
    await db.query(`INSERT INTO executive_actions(company_id,run_id,kind,record_id,revision,assignee_id,task_id)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[company,run.id,item.kind,item.id,revision,assigned,task]);
    await event(db,ctx,run,'tasks',task,'autopilot_task',approval);
    await c.notify(db,ctx,'tasks',task,'Ummukulsu assigned an internal review task.',{assignee:assigned});
    receipts.push({...item,taskId:task});
  }
  return receipts;
}

export async function monitor(db,ctx) {
  const company=ctx.companyId;
  await db.query(`UPDATE executive_actions a SET resolved_at=now() FROM business_tasks t
    WHERE a.company_id=$1 AND a.company_id=t.company_id AND t.id=a.task_id AND a.resolved_at IS NULL
      AND t.status IN ('completed','cancelled')`,[company]);
  const late=await db.query(`UPDATE executive_actions a SET escalated_at=now() FROM business_tasks t
    WHERE a.company_id=$1 AND t.company_id=a.company_id AND t.id=a.task_id AND a.resolved_at IS NULL
      AND a.escalated_at IS NULL AND (t.status='blocked' OR t.due_date<${today}) RETURNING a.task_id,a.run_id`,[company]);
  for(const item of late.rows){
    await c.notify(db,ctx,'tasks',item.task_id,'Ummukulsu flagged a blocked or overdue task for review.',{assignee:ctx.userId});
    await audit(db,{company,action:'ummukulsu.escalated',target:item.task_id,metadata:{runId:item.run_id,service:'ummukulsu'}});
  }
}
