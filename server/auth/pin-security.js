import {createHmac} from 'node:crypto';
import {config} from '../config.js';
import {hashPassword,verifyPassword} from './security.js';
import {badInput,HttpError} from '../errors.js';

export const pinAvailable=()=>Boolean(config.pinPepper);
export const pinEmailAvailable=()=>pinAvailable()&&config.mailEnabled&&Boolean(config.dataEncryptionKey);
export function mobileNumber(value,countryCode=''){
 if(typeof value!=='string'||value.length>24||!/^[+\d ()-]+$/.test(value))throw badInput('Enter a valid mobile number.');
 let digits=value.replace(/\D/g,'');
 if(countryCode){
  if(typeof countryCode!=='string'||!/^\+[1-9]\d{0,2}$/.test(countryCode))throw badInput('Enter a valid country calling code, such as +91.');
  const calling=countryCode.slice(1);
  if(digits.startsWith(calling)&&value.trim().startsWith('+'))digits=digits.slice(calling.length);
  if(digits.length<4||digits.length>14||digits.startsWith('0'))throw badInput('Enter a valid mobile number without the country calling code.');
  const number='+'+calling+digits;if(number.length>16)throw badInput('Enter a mobile number with no more than 15 digits after the plus sign.');return number;
 }
 if(value.trim().startsWith('+')){
  if(digits.length<8||digits.length>15||digits.startsWith('0'))throw badInput('Enter a valid international mobile number.');
  return '+'+digits;
 }
 if(digits.length===12&&digits.startsWith('91'))digits=digits.slice(2);
 if(!/^[6-9]\d{9}$/.test(digits))throw badInput('Enter a 10-digit Indian mobile number, optionally with +91.');
 return '+91'+digits;
}
export function pinValue(value,{newPin=false}={}){
 if(typeof value!=='string'||!/^\d{6}$/.test(value))throw badInput('Enter a six-digit PIN.');
 if(newPin&&(/^(\d)\1{5}$/.test(value)||'0123456789012345'.includes(value)||'9876543210987654'.includes(value)))throw badInput('Choose a less predictable PIN. Avoid repeated or consecutive digits.');
 return value;
}
export function pinDigest(purpose,value){
 if(!pinAvailable())throw new HttpError(503,'PIN_UNAVAILABLE','Mobile/PIN sign-in is not configured. Use your existing email and password.');
 return createHmac('sha256',Buffer.from(config.pinPepper,'hex')).update(purpose+'\0'+value).digest('hex');
}
export const hashPin=value=>hashPassword(pinDigest('login',pinValue(value,{newPin:true})));
export const verifyPin=(hash,value)=>verifyPassword(hash,pinDigest('login',pinValue(value)));
// Existing account-security endpoints already apply per-user request limits.
// A PIN is an alternative reauthentication credential, never an MFA bypass.
export async function verifyAccountCredential(db,userId,value,{requireEnrolledPin=false}={}){
 if(typeof value!=='string'||value.length===0||value.length>128)return false;
 const {rows:[account]}=await db.query(`SELECT u.password_hash,m.pin_hash,m.locked_until,
   (u.email_verified_at IS NOT NULL OR ($2 AND EXISTS (
     SELECT 1 FROM audit_events a WHERE a.actor_user_id=u.id AND a.action IN ('auth.local_pin_signup','auth.local_pin_enrol')
   ))) AS can_use_pin
   FROM users u LEFT JOIN mobile_credentials m ON m.user_id=u.id WHERE u.id=$1 AND u.status='active'`,[userId,config.localPinSignup]);
 if(!account)return false;
 const isPin=/^\d{6}$/.test(value);
 if(requireEnrolledPin ? Boolean(account.pin_hash) : isPin){
  return Boolean(isPin&&pinAvailable()&&account.can_use_pin&&account.pin_hash&&
    (!account.locked_until||Date.parse(account.locked_until)<=Date.now())&&await verifyPin(account.pin_hash,value));
 }
 return (requireEnrolledPin||value.length>=12)&&await verifyPassword(account.password_hash,value);
}
