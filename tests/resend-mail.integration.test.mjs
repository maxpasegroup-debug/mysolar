import assert from 'node:assert/strict';
import test from 'node:test';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('production signup retries the same encrypted job through Resend HTTPS and clears accepted mail',
 {skip:!process.env.TEST_DATABASE_URL, timeout:45000}, async t => {
  const env = await isolatedApp(t,{origin:'https://my-solar.example.invalid'});
  await env.applyMigrations(env.db);
  Object.assign(process.env, {
    NODE_ENV:'production', RESEND_USE_HTTPS:'true', RESEND_API_KEY:'re_synthetic_fixture', MAIL_FROM:'test@example.invalid'
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url,options) => {
    requests.push({url,options});
    if (requests.length === 1) return new Response('PRIVATE_PROVIDER_DETAIL',{status:429});
    return Response.json({id:'synthetic-response'});
  });
  const {pool} = await import('../server/db/pool.js');
  try {
    const {issueSession} = await import('../server/auth/sessions.js');
    const {digest} = await import('../server/auth/security.js');
    const {queueRegistration} = await import('../server/auth/email-registration.js');
    const {mailTick} = await import('../server/mail-queue.js');
    const email = 'signup@example.invalid';
    const {token} = await issueSession(env.db,null);
    let status;
    await queueRegistration({ip:'127.0.0.1',session:{token_hash:digest(token)}},
      {status(value){status=value;return this;},json(){}},
      {accountType:'customer',email,name:'Test customer',password:'Synthetic fixture 123!'});
    assert.equal(status,202);
    const first = await mailTick();
    assert.equal(first.state,'retry');
    assert.equal(first.code,'RESEND_RATE_LIMITED');
    assert.ok(!JSON.stringify(first).includes('PRIVATE_PROVIDER_DETAIL'));
    const retry = await env.db.query("UPDATE mail_jobs SET available_at=now() WHERE status='retry' AND payload IS NOT NULL AND last_code='RESEND_RATE_LIMITED'");
    assert.equal(retry.rowCount,1);
    const second = await mailTick();
    assert.equal(second.state,'accepted');
    assert.equal(second.code,'RESEND_ACCEPTED');
    assert.equal(requests.length,2);
    const [a,b] = requests.map(r=>r.options);
    assert.match(a.headers['Idempotency-Key'],/^[a-f0-9]{64}$/);
    assert.equal(a.headers['Idempotency-Key'],b.headers['Idempotency-Key']);
    assert.ok(a.body === b.body);
    const mail = JSON.parse(b.body);
    assert.deepEqual(mail.to,[email]);
    assert.ok(/\b\d{6}\b/.test(mail.text));
    const [image] = mail.attachments;
    assert.equal(image.content_type,'image/png');
    assert.ok(mail.html.includes('cid:'+image.content_id));
    assert.ok(image.content.startsWith('iVBOR'));
    const job = (await env.db.query("SELECT attempts,status,last_code,payload IS NULL AS cleared FROM mail_jobs WHERE kind='registration_otp'")).rows[0];
    assert.deepEqual(job,{attempts:2,status:'accepted',last_code:'RESEND_ACCEPTED',cleared:true});
  } finally {
    await pool.end();
  }
});
