import * as c from './core.js';
import * as controller from '../controllers/operations/funding.js';

export const funding=c.router();
export const fundingNotice='Internal loan/subsidy tracking. Decisions and disbursements are staff-entered supporting records, not verified lender/government responses. Application progress does not establish eligibility, official approval or money received. No invoice settlement or payment is created.';
export async function fundingDetails(db,ctx,row,page=1){const b=new c.Bindings();return {notice:fundingNotice,disbursements:await c.paged(db,'d.*','FROM funding_disbursements d',`d.company_id=${b.add(ctx.companyId)} AND d.application_id=${b.add(row.id)}`,b,page,'d.created_at DESC,d.id'),canUpdate:c.has(ctx,'funding.manage')||c.has(ctx,'funding.assigned.update')&&row.assignee_id===ctx.userId};}
export async function linkedFunding(db,ctx,{contactId=null,projectId=null,page=1}={}){
 try{c.readPermission(ctx,'funding');}catch(error){if(error.status===403)return null;throw error;}
 const b=new c.Bindings(),where=c.scope(ctx,'funding',b);if(contactId)where.push(`r.contact_id=${b.add(contactId)}`);if(projectId)where.push(`r.project_id=${b.add(projectId)}`);
 return {...await c.paged(db,'r.id,r.kind,r.reference,r.institution,r.status,r.decision,r.requested_paise,r.approved_paise,r.disbursed_paise,r.follow_up,r.next_action,r.assignee_id','FROM funding_applications r',where.join(' AND '),b,page,'r.created_at DESC,r.id'),notice:fundingNotice};
}
export async function customerFunding(db,user,project){return {notice:fundingNotice,items:(await db.query('SELECT f.kind,f.institution,f.programme,f.status,f.decision,f.requested_paise,f.approved_paise,f.disbursed_paise,f.submitted_on,f.decision_on FROM funding_applications f JOIN company_contacts c ON c.id=f.contact_id AND c.company_id=f.company_id WHERE c.user_id=$1 AND f.project_id=$2 AND f.customer_visible ORDER BY f.created_at DESC,f.id LIMIT 100',[user.id,project])).rows};}
funding.post('/funding',controller.postFunding);
funding.post('/funding/:id/update',controller.postFundingByIdUpdate);
funding.post('/funding/:id/progress',controller.postFundingByIdProgress);
funding.post('/funding/:id/decision',controller.postFundingByIdDecision);
funding.post('/funding/:id/disbursements',controller.postFundingByIdDisbursements);
funding.post('/funding/:id/disbursements/:entry/reverse',controller.postFundingByIdDisbursementsByEntryReverse);
