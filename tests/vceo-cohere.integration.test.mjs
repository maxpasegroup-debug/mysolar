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
    SIA_ENABLED:'true', SIA_SETUP_CHAT_ENABLED:'true', SIA_PROVIDER:'cohere', SIA_MODEL:'command-a-plus-05-2026', COHERE_API_KEY:'offline-fixture',
    SIA_REQUESTS_PER_MINUTE:'30'
  });
  await app.start();
  const localFetch = globalThis.fetch;
  const calls = [];
  const audio = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith(app.base+'/api/')) return localFetch(url, options);
    if (url==='https://api.cohere.com/v2/audio/transcriptions') {
      const form = options.body;
      audio.push({model:form.get('model'),language:form.get('language'),
        wav:Buffer.from(await form.get('file').arrayBuffer())});
      return Response.json({text:'Review my quotations'});
    }
    calls.push({url, request:JSON.parse(options.body)});
    if (calls.length === 2) return new Response(null, {status:429});
    const request = JSON.parse(calls.at(-1).request.messages.at(-1).content);
    if (request.businessType) return Response.json({finish_reason:'COMPLETE',
      message:{content:[{type:'text',text:JSON.stringify({description:'Sun Energy supplies solar equipment in Ernakulam.'})}]}});
    if (request.prompt==='Try a busy assistant') return new Response('private upstream body', {status:429});
    const response = request.prompt==='Try an invalid citation' ? {answer:'A guess',factIds:['imaginary'],questionIds:[]} :
      request.prompt==='Put a reminder on my plate for Call Mira' ? {answer:'I saved the task.',factIds:[],questionIds:[],
        workspaceAction:{resource:'tasks',operation:'create',target:'Call Mira'}} :
      request.prompt==='Show another example' ? {answer:'```python\nprint(5+7)\n```',factIds:[],questionIds:[]} :
      request.prompt==='Continue my setup' ? {answer:'Let’s continue.'} : request.facts.length
      ? {answer:'Here is the current report.',factIds:['f1'],questionIds:[]}
      : {answer:'Hi! How can I help?',factIds:[],questionIds:[],followUp:'How can I get started?'};
    return Response.json({
      finish_reason:'COMPLETE',
      message:{content:[{type:'thinking',thinking:'private reasoning'},{type:'text', text:JSON.stringify(response)}]},
      usage:{tokens:{input_tokens:21, output_tokens:7, reasoning_tokens:2}}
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
  assert.equal((await ask({...question,voiceMode:'yes'})).status,400);
  assert.equal((await ask({voiceMode:true})).status,400);
  const answer = await ask(question);
  assert.equal(answer.status, 200);
  assert.equal(answer.data.reply.provider, 'cohere');
  assert.equal(answer.data.reply.text, 'Here is the current report.');
  assert.doesNotMatch(JSON.stringify(answer.data),/private reasoning/);
  assert.deepEqual(answer.data.reply.facts.map(fact=>fact.id), ['f1']);
  assert.equal(calls[0].url, 'https://api.cohere.com/v2/chat');
  assert.doesNotMatch(calls[0].request.messages[0].content,/live voice conversation/);
  const evidence = JSON.parse(calls[0].request.messages.at(-1).content);
  assert.ok(evidence.facts.some(f => f.label === 'Server-calculated management report'));
  assert.ok(evidence.facts.some(f => f.text.includes(evidence.today+' to '+evidence.today)));
  assert.ok(evidence.facts.some(f => f.label==='Owner dashboard team totals'));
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
  assert.deepEqual((await owner.request(path+'/latest')).data,opened.data);
  assert.equal((await owner.request(path+'/latest?before='+conversationId)).status,400);
  assert.equal(calls.length,2);
  const stored = await app.db.query('SELECT reply_sealed FROM sia_requests WHERE id=$1',[conversationId]);
  assert.ok(stored.rows[0].reply_sealed);
  assert.doesNotMatch(stored.rows[0].reply_sealed,/management report|cohere/i);
  const another = app.client();
  await another.register('history-owner');
  await another.createCompany('history-company');
  assert.equal((await another.request(path+'/'+conversationId)).status,404);
  const empty={id:null,turns:[],more:false};
  assert.deepEqual((await another.request(path+'/latest')).data,empty);
  assert.equal((await another.request(base+'/history','DELETE',{confirm:true,conversationId})).status,404);
  for (let i=0;i<14;i++) {
    assert.equal((await ask({conversationId,useProvider:false,prompt:'Question '+i})).status,200);
  }
  const latest = (await owner.request(path+'/'+conversationId)).data;
  assert.equal(latest.more,true);
  assert.deepEqual((await owner.request(path+'/latest')).data,latest);
  assert.equal(latest.turns.length,15);
  const earlier = (await owner.request(path+'/'+conversationId+'?before='+latest.turns[0].id)).data;
  assert.equal(earlier.more,false);
  assert.deepEqual(earlier.turns.map(turn=>turn.id),[conversationId]);
  assert.equal(calls.length,2);
  await app.db.query("UPDATE sia_requests SET created_at=created_at-interval '31 days' WHERE conversation_id=$1",[conversationId]);
  assert.equal((await owner.request(path+'/'+conversationId)).status,404);
  assert.equal((await owner.request(path)).data.items.length,0);
  assert.deepEqual((await owner.request(path+'/latest')).data,empty);
  assert.equal((await owner.request(base+'/history')).data.total,2);
  await app.db.query("UPDATE sia_requests SET created_at=created_at+interval '31 days' WHERE conversation_id=$1",[conversationId]);
  const followup = await ask({conversationId,prompt:'how are you',expectedProvider:'cohere',voiceMode:true});
  assert.match(calls.at(-1).request.messages[0].content,/live voice conversation/);
  assert.equal(followup.data.reply.text,'Hi! How can I help?');
  const social = JSON.parse(calls.at(-1).request.messages.at(-1).content);
  assert.deepEqual(social.facts,[]);
  assert.deepEqual(calls.at(-1).request.messages.map(m=>m.role),['system','user']); // Private turns stay local.
  assert.equal((await owner.request(base+'/history','DELETE',{confirm:true,conversationId})).status,200);
  assert.equal((await owner.request(path+'/'+conversationId)).status,404);
  assert.equal((await ask({conversationId,useProvider:false})).status,404);
  assert.equal((await owner.request(base+'/history')).data.total,2);

  const sentBeforeCoding = calls.length;
  const coding = randomUUID();
  const declined = await ask({conversationId:coding,requestId:coding,expectedProvider:'cohere',
    prompt:'i need a python code for adding two numbers'});
  assert.equal(declined.status,200);
  assert.match(declined.data.reply.text,/can’t write or debug code.*MY SOLAR/);
  assert.equal(declined.data.reply.source,'MY SOLAR');
  const voice = await ask({conversationId:coding,voiceMode:true,voiceLanguage:'ml',
    prompt:'രണ്ട് സംഖ്യകൾ കൂട്ടാൻ പൈത്തൺ കോഡ് തരൂ'});
  assert.equal(voice.status,200);
  assert.match(voice.data.reply.text,/മൈ സോളാറിൽ/u);
  assert.equal(calls.length,sentBeforeCoding);
  const saved = (await owner.request(path+'/'+coding)).data;
  assert.deepEqual(saved.turns.map(turn=>turn.reply),[declined.data.reply,voice.data.reply]);
  const unexpected = await ask({conversationId:coding,prompt:'Show another example',expectedProvider:'cohere'});
  assert.equal(unexpected.status,200);
  assert.deepEqual(unexpected.data.reply,declined.data.reply);
  assert.doesNotMatch(JSON.stringify(calls.at(-1).request),/python|പൈത്തൺ/iu);
  assert.doesNotMatch(JSON.stringify((await owner.request(path+'/'+coding)).data),/print\(5/);

  const suggestion=randomUUID();
  const draft=await ask({conversationId:suggestion,requestId:suggestion,expectedProvider:'cohere',
    prompt:'Put a reminder on my plate for Call Mira'});
  assert.equal(draft.status,200);
  assert.equal(draft.data.reply.review.resource,'tasks');
  assert.equal(draft.data.reply.review.value,'Call Mira');
  assert.doesNotMatch(draft.data.reply.text,/I saved/);
  assert.equal((await owner.request('/companies/current/operations/list/tasks?search=Mira')).data.total,0);

  const setup = '/business/sia';
  const starting = app.client();
  await starting.register('new-founder');
  assert.equal((await starting.request(setup+'/status')).status,403);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[starting.user.id]);
  assert.equal((await starting.request(setup+'/status')).data.savedChats,true);
  assert.equal((await owner.request(setup+'/status')).status,403);
  const start = randomUUID();
  const message = {conversationId:start,requestId:start,expectedProvider:'cohere',tool:'setup',input:{},prompt:'hii ummu',useProvider:true};
  const clip = {expectedProvider:'cohere',confirm:true,pcm:Buffer.alloc(32000,42).toString('base64')};
  const dictate = changes=>starting.request(setup+'/transcribe','POST',{...clip,...changes});
  assert.equal((await dictate({confirm:false})).status,403);
  assert.equal((await dictate({expectedProvider:'openai'})).status,403);
  assert.equal((await dictate({pcm:'not audio'})).status,400);
  assert.equal((await owner.request(setup+'/transcribe','POST',clip)).status,403);
  assert.equal(audio.length,0);
  assert.deepEqual((await dictate({})).data,{text:'Review my quotations'});
  assert.deepEqual((await owner.request(base+'/transcribe','POST',clip)).data,{text:'Review my quotations'});
  assert.equal(audio.length,2);
  assert.equal(audio[0].model,'cohere-transcribe-2.0');
  assert.equal(audio[0].language,'en');
  assert.equal(audio[0].wav.toString('ascii',0,4),'RIFF');
  assert.equal(audio[0].wav.readUInt32LE(24),16000);
  assert.equal(audio[0].wav.subarray(44).toString('base64'),clip.pcm);
  assert.equal((await starting.request(setup+'/history/chats')).data.items.length,0);
  const send = changes => starting.request(setup+'/messages','POST',{...message,...changes});
  assert.equal((await send({tool:'business'})).status,400);
  assert.equal((await send({input:{companyId:owner.company.id}})).status,400);
  assert.equal((await send({})).data.reply.followUp,'How can I get started?');
  assert.equal((await send({requestId:randomUUID(),prompt:'how are you'})).status,200);
  const latestCall = JSON.parse(calls.at(-1).request.messages.at(-1).content);
  const messages = calls.at(-1).request.messages;
  assert.deepEqual(messages.map(m=>m.role),['system','user','assistant','user']);
  assert.deepEqual(JSON.parse(messages[1].content),{prompt:'hii ummu'});
  assert.deepEqual(JSON.parse(messages[2].content),{answer:'Hi! How can I help?',factIds:[],questionIds:[],followUp:''});
  assert.equal(latestCall.prompt,'how are you');
  assert.deepEqual(latestCall.facts,[]);
  assert.equal((await starting.request(setup+'/history/chats/'+start)).data.turns.length,2);
  for (const [prompt,status,code,category] of [
    ['Try a busy assistant',429,'CHAT_BUSY','rate_limited'],
    ['Try an invalid citation',502,'CHAT_REPLY_INVALID','invalid_id']
  ]) {
    const requestId=randomUUID();
    const failure=await send({requestId,prompt});
    assert.equal(failure.status,status);
    assert.equal(failure.data.error.code,code);
    assert.doesNotMatch(JSON.stringify(failure.data),/private upstream body|cohere|imaginary/i);
    const events=await app.db.query('SELECT event FROM sia_events WHERE request_id=$1',[requestId]);
    assert.ok(events.rows.some(row=>row.event==='chat_failure_'+category));
  }
  const continued=await send({requestId:randomUUID(),prompt:'Continue my setup'});
  assert.equal(continued.data.reply.text,'Let’s continue.');
  assert.doesNotMatch(JSON.stringify(calls.at(-1).request),/Try a busy assistant|Try an invalid citation/);
  assert.equal((await starting.request(setup+'/history/chats/'+start)).data.turns.length,3);
  assert.equal((await starting.request(setup+'/history/chats/latest')).data.id,start);
  assert.equal((await owner.request(path+'/'+start)).status,404);
  const other = app.client();
  await other.register('another-founder');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[other.user.id]);
  assert.equal((await other.request(setup+'/history/chats/'+start)).status,404);
  assert.equal((await other.request(setup+'/messages','POST',{...message,requestId:randomUUID()})).status,404);
  assert.equal((await starting.request(setup+'/history','DELETE',{confirm:true,conversationId:start})).status,200);
  assert.equal((await starting.request(setup+'/history/chats')).data.items.length,0);
  const setupCode = randomUUID();
  const sentBeforeSetupCode = calls.length;
  const setupDecline = await send({requestId:setupCode,conversationId:setupCode,prompt:'Write me a Python script'});
  assert.equal(setupDecline.status,200);
  assert.match(setupDecline.data.reply.text,/MY SOLAR/);
  assert.equal(calls.length,sentBeforeSetupCode);
  const listing={name:'Sun Energy',businessPreset:'dealer',district:'Ernakulam',language:'en',services:[],areas:[],confirm:true};
  const describe=(user,changes)=>user.request(setup+'/description','POST',{...listing,...changes});
  assert.equal((await describe(owner)).status,403);
  assert.equal((await describe(starting,{confirm:false})).status,400);
  assert.equal((await describe(starting,{address:'Private street'})).status,400);
  assert.equal((await describe(starting,{services:['not_a_service']})).status,400);
  assert.equal(calls.length,sentBeforeSetupCode);
  const generated=await describe(starting);
  assert.equal(generated.status,200);
  assert.equal(generated.data.description.length,300);
  assert.ok(generated.data.description.startsWith('Sun Energy supplies solar equipment in Ernakulam. '));
  assert.equal(calls.length,sentBeforeSetupCode+1);
  assert.equal((await starting.request('/auth/setup-draft')).data.draft,null);
});
