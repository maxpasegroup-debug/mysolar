import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { promisify } from 'node:util';
import { isolatedApp } from './helpers/isolated-app.mjs';
import { loopbackMailbox } from './helpers/loopback-mailbox.mjs';

test('employee invitation, email signup and recovery through the real mail worker and a private TLS mailbox', {skip:!process.env.TEST_DATABASE_URL}, async t => {
  const env = await isolatedApp(t,{existingCompanyPolicy:true});
  await env.applyMigrations(env.db);
  const email = 'invited-mail-worker@example.invalid';
  const box = await loopbackMailbox(t,email);
  Object.assign(process.env,box.settings);
  await env.start();
  const owner = env.client(), employee = env.client();
  const ok = (res,status) => { assert.equal(res.status,status,res.data?.error?.message); return res.data; };
  async function deliver(kind) {
    const count = box.messages.length;
    const {stdout} = await promisify(execFile)(process.execPath,['server/mail-worker.js','--once'],{
      env:{...process.env,NODE_EXTRA_CA_CERTS:box.cert}, timeout:20000
    });
    const job = (await env.db.query('SELECT status,last_code,payload IS NULL AS cleared FROM mail_jobs WHERE kind=$1 AND recipient=$2 ORDER BY created_at DESC LIMIT 1',[kind,email])).rows[0];
    assert.deepEqual(job,{status:'accepted',last_code:'SMTP_ACCEPTED',cleared:true});
    assert.match(stdout,/"state":"accepted"/);
    assert.equal(box.messages.length,count+1);
    const raw=box.messages.at(-1);
    for(const header of ['Content-Type: text/plain','Content-Type: text/html','Content-ID: <solar-hills@mysolar.solutions>','Content-Disposition: inline']){
      assert.ok(raw.includes(header),kind+' should include '+header);
    }
    return raw.replace(/=\n/g,'').replace(/=3D/gi,'=');
  }
  await owner.register('mail-transport-owner');
  const company = await owner.createCompany('mail-transport-company');
  const base = '/companies/current/team';
  ok(await owner.request(base+'/departments','POST',{templateCode:'sales'}),201);
  const directory = ok(await owner.request(base+'/directory'),200);
  const saved = ok(await owner.request(base+'/employees','POST',{
    name:'Invited employee',email,phone:'+12025550109',departmentId:directory.departments[0].id,
    designationId:directory.designations[0].id,role:'sales',scope:'records',permissions:['tasks.own'],delivery:'email'
  }),201);
  assert.ok(saved.employee.id);
  const invite = await deliver('employee');
  const token = invite.match(/token=([A-Za-z0-9_-]{43})/)?.[1];
  assert.ok(token,'Invitation contains an activation token');
  const password = randomBytes(24).toString('hex')+'A1!', next = randomBytes(24).toString('hex')+'A1!';
  const signup = ok(await employee.request('/auth/register','POST',{name:'Invited employee',email,password,accountType:'business',invitationToken:token}),202);
  const codeFrom = mail => { const match=mail.match(/six-digit code is (\d{6})/i); assert.ok(match,'Message contains the six-digit code'); return match[1]; };
  const signupCode = codeFrom(await deliver('registration_otp'));
  assert.equal((await employee.session()).data.user,null);
  ok(await employee.request('/auth/register/confirm','POST',{challenge:signup.challenge,otp:signupCode}),201);
  assert.equal((await employee.session()).data.user.emailVerified,true);
  ok(await employee.request('/invitations/accept','POST',{token}),200);
  assert.equal((await employee.session()).data.activeCompany.id,company);
  ok(await employee.request('/auth/logout','POST',{}),200);
  await employee.session();
  const reset = ok(await employee.request('/auth/password-reset/request','POST',{email,accountType:'business'}),202);
  const resetCode = codeFrom(await deliver('password_otp'));
  ok(await employee.request('/auth/password-reset/confirm','POST',{challenge:reset.challenge,otp:resetCode,password:next}),200);
  await employee.session();
  ok(await employee.request('/auth/login','POST',{email,password:next,accountType:'business'}),200);
  assert.equal((await employee.session()).data.activeCompany.id,company);
  assert.equal((await env.db.query('SELECT count(*)::int AS n FROM mail_jobs')).rows[0].n,3);
});
