import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('local PIN accounts can register and edit their mobile credentials using their current PIN', {skip:!process.env.TEST_DATABASE_URL}, async t => {
  const env = await isolatedApp(t);
  await env.applyMigrations(env.db);
  process.env.NODE_ENV = 'development';
  process.env.LOCAL_PIN_SIGNUP = 'true';
  process.env.AUTH_PIN_PEPPER = randomBytes(32).toString('hex');
  await env.start();
  const client = env.client();
  assert.equal((await client.session()).data.localPinSignup,true);
  const credentials = {countryCode:'+91',mobile:'9876504321',pin:'483729'};
  const send = (path,data) => client.request('/auth/pin/'+path,'POST',data);
  const signup = {...credentials,name:'Local customer',email:'local@example.invalid',accountType:'customer'};
  assert.equal((await send('local/register',{...signup,password:'Password supplied by an old client'})).status,400);
  const result = await send('local/register',signup);
  assert.equal(result.status,201);
  await client.session();
  assert.equal(client.user.emailVerified,false);
  const mfa = await client.request('/auth/mfa/setup','POST',{password:credentials.pin});
  assert.equal(mfa.status,200);
  const updated = {...credentials,mobile:'9876504322',pin:'619428'};
  assert.equal((await send('local/enrol',{...updated,credential:'857304'})).status,403);
  assert.equal((await send('local/enrol',{...updated,credential:credentials.pin})).status,200);
  await client.session();
  assert.equal(client.user,null);
  const business = env.client();
  await business.session();
  const businessSignup = {...signup,email:'business@example.invalid',mobile:'9876504323',accountType:'business'};
  assert.equal((await business.request('/auth/pin/local/register','POST',businessSignup)).status,201);
  assert.equal((await business.session()).data.user.accountType,'business');

  const existing = env.client();
  await existing.register('existing-business');
  const enrol = {...credentials,mobile:'9876504324',credential:'Integration-only password 123!'};
  assert.equal((await existing.request('/auth/pin/local/enrol','POST',enrol)).status,200);
  await existing.session();
  assert.equal((await existing.request('/auth/pin/login','POST',{...credentials,mobile:enrol.mobile})).status,200);
  await existing.session();
  assert.equal((await existing.request('/auth/pin/local/enrol','POST',enrol)).status,403);
  // Simulate a developer returning to an already busy sign-in window.
  const {privateDigest} = await import('../server/auth/security.js');
  const windowStart = new Date(Math.floor(Date.now()/900000)*900000);
  for (const key of ['api-ip:127.0.0.1','pin-login-ip:127.0.0.1','pin-login-mobile:+91'+updated.mobile]) {
    await env.db.query(`INSERT INTO rate_limit_buckets(key_hash,window_start,hits,expires_at) VALUES($1,$2,250,$3)
      ON CONFLICT(key_hash,window_start) DO UPDATE SET hits=250`,
      [privateDigest(key),windowStart,new Date(windowStart.getTime()+1800000)]);
  }
  assert.equal((await send('login',{...updated,pin:credentials.pin})).status,401);
  assert.equal((await send('login',updated)).status,200);
  assert.equal((await client.session()).data.user.accountType,'customer');
  assert.equal((await client.request('/customer/experience/overview')).status,200);
  assert.equal((await client.request('/auth/logout','POST',{})).status,200);
  assert.equal((await env.db.query('SELECT 1 FROM mail_jobs')).rowCount,0);
  assert.equal((await env.db.query('SELECT 1 FROM pin_challenges')).rowCount,0);
});
