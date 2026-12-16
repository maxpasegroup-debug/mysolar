import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('automatic password code checks leave the password unchanged until confirmation',
 {skip:!process.env.TEST_DATABASE_URL,timeout:45000},async t=>{
  const env=await isolatedApp(t),{db}=env;
  await env.applyMigrations(db);
  const outbox=[];
  t.mock.method(nodemailer,'createTransport',()=>({async sendMail(message){outbox.push(message);}}));
  Object.assign(process.env,{SMTP_HOST:'127.0.0.1',SMTP_USER:'fixture',SMTP_PASSWORD:'fixture',MAIL_FROM:'test@example.invalid'});
  await env.start();
  const user=env.client(),browser=env.client(),other=env.client();
  await user.register('automatic-check','customer');
  const response=await browser.request('/auth/password-reset/request','POST',{email:user.user.email,accountType:'customer'});
  assert.equal(response.status,202);
  const {challenge}=response.data;
  const {mailTick}=await import('../server/mail-queue.js');
  await mailTick();
  const otp=outbox[0].text.match(/\b\d{6}\b/)[0];
  const wrong=otp==='000000'?'111111':'000000';
  const check=(client,code,headers)=>client.request('/auth/password-reset/verify','POST',{challenge,otp:code},headers);
  const change=code=>browser.request('/auth/password-reset/confirm','POST',{challenge,otp:code,password:'Updated example 456!'});
  const state=async()=> (await db.query(`SELECT c.attempts,c.used_at,c.credential_hash=encode(sha256(convert_to(u.password_hash,'UTF8')),'hex') AS unchanged
    FROM password_reset_challenges c JOIN users u ON c.user_id=u.id WHERE c.id=$1`,[challenge])).rows[0];
  assert.equal((await check(other,otp)).status,400);
  assert.equal((await check(browser,otp,{'X-CSRF-Token':''})).status,403);
  assert.equal((await check(browser,'123')).status,400);
  assert.equal((await check(browser,wrong)).status,400);
  assert.deepEqual((await check(browser,otp)).data,{verified:true});
  assert.deepEqual(await state(),{attempts:1,used_at:null,unchanged:true});
  assert.ok((await user.session()).data.user);
  assert.equal((await change(wrong)).status,400);
  assert.deepEqual(await state(),{attempts:2,used_at:null,unchanged:true});
  assert.equal((await change(otp)).status,200);
  assert.equal((await state()).unchanged,false);
  assert.equal((await user.session()).data.user,null);
 });
