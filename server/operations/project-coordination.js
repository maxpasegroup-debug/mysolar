import * as c from './core.js';
import { projectTaskLink } from './work-handoffs.js';
import * as controller from '../controllers/operations/project-coordination.js';
import { requireOpenTaskProject, taskProject } from '../models/operations/project-coordination.js';
export { requireOpenTaskProject, taskProject } from '../models/operations/project-coordination.js';

export const coordination=c.router();
export const milestoneCodes=['survey','design','materials','schedule','installation','inspection','commissioning','handover'];
export async function taskCompletionGuard(db,ctx,task,status,evidence){
 if(status==='cancelled'){c.permit(ctx,'tasks.manage');return;}
 await requireOpenTaskProject(db,ctx,task);
 if(['in_progress','completed'].includes(status)){
  if(task.start_date&&(await db.query("SELECT 1 WHERE $1::date>(now() AT TIME ZONE 'Asia/Kolkata')::date",[task.start_date])).rowCount)throw c.fail('This task has a future start date. Ask the manager to update its schedule first.');
  if((await db.query("SELECT 1 FROM task_dependencies d JOIN business_tasks p ON p.id=d.depends_on_id AND p.company_id=d.company_id WHERE d.company_id=$1 AND d.task_id=$2 AND p.status<>'completed' LIMIT 1",[ctx.companyId,task.id])).rowCount)throw c.fail('Complete the prerequisite tasks before starting or completing this task.');
 }
 if(status==='completed'){
  if((await db.query('SELECT 1 FROM task_checklist WHERE company_id=$1 AND task_id=$2 AND active AND required AND NOT done LIMIT 1',[ctx.companyId,task.id])).rowCount)throw c.fail('Complete all required checklist items first.');
  if(task.evidence_required&&!evidence)throw c.fail('Record completion evidence before completing this task.');
 }
}
export async function projectCoordination(db,ctx,p,page=1){
 const stages=(await db.query(`SELECT m.*,u.display_name AS assignee_name,(m.due_date<(now() AT TIME ZONE 'Asia/Kolkata')::date AND m.status NOT IN ('done','not_applicable')) AS overdue FROM project_milestones m LEFT JOIN users u ON u.id=m.assignee_id WHERE m.company_id=$1 AND m.project_id=$2 ORDER BY m.position,m.code`,[ctx.companyId,p.id])).rows;
 let tasks=null;try{c.readPermission(ctx,'tasks');const b=new c.Bindings(),where=c.scope(ctx,'tasks',b);where.push(projectTaskLink('r',b.add(p.id)));tasks=await c.paged(db,'r.id,r.title,r.status,r.assignee_id,r.due_date,r.milestone_code,u.display_name AS assignee_name','FROM business_tasks r LEFT JOIN users u ON u.id=r.assignee_id',where.join(' AND '),b,page,'r.due_date ASC NULLS LAST,r.id');}catch(error){if(error.status!==403)throw error;}
 return {stages,tasks,currentStage:stages.find(s=>!['done','not_applicable'].includes(s.status))?.code||null,notice:'Staff-recorded coordination, not a regulatory approval. Tasks follow your existing role and assignment scope. Private stages and blockers are not automatically shared with customers.'};
}
export async function taskCoordination(db,ctx,task){
 const raw=(await db.query('SELECT d.depends_on_id,p.status FROM task_dependencies d JOIN business_tasks p ON p.id=d.depends_on_id AND p.company_id=d.company_id WHERE d.company_id=$1 AND d.task_id=$2 ORDER BY d.depends_on_id',[ctx.companyId,task.id])).rows,dependencies=[];
 for(const d of raw){try{const visible=await c.record(db,ctx,'tasks',d.depends_on_id);dependencies.push({id:visible.id,title:visible.title,status:visible.status,readable:true});}catch(error){if(![403,404].includes(error.status))throw error;dependencies.push({id:d.depends_on_id,title:'Restricted prerequisite',status:d.status==='completed'?'ready':'pending',readable:false});}}
 let project=null;const linked=await taskProject(db,ctx,task);if(linked)try{const visible=await c.record(db,ctx,'projects',linked.id);project={id:visible.id,name:visible.name,status:visible.status};}catch(error){if(![403,404].includes(error.status))throw error;}
 return {dependencies,checklist:(await db.query('SELECT * FROM task_checklist WHERE company_id=$1 AND task_id=$2 AND active ORDER BY id',[ctx.companyId,task.id])).rows,project,notice:'Evidence references are staff-entered. Upload supporting files on the linked project through its protected file controls.'};
}
coordination.post('/projects/:id/stages',controller.postProjectsByIdStages);
coordination.post('/tasks/:id/coordination',controller.postTasksByIdCoordination);
coordination.post('/tasks/:id/dependencies',controller.postTasksByIdDependencies);
coordination.post('/tasks/:id/checklist',controller.postTasksByIdChecklist);
coordination.post('/tasks/:id/checklist/:itemId',controller.postTasksByIdChecklistByItemId);
coordination.post('/projects/:id/transfer/preview',controller.postProjectsByIdTransferPreview);
coordination.post('/projects/:id/transfer',controller.postProjectsByIdTransfer);
