import * as c from './core.js';
import * as controller from '../controllers/operations/retention.js';
import { reopenService, openTasks, shared, required } from '../models/operations/retention.js';
export { reopenService } from '../models/operations/retention.js';

export const retention=c.router();
export async function prepareResolution(db,ctx,s,d,status){
 if(s.status==='closed')throw c.fail('Reopen this closed request explicitly before changing its progress.');
 if(status==='closed')throw c.fail('Closure requires customer confirmation or a documented administrative exception.');
 if(s.status==='resolved')throw c.fail('Use the explicit reopen action to preserve the resolution history.');
 if(status==='resolved'&&s.status!=='resolved'){
  await openTasks(db,s);const summary=required(d.customerUpdate,'customer-visible resolution'),evidence=required(d.resolutionReference,'resolution evidence reference',200);
  await db.query('INSERT INTO service_resolutions(company_id,service_id,cycle,summary,evidence_reference,actor_id) VALUES($1,$2,$3,$4,$5,$6)',[ctx.companyId,s.id,s.resolution_cycle+1,summary,evidence,ctx.userId]);
  await db.query("UPDATE service_requests SET resolution_cycle=resolution_cycle+1,closure_basis='none' WHERE id=$1 AND company_id=$2",[s.id,ctx.companyId]);
  await c.event(db,ctx,'service',s.id,'resolution_proposed',summary,true,{cycle:s.resolution_cycle+1});
 }
}
export async function retentionDetails(db,s,{customer=false,page=1}={}){
 const params=[s.company_id,s.id],resolutions=(await db.query(`SELECT r.id,r.cycle,r.summary,r.created_at,${customer?'':'r.evidence_reference,'}f.accepted,f.rating,f.comment,f.created_at AS responded_at FROM service_resolutions r LEFT JOIN service_feedback f ON f.resolution_id=r.id AND f.company_id=r.company_id WHERE r.company_id=$1 AND r.service_id=$2 ORDER BY r.cycle DESC LIMIT 20`,params)).rows;
 const records=await c.paged(db,'id,kind,recorded_on,details,customer_visible,created_at','FROM service_retention_records',`company_id=$1 AND service_id=$2${customer?' AND customer_visible':''}`,{values:params,add(){throw new Error('Unexpected binding');}},page,'created_at DESC,id');
 const visits=(await db.query('SELECT c.reference,v.visit_date FROM contract_visits v JOIN service_contracts c ON c.id=v.contract_id AND c.company_id=v.company_id WHERE v.company_id=$1 AND v.service_id=$2 ORDER BY v.visit_date DESC LIMIT 20',params)).rows;const equipment=customer?undefined:(await db.query('SELECT id,brand,model,serial FROM equipment_assets WHERE company_id=$1 AND order_id=$2 ORDER BY created_at DESC,id LIMIT 100',[s.company_id,s.order_id])).rows;return {visits,equipment,closureBasis:s.closure_basis,cycle:s.resolution_cycle,escalation:{level:s.escalation_level,reason:customer?undefined:s.escalation_reason,due:s.escalation_due},resolutions,records,notice:'Staff-recorded work, supplied warranty decisions and logged communications are not independent verification or proof of external delivery. Only the linked customer can confirm a resolution.'};
}
export async function customerResolution(db,user,s,d){
 const ctx={companyId:s.company_id,userId:user.id};return c.once(db,ctx,d.operationKey,'service.customer-response',{...d,userId:user.id,serviceId:s.id},async()=>{
  c.expect(s,d.revision);if(s.status!=='resolved')throw c.fail('This resolution is no longer awaiting confirmation. Refresh the request.');
  const r=(await db.query('SELECT id FROM service_resolutions WHERE company_id=$1 AND service_id=$2 AND cycle=$3',[s.company_id,s.id,s.resolution_cycle])).rows[0];
  if(!r||r.id!==c.v.uuid(d.resolutionId))throw c.fail('Review the current resolution before responding.');
  if(typeof d.accepted!=='boolean')throw c.badInput('Choose whether the problem is resolved.');
  const rating=d.rating===''||d.rating===null?null:Number(d.rating);if(rating!==null&&(!Number.isInteger(rating)||rating<1||rating>5))throw c.badInput('Choose a rating from 1 to 5.');
  const comment=c.paragraph(d.comment);if(!d.accepted&&!comment)throw c.badInput('Tell the team what still needs attention.');
  await db.query('INSERT INTO service_feedback(company_id,service_id,resolution_id,actor_id,accepted,rating,comment) VALUES($1,$2,$3,$4,$5,$6,$7)',[s.company_id,s.id,r.id,user.id,d.accepted,rating,comment]);
  if(d.accepted){await openTasks(db,s);await db.query("UPDATE service_requests SET status='closed',closure_basis='customer_confirmed',revision=revision+1 WHERE id=$1 AND company_id=$2",[s.id,s.company_id]);await shared(db,ctx,s,'customer_confirmed_resolution',comment||'The customer confirmed that the issue is resolved.');await c.notify(db,ctx,'service',s.id,'Customer confirmed the resolution.');return {message:'Thank you. Your confirmation and feedback are recorded; this request is now closed.'};}
  return reopenService(db,ctx,s,comment);
 });
}
retention.post('/service/:id/retention',controller.postServiceByIdRetention);
