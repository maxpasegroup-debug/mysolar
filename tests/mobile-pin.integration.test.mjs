import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('existing accounts retain contact data and require a password for security changes',{skip:!process.env.TEST_DATABASE_URL},async t=>{
 const env=await isolatedApp(t);
 await env.applyMigrations(env.db);
 await env.start();
 const user=env.client();
 await user.register('old-customer','customer');
 const id=user.user.id;
 await env.db.query("INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES ($1,'+12025550154','obsolete')",[id]);
 assert.equal((await user.request('/auth/security')).data.mobile,undefined);
 assert.equal((await user.request('/auth/mfa/setup','POST',{password:'123456'})).status,403);
 assert.equal((await user.request('/auth/mfa/setup','POST',{password:'Integration-only password 123!'})).status,200);
 assert.equal((await env.db.query('SELECT mobile FROM mobile_credentials WHERE user_id=$1',[id])).rows[0].mobile,'+12025550154');
});
