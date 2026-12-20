import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Virtual CEO translation validates input, calls the configured provider and fails closed', {
  skip: !process.env.TEST_DATABASE_URL, timeout: 90000
}, async t => {
  const app = await isolatedApp(t, {existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env, {
    SIA_ENABLED:'true', SIA_SETUP_CHAT_ENABLED:'true', SIA_VOICE_ENABLED:'false', SIA_PROVIDER:'cohere', SIA_MODEL:'command-a-plus-05-2026',
    COHERE_API_KEY:'offline-fixture', SIA_TRANSLATE_PER_MINUTE:'30'
  });
  await app.start();
  const localFetch = globalThis.fetch;
  const responses = [];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith(app.base+'/api/')) return localFetch(url, options);
    calls.push({url:String(url), options, body:JSON.parse(options.body)});
    return responses.shift()();
  });
  const owner = app.client();
  await owner.register('translate-owner');
  await owner.createCompany('translate-company');
  const base = '/companies/current/sia';
  const status = await owner.request(base+'/status');
  assert.equal(status.status, 200);
  assert.equal(status.data.translationAvailable, true);
  assert.doesNotMatch(JSON.stringify(status.data), /offline-fixture|api\.cohere\.com/);
  const translate = body => owner.request(base+'/translate', 'POST', body);

  assert.equal((await translate({})).status, 400);
  assert.equal((await translate({text:'   ',language:'ml'})).status, 400);
  assert.equal((await translate({text:'a'.repeat(4001),language:'ml'})).status, 400);
  assert.equal((await translate({text:'Hello',language:'not-a-language'})).status, 400);
  assert.equal((await translate({text:'Hello'})).status, 400);
  assert.equal((await translate({text:5,language:'ml'})).status, 400);
  assert.equal((await translate({text:'Hello\u0000',language:'ml'})).status, 400);
  assert.equal((await translate({text:'Hello',language:'ml',extra:true})).status, 400);
  assert.equal(calls.length, 0);

  const envelope = text => ({
    finish_reason:'COMPLETE',
    message:{content:[{type:'thinking',thinking:'private reasoning'},{type:'text',text:JSON.stringify(text)}]},
    usage:{tokens:{input_tokens:12,output_tokens:6,reasoning_tokens:2}}
  });
  responses.push(() => Response.json(envelope({translation:'നമസ്കാരം'})));
  const ok = await translate({text:'  Hello world  ',language:'ML'});
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data, {translation:'നമസ്കാരം',language:'ml'});
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(JSON.stringify(ok.data), /private reasoning|offline-fixture|api\.cohere\.com/);
  assert.equal(calls.length, 1);
  const sent = calls[0];
  assert.equal(sent.url, 'https://api.cohere.com/v2/chat');
  assert.equal(sent.options.redirect, 'error');
  assert.match(sent.body.messages[0].content, /Malayalam \(ml\)/);
  assert.deepEqual(JSON.parse(sent.body.messages[1].content), {text:'Hello world'});

  responses.push(() => new Response(null, {status:429}));
  const busy = await translate({text:'Hello',language:'hi'});
  assert.equal(busy.status, 429);
  assert.equal(busy.data.error.code, 'TRANSLATION_BUSY');

  responses.push(() => new Response('private upstream body', {status:500}));
  const failed = await translate({text:'Hello',language:'ta'});
  assert.equal(failed.status, 503);
  assert.equal(failed.data.error.code, 'TRANSLATION_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(failed.data), /private upstream body|offline-fixture|api\.cohere\.com/);

  responses.push(() => Response.json(envelope({translation:'ok',extra:true})));
  const malformed = await translate({text:'Hello',language:'te'});
  assert.equal(malformed.status, 503);
  assert.equal(malformed.data.error.code, 'TRANSLATION_UNAVAILABLE');

  responses.push(() => { throw Object.assign(new Error('timeout'), {name:'TimeoutError'}); });
  const timedOut = await translate({text:'Hello',language:'kn'});
  assert.equal(timedOut.status, 504);
  assert.equal(timedOut.data.error.code, 'TRANSLATION_TIMEOUT');

  const stranger = app.client();
  await stranger.register('translate-stranger');
  assert.equal((await stranger.request(base+'/translate','POST',{text:'Hello',language:'ml'})).status, 409);

  assert.equal((await owner.request(base+'/history')).data.total, 0);
  const events = (await app.db.query('SELECT event FROM sia_events WHERE company_id=$1 ORDER BY id', [owner.company.id])).rows.map(row => row.event);
  for (const name of ['translation_requested','translation_completed','translation_failed']) {
    assert.ok(events.includes(name), 'missing event ' + name);
  }

  const setup=base+'/translate';
  const message={text:'Your submission is awaiting review.',language:'ml'};
  const before=calls.length;
  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[owner.company.id]);
  await app.db.query('UPDATE users SET email_verified_at=NULL WHERE id=$1',[owner.user.id]);
  assert.equal((await owner.request(setup,'POST',message)).status,403);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  assert.equal((await owner.request(setup,'POST',message,{'X-CSRF-Token':'wrong'})).status,403);
  assert.equal((await stranger.request(setup,'POST',message,{'X-Company-ID':owner.company.id})).status,409);
  assert.equal((await owner.request(setup,'POST',{...message,voiceMode:true})).status,403);
  assert.equal((await owner.request(base+'/status')).status,403,'setup does not enable full company chat');
  assert.equal(calls.length,before);
  responses.push(()=>Response.json(envelope({translation:'അപേക്ഷ പരിശോധിക്കുന്നു.'})));
  const pending=await owner.request(setup,'POST',message);
  assert.equal(pending.status,200);
  assert.equal(pending.headers.get('cache-control'),'no-store');
  assert.equal(pending.data.translation,'അപേക്ഷ പരിശോധിക്കുന്നു.');
  assert.equal(calls.length,before+1);
  responses.push(async()=>{
    await app.db.query("UPDATE companies SET lifecycle='active' WHERE id=$1",[owner.company.id]);
    return Response.json(envelope({translation:'Changed access'}));
  });
  assert.equal((await owner.request(setup,'POST',message)).status,403,'rechecks access after provider call');
});
