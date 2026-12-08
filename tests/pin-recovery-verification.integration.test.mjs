import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import nodemailer from 'nodemailer';
import {mockSignupMail,seedIdentity} from './helpers/identity.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('PIN login and recovery follow the email-only delivery policy even with old phone-provider settings', {skip:!process.env.TEST_DATABASE_URL}, async t=>{
  const env=await isolatedApp(t);
  await env.applyMigrations(env.db);
  Object.assign(process.env,{NODE_ENV:'development',LOCAL_PIN_SIGNUP:'true',AUTH_PIN_PEPPER:randomBytes(32).toString('hex'),
    TWILIO_ACCOUNT_SID:'AC'+'1'.repeat(32),TWILIO_AUTH_TOKEN:'2'.repeat(32),TWILIO_VERIFY_SERVICE_SID:'VA'+'3'.repeat(32),
    TWILIO_VERIFY_CHANNELS:'sms,whatsapp,call,email',CUSTOMER_PIN_LOGIN_OTP:'true'});
  const mailbox=mockSignupMail(t,nodemailer);
  const nativeFetch=globalThis.fetch;
  t.mock.method(globalThis,'fetch',(url,opts)=>{
    assert.equal(new URL(url).hostname,'127.0.0.1','No outbound OTP provider request');
    return nativeFetch(url,opts);
  });
  await env.start();
  const {hashPin}=await import('../server/auth/pin-security.js');
  const {seal}=await import('../server/auth/sealed.js');
  const {newSecret}=await import('../server/auth/totp.js');
  const {digest}=await import('../server/auth/security.js');
  const {mailTick}=await import('../server/mail-queue.js');
  const email='pin-mail-policy@example.invalid', pin='582914', contact={countryCode:'+91',mobile:'9876504999'};
  const user=await seedIdentity(env.db,{name:'PIN customer',email,password:randomBytes(24).toString('hex'),accountType:'customer'});
  await env.db.query("INSERT INTO audit_events(actor_user_id,action) VALUES($1,'auth.local_pin_signup')",[user]);
  await env.db.query('INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES($1,$2,$3)',[user,contact.countryCode+contact.mobile,await hashPin(pin)]);
  const signer=env.client(), recovery=env.client(), another=env.client();
  await t.test('normal mobile sign-in opens a session directly, with no email or phone challenge',async()=>{
    assert.equal((await signer.request('/auth/pin/login','POST',{...contact,pin:'391752'})).status,401);
    assert.equal((await signer.request('/auth/pin/login','POST',{...contact,pin})).status,200);
    assert.equal((await signer.session()).data.user.id,user);
    assert.equal((await env.db.query('SELECT 1 FROM pin_login_verifications')).rowCount,0);
    assert.equal((await env.db.query('SELECT 1 FROM mail_jobs')).rowCount,0);
  });
  await t.test('removed phone verification and recovery endpoints cannot be requested directly',async()=>{
    const challenge='00000000-0000-4000-8000-000000000001';
    for(const channel of ['sms','whatsapp','call','email']){
      assert.equal((await recovery.request('/auth/pin/login/verification/send','POST',{challenge,channel})).status,410);
      assert.equal((await recovery.request('/auth/pin/local/reset/request','POST',{...contact,channel})).status,410);
    }
    assert.equal((await recovery.request('/auth/pin/login/verification/check','POST',{challenge,otp:'000000'})).status,410);
    assert.equal((await recovery.request('/auth/pin/local/reset/confirm','POST',{challenge,otp:'000000',pin})).status,410);
    assert.equal((await recovery.request('/auth/pin/login','POST',{...contact,pin,verifyRecoveryPhone:true})).status,400);
  });
  await t.test('unverified contact email cannot recover PIN or substitute new email credentials',async()=>{
    for(const [route,body] of [['/auth/pin/reset/request',contact],['/auth/password-reset/request',{email,accountType:'customer'}],['/auth/recover',{email}]]){
      assert.equal((await recovery.request(route,'POST',body)).status,202);
    }
    assert.equal((await env.db.query('SELECT 1 FROM mail_jobs')).rowCount,0);
  });
  await t.test('verified email recovery enforces throttling, browser binding, single use and enrolled MFA',async()=>{
    await env.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[user]);
    await env.db.query('DELETE FROM rate_limit_buckets');
    const backup=randomBytes(16).toString('hex');
    await env.db.query('INSERT INTO account_security(user_id,secret,recovery_hashes) VALUES($1,$2,$3)',[user,seal(newSecret()),[digest(backup)]]);
    const reply=await recovery.request('/auth/pin/reset/request','POST',contact);
    assert.equal(reply.status,202);
    assert.equal((await recovery.request('/auth/pin/reset/request','POST',contact)).status,429);
    assert.equal((await mailTick()).state,'accepted');
    assert.equal(mailbox.length,1);assert.equal(mailbox[0].to,email);
    const otp=mailbox[0].text.match(/code is (\d{6})/)[1];
    const body={challenge:reply.data.challenge,otp,pin:'532940'};
    const confirm=(client,extra)=>client.request('/auth/pin/reset/confirm','POST',{...body,...extra});
    assert.equal((await confirm(another,{code:backup})).status,400);
    assert.equal((await confirm(recovery)).data.error.code,'MFA_REQUIRED');
    assert.equal((await confirm(recovery,{code:backup})).status,200);
    assert.equal((await signer.session()).data.user,null);
    await recovery.session();
    assert.equal((await confirm(recovery,{code:backup})).status,400);
    assert.equal((await signer.request('/auth/pin/login','POST',{...contact,pin:body.pin})).data.error.code,'MFA_REQUIRED');
  });
});
