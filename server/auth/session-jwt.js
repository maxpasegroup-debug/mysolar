import { createHmac, randomBytes } from 'node:crypto';
import { errors, jwtVerify, SignJWT } from 'jose';
import { config } from '../config.js';

const key = createHmac('sha256', config.secret).update('my-solar/session-jwt/v1').digest();
const issuer = 'urn:my-solar:session';
const audience = 'urn:my-solar:api';
const tokenType = 'mysolar-session+jwt';
const opaqueToken = /^[A-Za-z0-9_-]{43}$/;

export function signSession(expires) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: tokenType })
    .setIssuer(issuer)
    .setAudience(audience)
    .setJti(randomBytes(32).toString('base64url'))
    .setIssuedAt()
    .setExpirationTime(Math.floor(expires.getTime() / 1000))
    .sign(key);
}

export async function readSessionToken(value) {
  if (!value || value.length > 1024) return null;
  // Legacy sessions are already hashed in PostgreSQL and retain their original
  // absolute expiry. New rows hash the full signed JWT, never its jti.
  if (opaqueToken.test(value)) return value;
  try {
    const { payload } = await jwtVerify(value, key, {
      algorithms: ['HS256'], typ: tokenType, issuer, audience,
      requiredClaims: ['exp', 'iat', 'jti']
    });
    return typeof payload.jti === 'string' && opaqueToken.test(payload.jti) ? value : null;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}
