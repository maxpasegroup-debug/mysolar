import {registerAcceptance} from '../legal/service.js';
import {randomUUID} from 'node:crypto';
import {audit} from '../db/pool.js';
import {seal} from './sealed.js';
import {digest} from './security.js';
import {HttpError} from '../errors.js';
import * as v from '../validation.js';

export async function validateInvitation(db,token,email){
 if(token===undefined)return false;
 const raw=v.text(token,'invitation',43,43);
 if(!/^[A-Za-z0-9_-]{43}$/.test(raw))throw new HttpError(400,'INVALID_INVITATION','This invitation is unavailable or belongs to another address.');
 const result=await db.query(`SELECT i.account_type FROM (SELECT 'business'::text AS account_type,company_id,email,invited_by,expires_at,status FROM company_invitations WHERE token_hash=$1 UNION ALL SELECT 'customer'::text AS account_type,company_id,email,invited_by,expires_at,status FROM customer_access_invitations WHERE token_hash=$1) i JOIN companies c ON c.id=i.company_id JOIN company_memberships m ON m.company_id=c.id AND m.user_id=i.invited_by JOIN users u ON u.id=m.user_id WHERE i.email=$2 AND i.status='pending' AND i.expires_at>now() AND c.status='active' AND c.lifecycle='active' AND m.status='active' AND u.status='active' AND EXISTS(SELECT 1 FROM role_permissions p WHERE p.role_id=m.role_id AND p.permission_id='invitations.manage')`,[digest(raw),email]);
 if(!result.rowCount)throw new HttpError(400,'INVALID_INVITATION','This invitation is unavailable or belongs to another address.');return result.rows[0].account_type;
}
export function signupDetails(input,type,invited){
 const companyName=type==='business'&&!invited&&input.companyName!==undefined?v.text(input.companyName,'company name',150):undefined;
 const referralCode=input.referralCode?v.text(input.referralCode,'referral code',20).toUpperCase():undefined;
 if(referralCode&&type!=='customer')throw new HttpError(400,'REFERRAL_CUSTOMER_ONLY','Referral codes are for customer accounts only.');
 return {companyName,referralCode};
}

export async function createIdentity(db,{name,email,passwordHash,emailVerified=false,accountType='customer',legalConsent,companyName,referralCode}){
 const id=randomUUID();
 await db.query('INSERT INTO users(id,email,display_name,password_hash,email_verified_at,account_type) VALUES($1,$2,$3,$4,CASE WHEN $5 THEN now() END,$6)',[id,email,name,passwordHash,emailVerified,accountType]);
 await db.query('INSERT INTO customer_profiles(user_id) VALUES($1)',[id]);
 await registerAcceptance(db,id,accountType,legalConsent);
 if(companyName&&accountType==='business'){
  const draft={fields:{name:companyName,email,operationKey:randomUUID()},flowVersion:3,step:0,products:[],team:[],listingServices:[],marketplaceRequested:false};
  await audit(db,{actor:id,action:'onboarding.private_draft',metadata:{sealed:seal(draft)}});
 }
 if(referralCode){
  const referral=(await db.query(`SELECT c.user_id,p.reward_amount_paise,p.rules_version FROM customer_referral_codes c
   JOIN users u ON u.id=c.user_id AND u.status='active' AND u.account_type='customer'
   CROSS JOIN referral_program_control p WHERE c.code=$1 AND p.id=true AND p.enabled`,[referralCode])).rows[0];
  if(!referral)throw new HttpError(400,'REFERRAL_CODE_UNAVAILABLE','This referral code is unavailable. Check it or continue without a code.');
  await db.query('INSERT INTO customer_referrals(id,referrer_user_id,referred_user_id,code,rules_version,reward_amount_paise) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),referral.user_id,id,referralCode,referral.rules_version,referral.reward_amount_paise]);
 }
 await audit(db,{actor:id,action:'account.registered',target:id});return id;
}
