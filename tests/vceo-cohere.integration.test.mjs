import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Virtual CEO sends a consented question to the named provider and rechecks company reports', {
  skip: !process.env.TEST_DATABASE_URL, timeout: 90000
}, async t => {
  const app = await isolatedApp(t, {existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env, {
    SIA_ENABLED:'true', SIA_PROVIDER:'cohere', SIA_MODEL:'command-a-03-2025', COHERE_API_KEY:'offline-fixture',
    SIA_REQUESTS_PER_MINUTE:'30'
  });
  await app.start();
  const localFetch = globalThis.fetch;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith(app.base+'/api/')) return localFetch(url, options);
    calls.push({url, request:JSON.parse(options.body)});
    if (calls.length > 1) return new Response(null, {status:429});
    return Response.json({
      finish_reason:'COMPLETE',
      message:{content:[{type:'text', text:JSON.stringify({factIds:['f1'], questionIds:[]})}]},
      usage:{tokens:{input_tokens:21, output_tokens:7}}
    });
  });
  const owner = app.client();
  await owner.register('cohere-owner');
  await owner.createCompany('cohere-company');
  const base = '/companies/current/sia';
  const status = await owner.request('/graphql', 'POST', {
    query:'query Read($path:String!){read(path:$path)}', variables:{path:base+'/status'}
  }, {'X-Company-ID':owner.company.id});
  assert.equal(status.status, 200);
  assert.equal(status.data.data.read.provider, 'cohere');
  assert.equal(status.data.data.read.providerAvailable, true);
  assert.equal(status.data.data.read.savedChats, true);
  assert.doesNotMatch(JSON.stringify(status.data), /offline-fixture|api\.cohere\.com/);
  const ask = body => owner.request(base+'/messages', 'POST', {
    requestId:randomUUID(), tool:'business', input:{}, prompt:'Review sales', useProvider:true, ...body
  });
  assert.equal((await ask({expectedProvider:'openai'})).status, 409);
  assert.equal((await ask({useProvider:false})).data.mode, 'rules');
  assert.equal(calls.length, 0);

  const conversationId = randomUUID();
  const question = {expectedProvider:'cohere', requestId:conversationId, conversationId};
  const answer = await ask(question);
  assert.equal(answer.status, 200);
  assert.equal(answer.data.reply.provider, 'cohere');
  assert.deepEqual(answer.data.reply.facts.map(fact=>fact.id), ['f1']);
  assert.equal(calls[0].url, 'https://api.cohere.com/v2/chat');
  const evidence = JSON.parse(calls[0].request.messages[1].content);
  assert.ok(evidence.facts.some(f => f.label === 'Server-calculated management report'));
  assert.ok(evidence.facts.every(f => !('href' in f) && !('report' in f)));
  assert.ok(answer.data.reply.facts[0].report.metrics.length);
  assert.equal((await ask(question)).data.mode, 'rules');
  assert.equal(calls.length, 1);
  const fallback = await ask({expectedProvider:'cohere'});
  assert.equal(fallback.data.mode, 'rules');
  assert.equal(fallback.data.provider, null);
  assert.equal(calls.length, 2);

  const path = base+'/history/chats';
  const second = await ask({conversationId, useProvider:false, prompt:'Review my team'});
  assert.equal(second.status,200);
  assert.match(second.data.reply.text,/Team/);
  const history = await owner.request(path+'?search=team');
  assert.equal(history.data.items.length,1);
  assert.equal(history.data.items[0].turns,2);
  assert.equal(history.data.items[0].title,'Review sales');
  const opened = await owner.request(path+'/'+conversationId);
  assert.deepEqual(opened.data.turns.map(turn=>turn.reply),[answer.data.reply,second.data.reply]);
  assert.equal(calls.length,2);
  const stored = await app.db.query('SELECT reply_sealed FROM sia_requests WHERE id=$1',[conversationId]);
  assert.ok(stored.rows[0].reply_sealed);
  assert.doesNotMatch(stored.rows[0].reply_sealed,/management report|cohere/i);
  const another = app.client();
  await another.register('history-owner');
  await another.createCompany('history-company');
  assert.equal((await another.request(path+'/'+conversationId)).status,404);
  assert.equal((await another.request(base+'/history','DELETE',{confirm:true,conversationId})).status,404);
  for (let i=0;i<14;i++) {
    assert.equal((await ask({conversationId,useProvider:false,prompt:'Question '+i})).status,200);
  }
  const latest = (await owner.request(path+'/'+conversationId)).data;
  assert.equal(latest.more,true);
  assert.equal(latest.turns.length,15);
  const earlier = (await owner.request(path+'/'+conversationId+'?before='+latest.turns[0].id)).data;
  assert.equal(earlier.more,false);
  assert.deepEqual(earlier.turns.map(turn=>turn.id),[conversationId]);
  assert.equal(calls.length,2);
  await app.db.query("UPDATE sia_requests SET created_at=now()-interval '31 days' WHERE conversation_id=$1",[conversationId]);
  assert.equal((await owner.request(path+'/'+conversationId)).status,404);
  assert.equal((await owner.request(path)).data.items.length,0);
  assert.equal((await owner.request(base+'/history')).data.total,2);
  await app.db.query("UPDATE sia_requests SET created_at=now() WHERE conversation_id=$1",[conversationId]);
  assert.equal((await owner.request(base+'/history','DELETE',{confirm:true,conversationId})).status,200);
  assert.equal((await owner.request(path+'/'+conversationId)).status,404);
  assert.equal((await ask({conversationId,useProvider:false})).status,404);
  assert.equal((await owner.request(base+'/history')).data.total,2);
});
