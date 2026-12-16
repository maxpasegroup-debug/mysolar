import {Router} from 'express';
import {createHash} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {config} from '../config.js';
import {audit,transaction} from '../db/pool.js';
import {HttpError} from '../errors.js';
import * as v from '../validation.js';
import {csrf,setSessionCookie} from './sessions.js';
import {limit,randomToken} from './security.js';
import {seal,unseal} from './sealed.js';
import {queueRegistration} from './email-registration.js';

const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const callback=config.origin+'/google/callback';
export const googleAvailable=()=>Boolean(config.googleClientId&&config.googleClientSecret&&config.dataEncryptionKey);
const invalid=()=>new HttpError(400,'GOOGLE_INVALID','Google verification failed or expired. Please start again.');
const conflict=()=>new HttpError(409,'EMAIL_UNAVAILABLE','This account already exists. Sign in instead or use a different email.');
const denied=()=>new HttpError(401,'GOOGLE_ACCOUNT','No matching account is available. Check the account type, use your password or create an account.');

function pack(req,step,fields){
 return seal({step,session:req.session.token_hash,expires:Date.now()+300000,...fields});
}
function unpack(req,step,value){
 let payload;
 try{payload=unseal(v.text(value,'verification',4096));}catch{throw invalid();}
 if(payload.step!==step||payload.session!==req.session.token_hash||!(payload.expires>Date.now()))throw invalid();
 return payload;
}

export async function verifyGoogleIdentity(token,nonce,keySet=keys){
 let claims;
 try{
  ({payload:claims}=await jwtVerify(token,keySet,{
   algorithms:['RS256'],issuer:['accounts.google.com','https://accounts.google.com'],
   audience:config.googleClientId,requiredClaims:['sub','exp','iat','email','nonce'],maxTokenAge:'5m'
  }));
 }catch{throw invalid();}
 if(claims.nonce!==nonce||claims.email_verified!==true||(claims.azp&&claims.azp!==config.googleClientId))throw invalid();
 const email=v.email(claims.email);
 if(!email.endsWith('@gmail.com')&&!claims.hd)throw new HttpError(400,'GOOGLE_EMAIL','Use email and password for addresses outside Gmail or Google Workspace.');
 return {email,sub:v.text(claims.sub,'Google account',255),name:typeof claims.name==='string'?claims.name.slice(0,100):''};
}

export function googleRoutes(completeLogin){
 const router=Router();
 router.use(csrf,(req,res,next)=>{
  if(!googleAvailable())throw new HttpError(503,'GOOGLE_UNAVAILABLE','Google sign-in is unavailable. Continue with email.');
  if(req.session.user_id)throw new HttpError(409,'ALREADY_SIGNED_IN','You are already signed in.');
  res.set('Cache-Control','no-store');
  next();
 });
 router.post('/start',async(req,res)=>{
  await limit(req,'google-start',req.ip,30);
  const {action,role}=v.body(req.body,['action','role']);
  v.choice(action,['login','register'],'action');
  v.choice(role,action==='login'?['business','customer','platform']:['business','customer'],'account type');
  const verifier=randomToken(),nonce=randomToken();
  const state=pack(req,'authorize',{verifier,nonce,action,role});
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:config.googleClientId,redirect_uri:callback,response_type:'code',
   scope:'openid email profile',prompt:'select_account',state,nonce,code_challenge_method:'S256',
   code_challenge:createHash('sha256').update(verifier).digest('base64url')});
  res.json({url:url.href,state});
 });
 router.post('/exchange',async(req,res)=>{
  await limit(req,'google-exchange',req.ip,30);
  const input=v.body(req.body,['state','code']);
  const {verifier,nonce,action,role}=unpack(req,'authorize',input.state);
  const code=v.text(input.code,'Google code',2048);
  let tokens;
  try{
   const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(10000),
    body:new URLSearchParams({grant_type:'authorization_code',client_id:config.googleClientId,
     client_secret:config.googleClientSecret,code,code_verifier:verifier,redirect_uri:callback})});
   if(!response.ok)throw invalid();
   tokens=await response.json();
  }catch{throw invalid();}
  const identity=await verifyGoogleIdentity(tokens.id_token,nonce);
  res.json({ticket:pack(req,'complete',{...identity,action,role}),name:identity.name,email:identity.email});
 });
 router.post('/complete',async(req,res)=>{
  const input=v.body(req.body,['ticket','name','companyName','referralCode','invitationToken','code'],['ticket']);
  const {email,sub,action,role}=unpack(req,'complete',input.ticket);
  await limit(req,'google-complete',req.ip,20);
  await limit(req,'google-account',email,10);
  if(action==='register'){
   return queueRegistration(req,res,{...input,email,accountType:role,password:randomToken()+randomToken()+'A1!'},sub);
  }
  let issued;
  try{
   issued=await transaction(async db=>{
    // Consume the anonymous session on success, including concurrent completion requests.
    if(!(await db.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND user_id IS NULL FOR UPDATE',[req.session.token_hash])).rowCount)throw invalid();
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['verified-signup',email]);
    const {rows}=await db.query('SELECT id,status,email,email_verified_at,account_type,google_subject FROM users WHERE google_subject=$1 OR lower(email)=$2 FOR UPDATE',[sub,email]);
    const [user]=rows;
    if(rows.length!==1||user.status!=='active'||!user.email_verified_at||user.email.toLowerCase()!==email||
      (role!=='platform'&&user.account_type!==role)||(user.google_subject&&user.google_subject!==sub))throw denied();
    if(!user.google_subject){
     await db.query('UPDATE users SET google_subject=$1 WHERE id=$2',[sub,user.id]);
     await audit(db,{actor:user.id,action:'auth.google_linked'});
    }
    return completeLogin(db,req,user,input,role==='platform');
   });
  }catch(error){if(error.code==='23505')throw conflict();throw error;}
  setSessionCookie(res,issued);
  res.json({message:'Signed in.'});
 });
 return router;
}
