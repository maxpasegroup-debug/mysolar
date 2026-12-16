import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import test from 'node:test';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {loopbackMailbox} from './helpers/loopback-mailbox.mjs';
import {freePort,waitFor} from './helpers/workspace-browser.mjs';

test('development API delivers verification and reset mail for a legacy Business login without a separate worker',
 {skip:!process.env.TEST_DATABASE_URL,timeout:45000},async t=>{
  const env=await isolatedApp(t);
  await env.applyMigrations(env.db);
  const email='dev-mail@example.invalid', accountType='business';
  const box=await loopbackMailbox(t,email);
  Object.assign(process.env,box.settings,{PRIVATE_DEMO_EMAIL:email});
  await env.start();
  const user=env.client();
  await user.register('dev-mail',accountType);
  await env.db.query("INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES ($1,'+12025550154','obsolete')",[user.user.id]);
  const port=await freePort();
  const api=spawn(process.execPath,['server/scripts/start.mjs','--with-mail'],{
   env:{...process.env,NODE_ENV:'development',API_HOST:'127.0.0.1',API_PORT:String(port),NODE_EXTRA_CA_CERTS:box.cert},
   stdio:'ignore'
  });
  const closed=once(api,'exit');
  try{
   await waitFor(async()=>(await fetch('http://127.0.0.1:'+port+'/healthz')).ok,'local API');
   const delivered=async index=>{
    await waitFor(()=>box.messages.length>index,'local TLS mail delivery');
    return box.messages[index].replace(/=\r?\n/g,'').replace(/=3D/gi,'=');
   };
   assert.equal((await user.request('/auth/verification/request','POST',{})).status,202);
   const token=(await delivered(0)).match(/verification=([\w-]{43})/)?.[1];
   assert.ok(token);
   assert.equal((await user.request('/auth/verification/confirm','POST',{token})).status,200);
   assert.equal((await user.request('/auth/logout','POST',{})).status,200);
   const browser=env.client();
   const reset=await browser.request('/auth/password-reset/request','POST',{email,accountType});
   assert.equal(reset.status,202);
   const otp=(await delivered(1)).match(/six-digit code is (\d{6})/i)?.[1];
   assert.ok(otp);
   const password=randomBytes(24).toString('hex')+'A1!';
   assert.equal((await browser.request('/auth/password-reset/confirm','POST',{challenge:reset.data.challenge,otp,password})).status,200);
   await browser.session();
   assert.equal((await browser.request('/auth/login','POST',{email,accountType,password})).status,200);
   const session=(await browser.session()).data;
   assert.equal(session.privateDemo,true);
   assert.equal(session.user.emailVerified,true);
  }finally{
   api.kill('SIGTERM');
   const [code]=await closed;
   assert.equal(code,0);
  }
 });
