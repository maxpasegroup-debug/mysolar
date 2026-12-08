import {HttpError} from '../errors.js';
import {hashPin} from './pin-security.js';
import {verifySecondFactor} from './protection.js';
import {limit,privateDigest} from './security.js';
import {invalidateAll} from './sessions.js';

const invalid = () => new HttpError(400,'INVALID_OTP','The code is invalid, expired or no longer available. Request a new code.');
export const pinResetResendSeconds = 60;

// Reserve both hourly allowances and the per-number cooldown in the challenge transaction.
export async function reservePinReset(db,req,mobile) {
  await limit(req,'pin-reset-ip',req.ip,8,3600,db);
  await limit(req,'pin-reset-mobile',mobile,3,3600,db);
  const key = privateDigest('pin-reset-cooldown:'+mobile);
  const reservation = await db.query(`INSERT INTO rate_limit_buckets(key_hash,window_start,hits,expires_at)
    VALUES($1,'epoch',1,clock_timestamp()+$2*interval '1 second')
    ON CONFLICT(key_hash,window_start) DO UPDATE SET expires_at=EXCLUDED.expires_at
    WHERE rate_limit_buckets.expires_at<=clock_timestamp() RETURNING expires_at`,[key,pinResetResendSeconds]);
  if (!reservation.rowCount) {
    const {rows:[row]} = await db.query(`SELECT GREATEST(1,ceil(extract(epoch FROM expires_at-clock_timestamp())))::int AS remaining
      FROM rate_limit_buckets WHERE key_hash=$1 AND window_start='epoch'`,[key]);
    throw new HttpError(429,'VERIFICATION_COOLDOWN',`Wait ${row.remaining} seconds before requesting another code.`,row.remaining);
  }
}

export async function anonymousRecoverySession(db,req) {
  const session=await db.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND user_id IS NULL AND expires_at>now() FOR UPDATE',[req.session.token_hash]);
  if(!session.rowCount) throw invalid();
}

export async function resetFactorError(db,userId,code) {
  if(!code && (await db.query('SELECT 1 FROM account_security WHERE user_id=$1 AND secret IS NOT NULL',[userId])).rowCount) {
    return new HttpError(403,'MFA_REQUIRED','Enter your authenticator or recovery code to finish resetting your PIN.');
  }
  try { await verifySecondFactor(db,userId,code); }
  catch(error) { if(error instanceof HttpError) return error; throw error; }
  return null;
}

export async function applyPinReset(db,req,userId,newPin) {
  await db.query('UPDATE mobile_credentials SET pin_hash=$1,revision=revision+1,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE user_id=$2',[await hashPin(newPin),userId]);
  await db.query('UPDATE pin_challenges SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',[userId]);
  await invalidateAll(db,userId,'auth.pin_reset');
  await db.query('DELETE FROM sessions WHERE token_hash=$1',[req.session.token_hash]);
}
