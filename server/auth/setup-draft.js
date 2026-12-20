import {listingAreasMaxLength} from '../../shared/listing-areas.js';
import {Router} from 'express';
import {transaction,audit} from '../db/pool.js';
import {csrf,requireUser,lockedUser} from './sessions.js';
import {seal,unseal} from './sealed.js';
import {config} from '../config.js';
import {limit} from './security.js';
import {setupCatalogue} from '../setup/sia-plan.js';
import {setupAddressAt} from '../setup/address-lookup.js';
import {searchServiceAreas} from '../setup/service-area-worker.js';
import * as v from '../validation.js';
import {badInput,HttpError} from '../errors.js';
export const setupDraft=Router();setupDraft.use(requireUser);setupDraft.use((req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
const names=['operationKey','name','email','website','emergencyContact','whatsapp','countryCode','state','district','districtOther','city','pin','businessPreset','otherProducts','listingDescription','logoUrl','serviceAreas'];
export async function completePrivateDraft(db,userId,operationKey,companyId,plan){
 if(!operationKey)return;
 const row=await latestDraft(db,userId);
 if(!row?.metadata.sealed)return;
 const draft=unseal(row.metadata.sealed);
 if(draft.fields.operationKey!==operationKey)return;
 // The company workspace plan contains counts only. Keep optional name
 // suggestions encrypted and scoped to the original owner and this creation.
 const people=(plan?.team||[]).flatMap(({role,count})=>{
  const names=draft.team.find(item=>item.role===role)?.names||[];
  return names.slice(0,count).map(name=>({name,role}));
 });
 const metadata={sealed:null,completedOperationKey:operationKey};
 if(people.length)metadata.teamSuggestions=seal({companyId,userId,people});
 await audit(db,{actor:userId,action:'onboarding.private_draft',target:companyId,metadata});
}

export async function privateTeamSuggestions(db,ctx){
 if(ctx.role!=='owner'||!config.dataEncryptionKey)return [];
 const row=(await db.query(`SELECT metadata->>'teamSuggestions' AS suggestions FROM audit_events
  WHERE actor_user_id=$1 AND target_id=$2 AND action='onboarding.private_draft' AND metadata ? 'teamSuggestions'
  ORDER BY id DESC LIMIT 1`,[ctx.userId,ctx.companyId])).rows[0];
 if(!row)return [];
 // A retired encryption key must not block manual employee entry.
 let saved;
 try {saved=unseal(row.suggestions);} catch {return [];}
 return saved.userId===ctx.userId && saved.companyId===ctx.companyId ? saved.people : [];
}

function validate(d){v.body(d,['fields','step','products','team','listingServices','marketplaceRequested','flowVersion'],['fields','step','products','team']);const stepLimit=d.flowVersion===3?5:d.flowVersion===2?4:3;if((d.flowVersion!==undefined&&![2,3].includes(d.flowVersion))||!Number.isInteger(d.step)||d.step<0||d.step>stepLimit||!Array.isArray(d.products)||d.products.length>30||!Array.isArray(d.team)||d.team.length>30)throw badInput();v.body(d.fields,d.flowVersion===3?[...names,'legalName','contactPerson','address','language']:names,[]);
 for(const [key,value] of Object.entries(d.fields)){
  if(d.flowVersion===3&&['listingDescription','otherProducts'].includes(key))v.description(value);
  else v.text(value,key,d.flowVersion===3&&key==='serviceAreas'?listingAreasMaxLength:500,0);
 }
 if(d.fields.operationKey)v.uuid(d.fields.operationKey);if(d.products.some(p=>!setupCatalogue.products.some(([id])=>id===p))||!Array.isArray(d.listingServices||[])||(d.listingServices||[]).some(p=>!setupCatalogue.services.some(([id])=>id===p))||(d.marketplaceRequested!==undefined&&typeof d.marketplaceRequested!=='boolean'))throw badInput();
 const roles=setupCatalogue.departments.flatMap(d=>d.roles.map(([id])=>id));
 for(const row of d.team){
  v.body(row,d.flowVersion===3?['role','count','names']:['role','count'],['role','count']);
  if(!roles.includes(row.role)||!Number.isInteger(row.count)||row.count<0||row.count>500)throw badInput();
  if(row.names!==undefined){
   if(!Array.isArray(row.names)||row.names.length>Math.min(row.count,100))throw badInput('Check the number of people for this role.');
   row.names=row.names.map(name=>v.text(name,'team member name'));
   if(new Set(row.names.map(name=>name.toLowerCase())).size!==row.names.length)throw badInput('Review duplicate names for this role.');
  }
 }
 return d;
}
async function latestDraft(db,userId){
 return (await db.query("SELECT id,metadata FROM audit_events WHERE actor_user_id=$1 AND action='onboarding.private_draft' ORDER BY id DESC LIMIT 1",[userId])).rows[0];
}
export async function privateRegistrationProgress(db,userId){
 const row=await latestDraft(db,userId);
 if(!row?.metadata.sealed)return null;
 const {fields,flowVersion,step,team}=unseal(row.metadata.sealed);
 return {fields:{name:fields.name},flowVersion,step,team:team.map(({role,count})=>({role,count}))};
}
async function businessUser(db,req){
 const user=await lockedUser(db,req);
 if(user.account_type!=='business')throw new HttpError(403,'BUSINESS_ACCOUNT_REQUIRED','Use a separate business account for company setup.');
 return user;
}
async function context(db,req){const user=await businessUser(db,req);if(!config.dataEncryptionKey)throw new HttpError(503,'DRAFT_UNAVAILABLE','Private setup drafts are not configured.');const row=await latestDraft(db,user.id);return {user,row,revision:row?.id||null};}
setupDraft.post('/service-areas',async(req,res)=>{
 await transaction(db=>businessUser(db,req));
 res.set('Cache-Control','private, no-store').json(await searchServiceAreas(req.body));
});
setupDraft.post('/location',async(req,res)=>{
 v.body(req.body,['latitude','longitude']);
 const user=await transaction(db=>businessUser(db,req));
 await limit(req,'setup-address',user.id,12,60);
 const location=await setupAddressAt(req.body);
 res.set('Cache-Control','private, no-store').json({location});
});
setupDraft.get('/',async(req,res)=>res.json(await transaction(async db=>{const {row,revision}=await context(db,req);return {catalogue:{...setupCatalogue,logoHosts:config.logoHosts},revision,draft:row?.metadata.sealed?unseal(row.metadata.sealed):null,notice:'Private setup drafts are encrypted. Saved draft history follows audit retention; no automatic deletion schedule is configured.'};})));
setupDraft.put('/',async(req,res)=>{
 v.body(req.body,['revision','draft']);if(req.body.revision!==null&&!/^\d{1,20}$/.test(req.body.revision))throw badInput();const draft=validate(req.body.draft);await limit(req,'private-setup-draft',req.session.user_id,30,3600);
 res.json(await transaction(async db=>{const {user,revision}=await context(db,req);if(req.body.revision!==revision)throw new HttpError(409,'DRAFT_CHANGED','Your saved setup changed in another tab. Reload before replacing it.');await audit(db,{actor:user.id,action:'onboarding.private_draft',metadata:{sealed:seal(draft)}});const row=(await db.query("SELECT id FROM audit_events WHERE actor_user_id=$1 AND action='onboarding.private_draft' ORDER BY id DESC LIMIT 1",[user.id])).rows[0];return {revision:row.id,message:'Private draft saved. No company or subscription was created.'};}));
});
