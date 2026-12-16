import test from 'node:test';
import nodemailer from 'nodemailer';
import {mockSignupMail} from './helpers/identity.mjs';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Google web sign-in uses the normal account and session lifecycle',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  const env=await isolatedApp(t);
  await env.applyMigrations(env.db);
  const clientId='test.apps.googleusercontent.com';
  Object.assign(process.env,{GOOGLE_CLIENT_ID:clientId,GOOGLE_CLIENT_SECRET:randomUUID()});
  const {privateKey,publicKey}=await generateKeyPair('RS256');
  const key={...await exportJWK(publicKey),kid:'fixture',alg:'RS256'};
  const codes=new Map();
  const original=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(String(url)==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[key]});
    if(String(url)==='https://oauth2.googleapis.com/token'){
      const code=init.body.get('code'),fixture=codes.get(code);
      assert.ok(fixture);
      codes.delete(code);
      assert.equal(createHash('sha256').update(init.body.get('code_verifier')).digest('base64url'),fixture.challenge);
      const token=await new SignJWT(fixture.claims).setProtectedHeader({alg:'RS256',kid:'fixture'})
        .setIssuer('https://accounts.google.com').setAudience(clientId).setIssuedAt().setExpirationTime('5m').sign(privateKey);
      return Response.json({id_token:token});
    }
    assert.ok(String(url).startsWith('http://127.0.0.1:'));
    return original(url,init);
  });
  const messages=mockSignupMail(t,nodemailer);
  await env.start();
  const user=env.client(),other=env.client();
  assert.equal((await user.session()).data.googleAvailable,true);
  await other.session();
  const email='solar-google@example.invalid';
  async function start(client,action,role,claims={}){
    const r=await client.request('/auth/google/start','POST',{action,role});
    assert.equal(r.status,200);
    const {state,url}=r.data;
    const params=new URL(url).searchParams;
    assert.equal(params.get('redirect_uri'),'http://localhost:3000/google/callback');
    const code=randomUUID();
    codes.set(code,{challenge:params.get('code_challenge'),claims:{nonce:params.get('nonce'),sub:'subject1',email,
      email_verified:true,hd:'example.invalid',name:'Solar Test',...claims}});
    return {state,code};
  }
  const exchange=(client,body)=>client.request('/auth/google/exchange','POST',body);
  const finish=(client,ticket,values={})=>client.request('/auth/google/complete','POST',{ticket,...values});
  await t.test('registration binds the identity to this browser and saves only an owner draft',async()=>{
    const body=await start(user,'register','business');
    assert.equal((await exchange(other,body)).status,400);
    const response=await exchange(user,body);
    assert.equal(response.status,200);
    const {ticket}=response.data;
    const details={name:'Solar Test',companyName:'Test Solar Co'};
    assert.equal((await finish(other,ticket,details)).status,400);
    const queued=await finish(user,ticket,details);
    assert.equal(queued.status,202);
    assert.equal((await env.db.query('SELECT 1 FROM users')).rowCount,0);
    const {mailTick}=await import('../server/mail-queue.js');
    await mailTick();
    assert.equal(messages.length,1);
    const otp=messages[0].text.match(/code is (\d{6})/)[1];
    assert.equal((await user.request('/auth/register/confirm','POST',{challenge:queued.data.challenge,otp})).status,201);
    const account=await user.session();
    assert.equal(account.data.user.email,email);
    assert.equal(account.data.user.emailVerified,true);
    assert.equal(account.data.companies.length,0);
    assert.equal((await user.request('/auth/setup-draft')).data.draft.fields.name,details.companyName);
    await user.request('/auth/logout','POST',{});await user.session();
    assert.equal((await finish(user,ticket,details)).status,400);
  });
  await t.test('the verified identity signs back in only for its role',async()=>{
    for(const role of ['customer','platform','business']){
      const {data}=await exchange(user,await start(user,'login',role));
      assert.equal((await finish(user,data.ticket)).status,role==='business'?200:401);
    }
    assert.equal((await user.session()).data.user.email,email);
  });
  await t.test('email verification and nonce are required',async()=>{
    for(const claims of [{email_verified:false},{nonce:'wrong'}]){
      assert.equal((await exchange(other,await start(other,'login','business',claims))).status,400);
    }
  });
});
