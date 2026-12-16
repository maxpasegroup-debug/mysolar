import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('legacy development flags do not expose any phone or PIN flows', {skip:!process.env.TEST_DATABASE_URL}, async t=>{
 const env=await isolatedApp(t);
 await env.applyMigrations(env.db);
 process.env.NODE_ENV='development';
 process.env.LOCAL_PIN_SIGNUP='true';
 await env.start();
 const client=env.client();
 const {data}=await client.session();
 assert.equal(data.localPinSignup,undefined);
 for(const path of ['local/register','local/enrol','login','register/request','register/verify','register/confirm',
  'reset/request','reset/confirm','enrol/request','enrol/confirm','login/verification/send']){
   assert.equal((await client.request('/auth/pin/'+path,'POST',{})).status,404,path);
 }
 assert.equal((await env.db.query('SELECT 1 FROM users')).rowCount,0);
 assert.equal((await env.db.query('SELECT 1 FROM mail_jobs')).rowCount,0);
});
