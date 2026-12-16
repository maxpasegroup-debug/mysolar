import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import { unitEnvironment } from './helpers/env.mjs';
unitEnvironment();
const security=await import('../server/auth/security.js'),sessions=await import('../server/auth/sessions.js'),v=await import('../server/validation.js');
const {signSession,readSessionToken}=await import('../server/auth/session-jwt.js');
const {websiteText,escapeHtml}=await import('../server/utils/html.js');
test('new session cookies use signed, expiring JWTs',async()=>{
 const valid=await signSession(new Date(Date.now()+60000));
 assert.equal(valid.split('.').length,3);
 assert.equal(await readSessionToken(valid),valid);
 assert.equal(await readSessionToken(await signSession(new Date(Date.now()-60000))),null);
 assert.equal(await readSessionToken('invalid'),null);
});
test('display fields accept ordinary text and website copy stores only visible text',()=>{
 assert.equal(websiteText('<strong>Solar &amp; storage</strong>'), 'Solar & storage');
 assert.equal(websiteText('Power < 5 kW'), 'Power < 5 kW');
 assert.equal(escapeHtml('R&D'), 'R&amp;D');
 assert.throws(()=>v.text('<strong>Solar</strong>','name'),{code:'VALIDATION_ERROR'});
 assert.equal(v.password('A1 <strong>literal password'), 'A1 <strong>literal password');
});
test('auth: Argon2id hashes round trip and reject a different password',async()=>{const hash=await security.hashPassword('Test-only password 123!');assert.match(hash,/^\$argon2id\$/);assert.equal(await security.verifyPassword(hash,'Test-only password 123!'),true);assert.equal(await security.verifyPassword(hash,'Different password 123!'),false);});
test('auth: random session tokens are unique and digest is not plaintext',()=>{const a=security.randomToken(),b=security.randomToken();assert.match(a,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(a,b);assert.notEqual(security.digest(a),a);assert.equal(security.safeEqual(a,b),false);assert.equal(security.safeEqual(a,a),true);assert.equal(security.safeEqual(null,a),false);});
test('auth: CSRF rejects missing/mismatched token; anonymous access cannot become a user',()=>{const token=security.randomToken(),req={session:{user_id:null},sessionToken:token,get:()=>''};assert.throws(()=>sessions.csrf(req,{},()=>{}),{code:'CSRF_REJECTED'});assert.throws(()=>sessions.requireUser(req,{},()=>{}),{code:'SIGN_IN_REQUIRED'});let called=false;req.get=()=>sessions.csrfToken(token);sessions.csrf(req,{},()=>{called=true;});assert.equal(called,true);});
test('auth: cross-origin and non-JSON mutations are rejected',()=>{const req={method:'POST',get:key=>key==='origin'?'https://attacker.invalid':'same-origin',is:()=>true};assert.throws(()=>security.sameOrigin(req,{},()=>{}),{code:'ORIGIN_REJECTED'});req.get=key=>key==='origin'?'http://localhost:3000':'same-origin';req.is=()=>false;assert.throws(()=>security.sameOrigin(req,{},()=>{}),{code:'JSON_REQUIRED'});});
test('validation: public account payload cannot carry role/company privileges',()=>{assert.throws(()=>v.body({name:'User',email:'x@test.invalid',password:'long enough secret',role:'platform_admin'},['name','email','password']));assert.throws(()=>v.body({companyId:'x',permissions:['*']},[]));});
test('validation: weak passwords and malformed record identifiers are rejected',()=>{assert.throws(()=>v.password('short'));assert.throws(()=>v.uuid("x' OR true --"));assert.throws(()=>v.email('not-an-email'));});
test('validation: existing login credentials retain bounds without changing new-password policy',()=>{
 const existing=randomBytes(5).toString('hex');assert.equal(existing.length,10);
 assert.equal(v.loginPassword(existing),existing);assert.throws(()=>v.password(existing),{code:'VALIDATION_ERROR'});
 assert.equal(v.password('A1!abc').length,6);
 for(const value of ['',null,undefined,[],{},123,'x'.repeat(129)])assert.throws(()=>v.loginPassword(value),{code:'VALIDATION_ERROR'});
 assert.equal(v.loginPassword('x'.repeat(128)).length,128);assert.equal(v.loginPassword('  existing  '),'  existing  ');
});

test('new passwords require 6–100 characters, uppercase, a number and a symbol',()=>{
 for(const valid of ['Abcd1!', 'A1!'+'b'.repeat(97), 'Äbc01#'])assert.equal(v.password(valid),valid);
 for(const invalid of ['Abc1!', 'A1!'+'b'.repeat(98), 'abcd1!', 'Abcde!', 'Abcde1', 'Abcd1 ',null]){
  assert.throws(()=>v.password(invalid),{code:'VALIDATION_ERROR'});
 }
});
