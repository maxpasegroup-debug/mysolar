import {sharedBrain} from '../server/sia/brain.js';
import {speechInput} from '../server/sia/whisper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Virtual CEO uses the private helper and rechecks company reports', {
  skip: !process.env.TEST_DATABASE_URL, timeout: 90000
}, async t => {
  const app = await isolatedApp(t, {existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env, {
    SIA_ENABLED:'true', SIA_SETUP_CHAT_ENABLED:'true', SIA_PROVIDER:'ummukulsu',
    SIA_REQUESTS_PER_MINUTE:'30', UMMUKULSU_LOCAL_LLM:'true'
  });
  t.mock.getter(sharedBrain,'writerReady',()=>true);
  await app.start();
  const calls=[],audio=[];
  const codeReplies={en:'My role here is to answer solar questions.',ml:'സൗരോർജത്തെക്കുറിച്ച് ചോദിക്കാം.'};
  const welcome='Welcome back. What would you like to review?';
  t.mock.method(speechInput,'available',()=>true);
  t.mock.method(speechInput,'transcribe',async pcm=>{
    audio.push(pcm);
    return {text:'Review my quotations'};
  });
  const respond=t.mock.method(sharedBrain,'respond',async body=>{
    const request=JSON.parse(body);
    calls.push(request);
    if(request.mode==='select' || request.prompt==='Try a busy assistant')throw new Error('rate_limited');
    if(request.mode==='description')return {description:'Sun Energy supplies solar equipment in Ernakulam.'};
    const response = request.welcome ? {answer:welcome} :
      request.intent==='coding' ? {answer:codeReplies[request.language||'en']} :
      request.prompt==='Try an invalid citation' ? {answer:'A guess',factIds:['imaginary']} :
      request.intent==='setup' && request.evidence ? {answer:'Let’s continue.'} :
      request.prompt==='Review my team' ? {answer:'Here is your team overview.'} :
      request.facts.length ? {answer:'Here is the current report.',factIds:[request.facts[0].id]}
      : {answer:'Hi! How can I help?',followUp:'How can I get started?'};
    return {factIds:[],questionIds:[],...response};
  });
  const owner = app.client();
  await owner.register('ummukulsu-owner');
  await owner.createCompany('ummukulsu-company');
  const base = '/companies/current/sia';
  const status = await owner.request('/graphql', 'POST', {
    query:'query Read($path:String!){read(path:$path)}', variables:{path:base+'/status'}
  }, {'X-Company-ID':owner.company.id});
  assert.equal(status.status, 200);
  assert.equal(status.data.data.read.provider, 'ummukulsu');
  assert.equal(status.data.data.read.providerAvailable, true);
  assert.equal(status.data.data.read.savedChats, true);
  assert.doesNotMatch(JSON.stringify(status.data), /offline-fixture|https?:/);
  const ask = body => owner.request(base+'/messages', 'POST', {
    requestId:randomUUID(), tool:'business', input:{}, prompt:'Review sales', useProvider:true,
    ...(body.useProvider!==false && {expectedProvider:'ummukulsu'}), ...body
  });
  assert.equal((await ask({expectedProvider:'unsupported'})).status, 409);
  assert.equal((await ask({useProvider:false})).data.mode, 'rules');
  assert.equal(calls.length, 0);

  const conversationId = randomUUID();
  const question = {expectedProvider:'ummukulsu', requestId:conversationId, conversationId};
  assert.equal((await ask({requestId:conversationId,conversationId,useProvider:false})).status,400);
  assert.equal((await ask({...question,voiceMode:'yes'})).status,400);
  assert.equal((await ask({voiceMode:true})).status,400);
  assert.equal(calls.length,0);
  const answer = await ask(question);
  assert.equal(answer.status, 200);
  assert.equal(answer.data.reply.provider, 'ummukulsu');
  assert.equal(answer.data.reply.text, 'Here is the current report.');
  assert.doesNotMatch(JSON.stringify(answer.data),/private reasoning/);
  assert.deepEqual(answer.data.reply.facts.map(fact=>fact.id),[calls[0].facts[0].id]);
  const evidence=calls[0];
  assert.equal(evidence.mode,'company');
  assert.ok(evidence.facts.some(f=>f.kind==='sales'));
  assert.ok(evidence.facts.some(f=>f.kind==='daily'));
  assert.ok(evidence.facts.some(f=>f.kind==='team'));
  assert.ok(evidence.facts.every(f => !('href' in f) && !('report' in f)));
  assert.ok(answer.data.reply.facts[0].report.metrics.length);
  assert.equal((await ask(question)).data.mode, 'rules');
  assert.equal(calls.length, 1);
  const fallback = await ask({expectedProvider:'ummukulsu'});
  assert.equal(fallback.data.mode, 'rules');
  assert.equal(fallback.data.provider, null);
  assert.equal(calls.length, 2);

  const path = base+'/history/chats';
  const second = await ask({conversationId, prompt:'Review my team'});
  assert.equal(second.status,200);
  assert.equal(second.data.reply.text,'Here is your team overview.');
  assert.equal(second.data.reply.provider,'ummukulsu');
  const history = await owner.request(path+'?search=team');
  assert.equal(history.data.items.length,1);
  assert.equal(history.data.items[0].turns,2);
  assert.equal(history.data.items[0].title,'Review sales');
  const opened = await owner.request(path+'/'+conversationId);
  assert.deepEqual(opened.data.turns.map(turn=>turn.reply),[answer.data.reply,second.data.reply]);
  assert.deepEqual((await owner.request(path+'/latest')).data,opened.data);
  assert.equal((await owner.request(path+'/latest?before='+conversationId)).status,400);
  assert.equal(calls.length,3);
  const stored = await app.db.query('SELECT reply_sealed FROM sia_requests WHERE id=$1',[conversationId]);
  assert.ok(stored.rows[0].reply_sealed);
  assert.doesNotMatch(stored.rows[0].reply_sealed,/management report|ummukulsu/i);
  const another = app.client();
  await another.register('history-owner');
  await another.createCompany('history-company');
  assert.equal((await another.request(path+'/'+conversationId)).status,404);
  const empty={id:null,turns:[],more:false};
  assert.deepEqual((await another.request(path+'/latest')).data,empty);
  assert.equal((await another.request(base+'/history','DELETE',{confirm:true,conversationId})).status,404);
  for (let i=0;i<14;i++) {
    const turn=await ask({conversationId,prompt:'Question '+i});
    assert.equal(turn.status,200);
    assert.equal(turn.data.reply.provider,'ummukulsu');
  }
  assert.deepEqual(calls.at(-1).history,Array.from({length:6},(_,i)=>'Question '+(i+7)));
  const latest = (await owner.request(path+'/'+conversationId)).data;
  assert.equal(latest.more,true);
  assert.deepEqual((await owner.request(path+'/latest')).data,latest);
  assert.equal(latest.turns.length,15);
  const earlier = (await owner.request(path+'/'+conversationId+'?before='+latest.turns[0].id)).data;
  assert.equal(earlier.more,false);
  assert.deepEqual(earlier.turns.map(turn=>turn.id),[conversationId]);
  assert.equal(calls.length,17);
  await app.db.query("UPDATE sia_requests SET created_at=created_at-interval '31 days' WHERE conversation_id=$1",[conversationId]);
  assert.equal((await owner.request(path+'/'+conversationId)).status,404);
  assert.equal((await owner.request(path)).data.items.length,0);
  assert.deepEqual((await owner.request(path+'/latest')).data,empty);
  assert.equal((await owner.request(base+'/history')).data.total,2);
  await app.db.query("UPDATE sia_requests SET created_at=created_at+interval '31 days' WHERE conversation_id=$1",[conversationId]);
  const followup = await ask({conversationId,prompt:'how are you',expectedProvider:'ummukulsu',voiceMode:true});
  assert.equal(followup.data.reply.text,'Hi! How can I help?');
  const social=calls.at(-1);
  assert.equal(social.social,'wellbeing');
  assert.deepEqual(social.facts,[]);
  assert.deepEqual(social.history,[]);
  assert.equal((await owner.request(base+'/history','DELETE',{confirm:true,conversationId})).status,200);
  assert.equal((await owner.request(path+'/'+conversationId)).status,404);
  assert.equal((await ask({conversationId})).status,404);
  assert.equal((await owner.request(base+'/history')).data.total,2);

  const sentBeforeCoding = calls.length;
  const coding = randomUUID();
  const declined = await ask({conversationId:coding,requestId:coding,expectedProvider:'ummukulsu',
    prompt:'i need a python code for adding two numbers'});
  assert.equal(declined.status,200);
  assert.equal(declined.data.reply.text,codeReplies.en);
  assert.equal(declined.data.reply.provider,'ummukulsu');
  assert.equal(calls.at(-1).intent,'coding');
  const voice = await ask({conversationId:coding,voiceMode:true,voiceLanguage:'ml',
    prompt:'രണ്ട് സംഖ്യകൾ കൂട്ടാൻ പൈത്തൺ കോഡ് തരൂ'});
  assert.equal(voice.status,200);
  assert.equal(voice.data.reply.text,codeReplies.ml);
  assert.equal(calls.at(-1).live,true);
  assert.equal(calls.at(-1).language,'ml');
  assert.equal(calls.length,sentBeforeCoding+2);
  const saved = (await owner.request(path+'/'+coding)).data;
  assert.deepEqual(saved.turns.map(turn=>turn.reply),[declined.data.reply,voice.data.reply]);
  respond.mock.mockImplementationOnce(async body=>{
    calls.push(JSON.parse(body));
    return {answer:'```python\nprint(5+7)\n```',factIds:[],questionIds:[]};
  });
  const unexpected = await ask({conversationId:coding,prompt:'Show another example',expectedProvider:'ummukulsu'});
  assert.equal(unexpected.status,502);
  assert.equal(unexpected.data.reply,undefined);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/python|പൈത്തൺ/iu);
  assert.doesNotMatch(JSON.stringify((await owner.request(path+'/'+coding)).data),/print\(5/);

  const suggestion=randomUUID();
  respond.mock.mockImplementationOnce(async()=>({answer:'I saved the task.',factIds:[],questionIds:[],
    workspaceAction:{resource:'tasks',operation:'create',target:'Call Mira'}}));
  const draft=await ask({conversationId:suggestion,requestId:suggestion,expectedProvider:'ummukulsu',
    prompt:'Put a reminder on my plate for Call Mira'});
  assert.equal(draft.status,502);
  assert.equal(draft.data.reply,undefined);
  assert.doesNotMatch(JSON.stringify(draft.data),/I saved|Call Mira/);
  assert.equal((await owner.request(path+'/'+suggestion)).status,404);
  assert.equal((await owner.request('/companies/current/operations/list/tasks?search=Mira')).data.total,0);

  const setup = '/business/sia';
  const starting = app.client();
  await starting.register('new-founder');
  assert.equal((await starting.request(setup+'/status')).status,403);
  assert.equal((await starting.request(setup+'/welcome','POST',{})).status,403);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[starting.user.id]);
  assert.equal((await starting.request(setup+'/status')).data.savedChats,true);
  assert.equal((await owner.request(setup+'/status')).status,403);
  const greeting=await starting.request(setup+'/welcome','POST',{});
  assert.equal(greeting.status,200);
  assert.equal(greeting.data.answer,welcome);
  assert.equal(calls.at(-1).welcome,true);
  assert.ok(!calls.at(-1).prompt);
  assert.deepEqual(calls.at(-1).facts??[],[]);
  assert.deepEqual(calls.at(-1).history??[],[]);
  respond.mock.mockImplementationOnce(async()=>{throw new Error('rate_limited');});
  const busyGreeting=await starting.request(setup+'/welcome','POST',{});
  assert.equal(busyGreeting.status,429);
  assert.equal(busyGreeting.data.answer,undefined);
  const start = randomUUID();
  const message = {conversationId:start,requestId:start,expectedProvider:'ummukulsu',tool:'setup',input:{},prompt:'hii ummu',useProvider:true};
  const clip = {expectedProvider:'whisper',confirm:true,pcm:Buffer.alloc(32000,42).toString('base64')};
  const dictate = changes=>starting.request(setup+'/transcribe','POST',{...clip,...changes});
  assert.equal((await dictate({confirm:false})).status,403);
  assert.equal((await dictate({expectedProvider:'unsupported'})).status,403);
  assert.equal((await dictate({pcm:'not audio'})).status,400);
  assert.equal((await owner.request(setup+'/transcribe','POST',clip)).status,403);
  assert.equal(audio.length,0);
  assert.deepEqual((await dictate({})).data,{text:'Review my quotations'});
  assert.deepEqual((await owner.request(base+'/transcribe','POST',clip)).data,{text:'Review my quotations'});
  assert.equal(audio.length,2);
  assert.equal(audio[0].toString('base64'),clip.pcm);
  assert.equal((await starting.request(setup+'/history/chats')).data.items.length,0);
  const send = changes => starting.request(setup+'/messages','POST',{...message,...changes});
  assert.equal((await send({tool:'business'})).status,400);
  assert.equal((await send({input:{companyId:owner.company.id}})).status,400);
  const hello=await send({});
  assert.equal(hello.data.reply.text,'Hi! How can I help?');
  assert.equal(hello.data.reply.provider,'ummukulsu');
  assert.equal(hello.data.reply.followUp,'How can I get started?');
  assert.equal((await send({requestId:randomUUID(),prompt:'how are you'})).status,200);
  const latestCall=calls.at(-1);
  assert.deepEqual(latestCall.history,['hii ummu']);
  assert.equal(latestCall.prompt,'how are you');
  assert.equal(latestCall.social,'wellbeing');
  assert.deepEqual(latestCall.facts,[]);
  assert.equal((await starting.request(setup+'/history/chats/'+start)).data.turns.length,2);
  for (const [prompt,status,code,category] of [
    ['Try a busy assistant',429,'CHAT_BUSY','rate_limited'],
    ['Try an invalid citation',502,'CHAT_REPLY_INVALID','invalid_selection']
  ]) {
    const requestId=randomUUID();
    const failure=await send({requestId,prompt});
    assert.equal(failure.status,status);
    assert.equal(failure.data.error.code,code);
    assert.doesNotMatch(JSON.stringify(failure.data),/private upstream body|imaginary/i);
    const events=await app.db.query('SELECT event FROM sia_events WHERE request_id=$1',[requestId]);
    assert.ok(events.rows.some(row=>row.event==='chat_failure_'+category));
  }
  const continued=await send({requestId:randomUUID(),prompt:'Continue my setup'});
  assert.equal(continued.data.reply.text,'Let’s continue.');
  assert.equal(calls.at(-1).intent,'setup');
  assert.equal(JSON.parse(calls.at(-1).evidence).companyCreated,false);
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/Try a busy assistant|Try an invalid citation/);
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
  assert.equal(setupDecline.data.reply.text,codeReplies.en);
  assert.equal(calls.length,sentBeforeSetupCode+1);
  const listing={name:'Sun Energy',businessPreset:'dealer',district:'Ernakulam',language:'en',services:[],areas:[],confirm:true};
  const describe=(user,changes)=>user.request(setup+'/description','POST',{...listing,...changes});
  assert.equal((await describe(owner)).status,403);
  assert.equal((await describe(starting,{confirm:false})).status,400);
  assert.equal((await describe(starting,{address:'Private street'})).status,400);
  assert.equal((await describe(starting,{services:['not_a_service']})).status,400);
  assert.equal(calls.length,sentBeforeSetupCode+1);
  const generated=await describe(starting);
  assert.equal(generated.status,200);
  assert.equal(generated.data.description,'Sun Energy supplies solar equipment in Ernakulam.');
  assert.equal(calls.length,sentBeforeSetupCode+2);
  if(process.env.UMMUKULSU_WRITER_TEST==='1'){
    await t.test('the local writer drafts owner listings in each setup language',async()=>{
      respond.mock.restore();
      sharedBrain.start();
      t.after(()=>sharedBrain.close());
      const name='A&B Solar (Pvt.) Ltd.';
      const areas=Array.from({length:140},(_,i)=>'Town '+i);
      for(const [language,businessPreset,script] of [['en','dealer',/solar/i],['ml','installer',/[ഀ-ൿ]/],['ta','both',/[஀-௿]/]]){
        const selected=language==='en'?{}:{areas,services:['solar_panels','inverters','maintenance']};
        const result=await describe(starting,{language,name,businessPreset,...selected});
        assert.equal(result.status,200);
        const draft=result.data.description;
        const firstLine=draft.split('\n')[0];
        const start=name+' (Ernakulam) ';
        assert.ok(firstLine.startsWith(start));
        assert.match(firstLine.slice(start.length),script);
        assert.ok(draft.length<=500);
        if(selected.areas){
          assert.match(draft.split('\n')[1],/^[^·]+· [^,]+, [^,]+, [^,]+$/);
          assert.match(draft,/Town 0, Town 1, Town 2$/);
        }else assert.equal(draft,firstLine);
      }
      const longAreas=['A','B','C'].map(letter=>letter.repeat(100));
      const large=await describe(starting,{name:'🌞'.repeat(50),district:'D'.repeat(100),
        businessPreset:'distributor',areas:longAreas});
      assert.equal(large.status,200);
      assert.ok(large.data.description.length<=500);
      assert.ok(large.data.description.endsWith(longAreas.slice(0,2).join(', ')));
    });
  }
  assert.equal((await starting.request('/auth/setup-draft')).data.draft,null);
});
