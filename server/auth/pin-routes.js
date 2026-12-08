import {accountType} from './account-type.js';
import {anonymousRecoverySession,applyPinReset,pinResetResendSeconds,reservePinReset,resetFactorError} from './local-pin-recovery.js';
import {Router} from 'express';
import {randomInt,randomUUID} from 'node:crypto';
import {pool,transaction,audit} from '../db/pool.js';
import {config} from '../config.js';
import * as v from '../validation.js';
import {HttpError} from '../errors.js';
import {csrf,requireUser,lockedUser,issueSession,setSessionCookie,clearSessionCookie,invalidateAll} from './sessions.js';
import {limit,hashPassword,randomToken,safeEqual,digest} from './security.js';
import {seal,unseal} from './sealed.js';
import {verifySecondFactor} from './protection.js';
import {enqueueMail} from '../mail-queue.js';
import {otpEmail} from './otp-email.js';
import {pinAvailable,pinEmailAvailable,mobileNumber,pinValue,pinDigest,hashPin,verifyPin,verifyAccountCredential} from './pin-security.js';
import {createIdentity,validateInvitation} from './registration.js';

export const pinRoutes=Router();pinRoutes.use(csrf);
pinRoutes.post(['/login/verification/send','/login/verification/check','/local/reset/request','/local/reset/confirm'], () => {
  throw new HttpError(410,'PHONE_VERIFICATION_RETIRED','Sign in with your mobile number and PIN. For recovery, request a code at your verified email address.');
});
const generic='If these details are eligible, a six-digit code will be emailed to the registered recovery address. Check your inbox. Delivery is not yet confirmed.';
const invalid=()=>new HttpError(400,'INVALID_OTP','The code is invalid, expired or no longer available. Request a new code.');
const badLogin=()=>new HttpError(401,'INVALID_CREDENTIALS','The mobile number or PIN is incorrect, or sign-in is temporarily locked. Try again after 15 minutes or reset your PIN.');
let dummyPinHash;
function emailReady(){if(!pinEmailAvailable())throw new HttpError(503,'PIN_EMAIL_UNAVAILABLE','Mobile/PIN setup and recovery email are not configured. No code was sent. Use existing email/password access or contact support.');}
function codeValue(value){if(typeof value!=='string'||!/^\d{6}$/.test(value))throw invalid();return value;}
pinRoutes.get('/status',async(req,res)=>{
 v.body(req.query,['challenge']);const id=v.uuid(req.query.challenge);
 const result=await transaction(async db=>{
  const challenge=(await db.query("SELECT id FROM pin_challenges WHERE id=$1 AND session_hash=$2 AND purpose IN ('signup','reset','enrol') AND delivery_channel IS NULL AND used_at IS NULL AND attempts<5 AND expires_at>now()",[id,req.session?.token_hash])).rows[0];
  if(!challenge)throw invalid();
  const state=(await db.query("SELECT status FROM mail_jobs WHERE kind='pin_otp' AND reference_hash=$1 ORDER BY created_at DESC LIMIT 1",[id])).rows[0]?.status;
  const message={accepted:'The mail server accepted your email. This does not confirm inbox delivery; check Inbox and Spam.',retry:'Email delivery is retrying after a failure. Check again shortly, or request a new code if it does not arrive.',dead:'Email delivery failed. No account change was made. Check the address, request a new code, or contact support.',cancelled:'This email request is no longer active. Request a new code.',pending:'Your email is waiting for the mail worker. Inbox delivery is not confirmed.',running:'The mail worker is attempting delivery. Inbox delivery is not confirmed.'}[state]||'Email delivery status is not available yet. Check Inbox and Spam, then request a new code or contact support.';
  return {state:state||'unknown',message};
 });res.json(result);
});
async function queuePinProof(db,req,{purpose,email,mobile,userId=null,revision=null,context=null}){
 await db.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[mobile+':'+email+':'+(userId||'signup'),'pin-'+purpose]);
 await db.query('UPDATE pin_challenges SET used_at=now() WHERE mobile=$1 AND email=$2 AND purpose=$3 AND user_id IS NOT DISTINCT FROM $4::uuid AND used_at IS NULL',[mobile,email,purpose,userId]);
 const accountLabel=context?.accountType||(userId?(await db.query('SELECT account_type FROM users WHERE id=$1',[userId])).rows[0]?.account_type:null)||'account';
 const enrollment=purpose==='enrol';
 const id=randomUUID(),code=enrollment?randomToken():String(randomInt(0,1000000)).padStart(6,'0'),expires=new Date(Date.now()+600000);
 await db.query('INSERT INTO pin_challenges(id,purpose,user_id,email,mobile,session_hash,credential_revision,code_hash,context,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,purpose,userId,email,mobile,req.session.token_hash,revision,pinDigest('otp',id+':'+code),context?seal(context):null,expires]);
 const title=purpose==='reset'?'Reset your MY Solar PIN':purpose==='signup'?'Verify your MY Solar email':'Confirm your MY Solar mobile sign-in',description=`${accountLabel} account · mobile ending ${mobile.slice(-4)}.`;
 const content=enrollment
  ? {text:description+' To finish setting up mobile sign-in, open this private link in the browser where you requested it. It expires in 10 minutes.\n\n'+config.origin+'/#/account-security?challenge='+id+'&pinToken='+code}
  : {text:description+' Your MY Solar email verification code is '+code+'. It expires in 10 minutes. Never share this code. If you did not request it, ignore this email.',html:otpEmail({title,code,description,expiry:'10 minutes'})};
 await enqueueMail(db,{kind:'pin_otp',userId,email,referenceHash:id,subject:title,...content,expiresAt:expires});
 await audit(db,{actor:userId,action:'auth.pin_code_queued',metadata:{purpose}});return id;
}
async function checkedChallenge(db,req,id,purpose,code){
 const row=(await db.query('SELECT * FROM pin_challenges WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!row||row.delivery_channel||row.purpose!==purpose||row.session_hash!==req.session.token_hash||row.used_at||row.attempts>=5||Date.parse(row.expires_at)<=Date.now())return null;
 if(code===undefined&&purpose==='signup'&&row.otp_verified_at)return row;
 if(code===undefined)return null;
 if(!safeEqual(row.code_hash,pinDigest('otp',id+':'+code))){await db.query('UPDATE pin_challenges SET attempts=attempts+1 WHERE id=$1',[id]);await audit(db,{actor:row.user_id,action:'auth.pin_code_rejected'});return null;}
 return row;
}
// Local development accounts keep their email unverified. No mail or challenge is created.
if (config.localPinSignup) {
 pinRoutes.post('/local/register', async (req, res) => {
   if (req.session.user_id) throw new HttpError(409, 'ALREADY_SIGNED_IN', 'Sign out before creating an account.');
   const input = v.body(req.body, ['name','email','mobile','countryCode','pin','accountType','legalConsent'], ['name','email','mobile','countryCode','pin','accountType']);
   const email = v.email(input.email), mobile = mobileNumber(input.mobile, input.countryCode);
   const name = v.text(input.name, 'name'), type = accountType(input.accountType);
   const pin = pinValue(input.pin, {newPin:true});
   await limit(req, 'pin-signup-ip', req.ip, 5, 3600);
   const issued = await transaction(async db => {
     const id = await createIdentity(db, {name,email,accountType:type,passwordHash:await hashPassword(randomToken()+randomToken()),legalConsent:input.legalConsent});
     await db.query('INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES($1,$2,$3)', [id,mobile,await hashPin(pin)]);
     await audit(db, {actor:id,action:'auth.local_pin_signup'});
     return issueSession(db, id, req.session.token_hash);
   });
   setSessionCookie(res, issued);
   res.status(201).json({message:'Local account created.'});
 });

 pinRoutes.post('/local/enrol', requireUser, async (req,res) => {
   const input = v.body(req.body, ['mobile','countryCode','credential','pin','code'], ['mobile','countryCode','credential','pin']);
   const mobile = mobileNumber(input.mobile,input.countryCode);
   const pin = pinValue(input.pin,{newPin:true});
   await limit(req,'local-pin-enrol',req.session.user_id,5,900);
   await transaction(async db => {
     const user = await lockedUser(db,req);
     if (!await verifyAccountCredential(db,user.id,input.credential,{requireEnrolledPin:true})) {
       throw new HttpError(403,'INVALID_CREDENTIALS','Check the current sign-in credential you entered.');
     }
     await verifySecondFactor(db,user.id,input.code);
     await db.query(`INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES($1,$2,$3)
       ON CONFLICT(user_id) DO UPDATE SET mobile=excluded.mobile,pin_hash=excluded.pin_hash,
       revision=mobile_credentials.revision+1,failed_attempts=0,locked_until=NULL,updated_at=now()`,[user.id,mobile,await hashPin(pin)]);
     await invalidateAll(db,user.id,'auth.local_pin_enrol');
   });
   clearSessionCookie(res);
   res.json({message:'Mobile number and PIN saved. Sign in with your new PIN.'});
 });

}
pinRoutes.post('/register/request',async(req,res)=>{
 if(req.session.user_id)throw new HttpError(409,'ALREADY_SIGNED_IN','Use Account security to add mobile/PIN to your existing account.');
 emailReady();const input=v.body(req.body,['name','email','mobile','countryCode','invitationToken','accountType','referralCode','previousChallenge'],['name','email','mobile']);
 const name=v.text(input.name,'name',100),email=v.email(input.email),mobile=mobileNumber(input.mobile,input.countryCode||''),previousChallenge=input.previousChallenge?v.uuid(input.previousChallenge):null;
 const invited=await validateInvitation(pool,input.invitationToken,email);const type=accountType(input.accountType||invited||'customer');if(invited&&invited!==type)throw new HttpError(400,'INVITATION_ACCOUNT_TYPE','Choose the account type required by this invitation.');const referralCode=input.referralCode?v.text(input.referralCode,'referral code',20).toUpperCase():'';let referralReward=null,referralRulesVersion=null;if(referralCode){if(type!=='customer')throw new HttpError(400,'REFERRAL_CUSTOMER_ONLY','Referral codes are for customer accounts only.');const referral=(await pool.query(`SELECT p.reward_amount_paise,p.rules_version FROM customer_referral_codes c JOIN users u ON u.id=c.user_id AND u.status='active' AND u.account_type='customer' CROSS JOIN referral_program_control p WHERE c.code=$1 AND p.id=true AND p.enabled`,[referralCode])).rows[0];if(!referral)throw new HttpError(400,'REFERRAL_CODE_UNAVAILABLE','This referral code is unavailable. Check it or continue without a code.');referralReward=referral.reward_amount_paise;referralRulesVersion=referral.rules_version;}
 await limit(req,'pin-signup-ip',req.ip,invited?30:5,3600);await limit(req,'pin-signup-email',type+':'+email,3,3600);await limit(req,'pin-signup-mobile',mobile,3,3600);await limit(req,'pin-signup-cooldown',type+':'+email,1,60);
 const challenge=await transaction(async db=>{
  if(previousChallenge){const prior=(await db.query('SELECT id,purpose,session_hash,used_at FROM pin_challenges WHERE id=$1 FOR UPDATE',[previousChallenge])).rows[0];if(!prior||prior.purpose!=='signup'||prior.session_hash!==req.session.token_hash||prior.used_at)throw invalid();await db.query('UPDATE pin_challenges SET used_at=now() WHERE id=$1',[previousChallenge]);}
  if((await db.query('SELECT 1 FROM users WHERE email=$1 UNION ALL SELECT 1 FROM mobile_credentials WHERE mobile=$2',[email,mobile])).rowCount)return randomUUID();
  return queuePinProof(db,req,{purpose:'signup',email,mobile,context:{name,accountType:type,...(input.invitationToken?{invitationToken:input.invitationToken}:{}),...(referralCode?{referralCode,referralReward,referralRulesVersion}:{})}});
 });const message=referralReward===null?generic:`${generic} Referral code accepted. Potential reward: ₹${(Number(referralReward)/100).toFixed(2)} after completed installation handover and platform evidence review; it is not guaranteed.`;res.status(202).json({challenge,message});
});
pinRoutes.post('/register/verify',async(req,res)=>{
 emailReady();if(req.session.user_id)throw new HttpError(409,'ALREADY_SIGNED_IN','Sign out before creating another account.');
 const input=v.body(req.body,['challenge','otp']),id=v.uuid(input.challenge),code=codeValue(input.otp);
 await limit(req,'pin-signup-verify-ip',req.ip,20,3600);await limit(req,'pin-signup-verify-challenge',id,10,900);
 const verified=await transaction(async db=>{const row=await checkedChallenge(db,req,id,'signup',code);if(!row)return false;await db.query('UPDATE pin_challenges SET otp_verified_at=coalesce(otp_verified_at,now()) WHERE id=$1',[id]);await audit(db,{action:'auth.pin_signup_email_verified'});return true;});
 if(!verified)throw invalid();res.json({verified:true,message:'Email verified. Now create your six-digit PIN.'});
});
pinRoutes.post('/register/confirm',async(req,res)=>{
 emailReady();if(req.session.user_id)throw new HttpError(409,'ALREADY_SIGNED_IN','Sign out before creating another account.');
 const input=v.body(req.body,['challenge','otp','pin','legalConsent'],['challenge','pin']),id=v.uuid(input.challenge),code=input.otp===undefined?undefined:codeValue(input.otp);pinValue(input.pin,{newPin:true});
 await limit(req,'pin-signup-confirm-ip',req.ip,20,3600);
 const result=await transaction(async db=>{
  const row=await checkedChallenge(db,req,id,'signup',code);if(!row)return null;
  const context=unseal(row.context);await validateInvitation(db,context.invitationToken,row.email);
  const type=accountType(context.accountType),userId=await createIdentity(db,{name:context.name,email:row.email,passwordHash:await hashPassword(randomToken()+randomToken()),emailVerified:true,accountType:type,legalConsent:input.legalConsent});if(context.referralCode){if(type!=='customer')throw new HttpError(400,'REFERRAL_CUSTOMER_ONLY','Referral codes are for customer accounts only.');const referral=(await db.query(`SELECT c.user_id FROM customer_referral_codes c JOIN users u ON u.id=c.user_id AND u.status='active' AND u.account_type='customer' WHERE c.code=$1`,[context.referralCode])).rows[0];if(!referral||referral.user_id===userId||!context.referralReward||!context.referralRulesVersion)throw new HttpError(400,'REFERRAL_CODE_UNAVAILABLE','This referral code is no longer available.');await db.query('INSERT INTO customer_referrals(id,referrer_user_id,referred_user_id,code,rules_version,reward_amount_paise) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),referral.user_id,userId,context.referralCode,context.referralRulesVersion,context.referralReward]);}
  await db.query('INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES($1,$2,$3)',[userId,row.mobile,await hashPin(input.pin)]);
  await db.query('UPDATE pin_challenges SET used_at=now() WHERE id=$1',[id]);
  await audit(db,{actor:userId,action:'auth.pin_enabled'});return issueSession(db,userId,req.session.token_hash);
 });if(!result)throw invalid();setSessionCookie(res,result);res.status(201).json({message:'Email verified and account created. You are signed in.'});
});
async function finishPinLogin(db, userId, previousHash, mfaVerifiedAt) {
  const memberships = await db.query(`SELECT m.company_id FROM company_memberships m
    JOIN companies c ON c.id=m.company_id WHERE m.user_id=$1 AND m.status='active'
    AND (c.status='active' OR m.role_id='owner') ORDER BY m.created_at LIMIT 2`, [userId]);
  const issued = await issueSession(db, userId, previousHash, memberships.rowCount === 1 ? memberships.rows[0].company_id : null);
  if (mfaVerifiedAt) await db.query('UPDATE sessions SET mfa_verified_at=$1 WHERE token_hash=$2', [mfaVerifiedAt,digest(issued.token)]);
  await audit(db, {actor:userId,action:'auth.pin_login'});
  return issued;
}

pinRoutes.post('/login',async(req,res)=>{
 if(!pinAvailable())throw new HttpError(503,'PIN_UNAVAILABLE','Mobile/PIN sign-in is not configured. Use email and password.');
 const input=v.body(req.body,['mobile','countryCode','pin','code'],['mobile','pin']),mobile=mobileNumber(input.mobile,input.countryCode||'');pinValue(input.pin);
 if (!config.localPinSignup) {
   await limit(req,'pin-login-ip',req.ip,20);
   await limit(req,'pin-login-mobile',mobile,10);
 }
 const result=await transaction(async db=>{
  const owner=(await db.query('SELECT user_id FROM mobile_credentials WHERE mobile=$1',[mobile])).rows[0];if(!owner){dummyPinHash||=hashPin('483729');await verifyPin(await dummyPinHash,input.pin);return {error:badLogin()};}
  const user=(await db.query(`SELECT id,status,email_verified_at,($2::boolean AND EXISTS(SELECT 1 FROM audit_events WHERE actor_user_id=$1 AND action IN ('auth.local_pin_signup','auth.local_pin_enrol'))) AS local_signup FROM users WHERE id=$1 FOR UPDATE`,[owner.user_id,config.localPinSignup])).rows[0];
  const c=(await db.query('SELECT * FROM mobile_credentials WHERE user_id=$1 FOR UPDATE',[owner.user_id])).rows[0];
  if(!user||user.status!=='active'||(!user.email_verified_at&&!user.local_signup)||!c||c.mobile!==mobile||Date.parse(c.locked_until)>Date.now())return {error:badLogin()};
  const failure=async()=>{const attempts=c.locked_until?1:c.failed_attempts+1;await db.query("UPDATE mobile_credentials SET failed_attempts=$1,locked_until=CASE WHEN $1>=5 THEN now()+interval '15 minutes' ELSE NULL END WHERE user_id=$2",[attempts,user.id]);await audit(db,{actor:user.id,action:'auth.pin_login_rejected'});return {error:badLogin()};};
  if(!await verifyPin(c.pin_hash,input.pin))return failure();
  if(input.code===undefined&&(await db.query('SELECT 1 FROM account_security WHERE user_id=$1 AND secret IS NOT NULL',[user.id])).rowCount)return {error:new HttpError(403,'MFA_REQUIRED','Enter your authenticator or recovery code to finish signing in.')};
  let mfa;try{mfa=await verifySecondFactor(db,user.id,input.code);}catch(error){if(!(error instanceof HttpError))throw error;return failure();}
  await db.query('UPDATE mobile_credentials SET failed_attempts=0,locked_until=NULL WHERE user_id=$1',[user.id]);
  const mfaVerifiedAt=mfa?new Date():null;
  return {issued:await finishPinLogin(db,user.id,req.session.token_hash,mfaVerifiedAt)};
 });
 if(result.error)throw result.error;
 setSessionCookie(res,result.issued);res.json({message:'Signed in.'});
});
pinRoutes.post('/enrol/request',requireUser,async(req,res)=>{
 emailReady();const input=v.body(req.body,['mobile','countryCode','credential','code'],['mobile','credential']),mobile=mobileNumber(input.mobile,input.countryCode||'');
 await limit(req,'pin-enrol',req.session.user_id,3,3600);
 const challenge=await transaction(async db=>{
  const user=await lockedUser(db,req);
  if(!user.email_verified_at)throw new HttpError(403,'EMAIL_VERIFICATION_REQUIRED','Verify your email in Account security first.');
  if(!await verifyAccountCredential(db,user.id,input.credential))throw new HttpError(403,'ACCOUNT_VERIFICATION_REQUIRED','Check your current password or PIN.');
  await verifySecondFactor(db,user.id,input.code);
  if((await db.query('SELECT 1 FROM mobile_credentials WHERE mobile=$1 AND user_id<>$2',[mobile,user.id])).rowCount)throw new HttpError(409,'MOBILE_UNAVAILABLE','This mobile number cannot be used. Contact support if it is yours.');
  return queuePinProof(db,req,{purpose:'enrol',userId:user.id,email:user.email,mobile});
 });res.status(202).json({challenge,message:'Check your verified email for a mobile setup link. Open it in this browser within 10 minutes to choose your PIN.'});
});
pinRoutes.post('/enrol/confirm',requireUser,async(req,res)=>{
 emailReady();const input=v.body(req.body,['challenge','token','otp','pin'],['challenge','pin']),id=v.uuid(input.challenge);
 // Accept six-digit proofs issued before the switch until their existing expiry.
 const code=input.token===undefined?codeValue(input.otp):v.text(input.token,'mobile setup token',43,43);
 if(input.token!==undefined && (input.otp!==undefined || !/^[A-Za-z0-9_-]{43}$/.test(code)))throw invalid();
 pinValue(input.pin,{newPin:true});
 await limit(req,'pin-enrol-confirm',req.session.user_id,10,3600);
 const done=await transaction(async db=>{
  const user=await lockedUser(db,req),row=await checkedChallenge(db,req,id,'enrol',code);
  if(!row||row.user_id!==user.id||row.email!==user.email||!user.email_verified_at)return false;
  await db.query('INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET mobile=excluded.mobile,pin_hash=excluded.pin_hash,revision=mobile_credentials.revision+1,failed_attempts=0,locked_until=NULL,updated_at=now()',[user.id,row.mobile,await hashPin(input.pin)]);
  await db.query('UPDATE pin_challenges SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[user.id]);
  await invalidateAll(db,user.id,'auth.pin_enabled');return true;
 });if(!done)throw invalid();clearSessionCookie(res);res.json({message:'Mobile/PIN enabled. All sessions signed out. Sign in with your mobile number and PIN.'});
});
pinRoutes.post('/reset/request',async(req,res)=>{
 if(config.localPinSignup && req.session.user_id)throw new HttpError(409,'ALREADY_SIGNED_IN','Sign out before requesting a PIN reset.');
 emailReady();const input=v.body(req.body,['mobile','countryCode'],['mobile']),mobile=mobileNumber(input.mobile,input.countryCode||'');
 const challenge=await transaction(async db=>{
  await reservePinReset(db,req,mobile);
  const owner=(await db.query('SELECT user_id FROM mobile_credentials WHERE mobile=$1',[mobile])).rows[0];if(!owner)return randomUUID();
  const user=(await db.query("SELECT id,email,email_verified_at FROM users WHERE id=$1 AND status='active' FOR UPDATE",[owner.user_id])).rows[0];
  const c=(await db.query('SELECT revision,mobile FROM mobile_credentials WHERE user_id=$1',[owner.user_id])).rows[0];
  if(!user?.email_verified_at||!c||c.mobile!==mobile)return randomUUID();
  return queuePinProof(db,req,{purpose:'reset',userId:user.id,email:user.email,mobile,revision:c.revision});
 });res.status(202).json({challenge,message:generic,resendAfter:pinResetResendSeconds});
});
pinRoutes.post('/reset/confirm',async(req,res)=>{
 emailReady();const input=v.body(req.body,['challenge','otp','pin','code'],['challenge','otp','pin']),id=v.uuid(input.challenge),code=codeValue(input.otp);pinValue(input.pin,{newPin:true});
 await limit(req,'pin-reset-confirm-ip',req.ip,20,3600);
 const done=await transaction(async db=>{
  const owner=(await db.query('SELECT user_id FROM pin_challenges WHERE id=$1 AND purpose=\'reset\'',[id])).rows[0];if(!owner?.user_id)return false;
  const user=(await db.query("SELECT id,email,email_verified_at FROM users WHERE id=$1 AND status='active' FOR UPDATE",[owner.user_id])).rows[0];
  const row=await checkedChallenge(db,req,id,'reset',code);if(!row||!user?.email_verified_at||user.email!==row.email)return false;
  const c=(await db.query('SELECT * FROM mobile_credentials WHERE user_id=$1 FOR UPDATE',[user.id])).rows[0];if(!c||c.mobile!==row.mobile||c.revision!==row.credential_revision)return false;
  if(config.localPinSignup){
   await anonymousRecoverySession(db,req);
   const factor=await resetFactorError(db,user.id,input.code);
   if(factor){
    if(factor.code!=='MFA_REQUIRED')await db.query('UPDATE pin_challenges SET attempts=attempts+1 WHERE id=$1',[id]);
    return factor;
   }
  }
  await applyPinReset(db,req,user.id,input.pin);return true;
 });if(done instanceof HttpError)throw done;if(!done)throw invalid();clearSessionCookie(res);res.json({message:'PIN reset. All sessions signed out. Sign in again; any enabled authenticator is still required.'});
});
