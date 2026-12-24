import {HttpError} from '../errors.js';
export function accessFromRow(row,now=Date.now()){
 if(!row?.managed)return {managed:false,unlocked:true,hadAccess:true,status:'existing_policy'};
 const unlocked=['trial','active'].includes(row.status)&&Date.parse(row.start_at)<=now&&Date.parse(row.end_at)>now;
 const trial=row.status==='trial',start=Date.parse(row.start_at),end=Date.parse(row.end_at);
 return {managed:true,unlocked,...(unlocked && row.plan_name && {planName:row.plan_name}),hadAccess:Boolean(row.had_access),status:unlocked?row.status:row.status?'expired_or_restricted':'trial_required',trialStart:trial?row.start_at:null,trialEnd:trial?row.end_at:null,trialDay:trial&&now>=start?Math.min(7,Math.floor((now-start)/86400000)+1):null,renewalReminder:trial&&unlocked&&now>=start+4*86400000,serverNow:new Date(now).toISOString()};
}
export async function osAccess(db,company){return accessFromRow((await db.query(`SELECT EXISTS(SELECT 1 FROM company_os_enrolment WHERE company_id=$1) AS managed,s.status,s.start_at,s.end_at,s.terms->>'name' AS plan_name,EXISTS(SELECT 1 FROM company_subscriptions WHERE company_id=$1) AS had_access FROM (SELECT 1) x LEFT JOIN company_commercial_state cs ON cs.company_id=$1 LEFT JOIN company_subscriptions s ON s.id=cs.current_subscription_id AND s.company_id=$1`,[company])).rows[0]);}
export function freeOsPath(path){return path===''||/^(?:os(?:\/|$)|subscription(?:\/|$)|setup(?:\/|$)|onboarding(?:\/|$)|branding(?:\/|$)|service-areas(?:\/|$)|marketplace-request(?:\/|$)|members(?:\/|$)|team(?:\/|$)|invitations(?:\/|$))/.test(path);}
export async function osGate(db,ctx,req){
 const a=await osAccess(db,ctx.companyId);if(!a.managed)return false;
 const path=req.originalUrl.split('?')[0].replace(/\/{2,}/g,'/').replace(/^\/api\/companies\/current\/?/,'');
 if(freeOsPath(path))return true;
 // Only the manual reply action is part of pre-activation setup. The SIA
 // controller rechecks the owner's setup permission and verified account.
 if(path==='sia/translate' && req.method==='POST' && !req.body?.voiceMode && ctx.role==='owner'
   && ['draft','onboarding','pending_review'].includes(ctx.lifecycle))return true;
 // Basic inbox replies still run the active-company, recipient, author
 // and enquiry-state checks in the purchase workflow. CRM writes remain gated.
 if(!a.unlocked && ctx.role==='owner' && ctx.lifecycle==='active' && req.method==='POST' &&
    /^enquiries\/[a-f0-9-]{36}\/(?:view|messages)$/i.test(path))return true;
 if(a.unlocked)return false;
 if(ctx.role==='owner'&&((req.method==='POST'&&path==='automation/autopilot/pause')||
   (req.method==='DELETE'&&/^(?:automation\/autopilot\/memory|sia\/documents)\/[\da-f-]+$/i.test(path))))return false;
 if(path.includes('/revoke')||/^members\//.test(path)&&['suspended','removed'].includes(req.body?.status)||/^offers\//.test(path)&&['unpublish','deactivate'].includes(req.body?.action)||/^domains\//.test(path)&&['suspend','remove'].includes(req.body?.action))return false;
 if(['GET','HEAD'].includes(req.method)&&(a.hadAccess||/^enquiries(?:\/|$)/.test(path)||['operations/notifications','audit','members','team'].includes(path)))return false;
 throw new HttpError(403,'OS_SUBSCRIPTION_REQUIRED','Choose a subscription to start new Solar OS work. Your company setup and selected team invitations remain available; existing authorised records stay readable.');
}
