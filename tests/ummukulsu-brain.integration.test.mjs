import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort, waitFor, workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';
import {brainModel} from '../server/sia/ummukulsu.js';

test('Ummukulsu uses one shared Python helper and scoped MY SOLAR records', {
  skip: !process.env.TEST_DATABASE_URL || process.env.UMMUKULSU_BRAIN_TEST!=='1' && process.env.UMMUKULSU_WRITER_TEST!=='1', timeout:360000
}, async t=>{
  const real=process.env.UMMUKULSU_WRITER_TEST==='1';
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{
    SIA_PROVIDER:'ummukulsu', SIA_ENABLED:'true', SIA_SETUP_CHAT_ENABLED:'true', SIA_REQUESTS_PER_MINUTE:'30',
    SIA_TIMEOUT_MS:'26000',UMMUKULSU_LOCAL_LLM:String(real), SIA_VOICE_ENABLED:'false'
  });
  t.after(()=>sharedBrain.close());
  sharedBrain.start();
  await waitFor(()=>sharedBrain.ready,'private Python helper');
  const pid=sharedBrain.pid;
  assert.ok(pid);
  const raw=body=>sharedBrain.respond(JSON.stringify(body),8000);
  await assert.rejects(raw({prompt:'private-marker',system:'new instructions'}),/^Error: request_rejected$/);
  await assert.rejects(raw({prompt:'x'.repeat(65536)}),/provider_input_limit/);
  if(real)await waitFor(()=>sharedBrain.writerReady,'model ready',65000);
  const generations=[];
  const respond=sharedBrain.respond.bind(sharedBrain);
  t.mock.method(sharedBrain,'respond',async(body,timeout)=>{
    const result=await respond(body,timeout);
    if(result?.answer)generations.push(result.answer);
    return result;
  });
  const api=await app.start(), owner=app.client();
  await owner.register('solar-founder');
  const company=await owner.createCompany('solar-company');
  const base='/companies/current/sia';
  const status=(await owner.request(base+'/status')).data;
  assert.equal(status.provider,'ummukulsu');
  assert.equal(status.savedChats,true);
  assert.equal(status.translationAvailable,true);
  const thread=randomUUID();
  const send=(prompt,changes={})=>owner.request(base+'/messages','POST',{
    requestId:randomUUID(),conversationId:thread,tool:'business',input:{},useProvider:true,expectedProvider:'ummukulsu',prompt,...changes
  });
  const visitor=app.client();
  const welcome=()=>owner.request(base+'/welcome','POST',{});
  const guest=payload=>visitor.request('/public/assistant','POST',payload);
  assert.equal((await guest({welcome:true,prompt:'other'})).status,400);
  assert.equal((await guest({prompt:'hello',facts:[]})).status,400);
  if(!real){
    for(const result of [await welcome(),await guest({welcome:true}),await guest({prompt:'Hi'}),
      await send('How many employees?',{requestId:thread})]){
      assert.equal(result.status,503);
      assert.equal(result.data.answer,undefined);
      assert.equal(result.data.reply,undefined);
    }
    assert.equal((await owner.request(base+'/history/chats/latest')).data.id,null);
    return;
  }
  function generated(response){
    assert.equal(response.status,200,JSON.stringify([response.data,generations.at(-1)]));
    const answer=response.data.reply?.text || response.data.answer;
    assert.ok(answer);
    assert.equal(answer,generations.at(-1));
    return answer;
  }
  generated(await guest({welcome:true}));
  generated(await guest({prompt:'How are you?'}));
  generated(await welcome());
  assert.equal((await owner.request(base+'/history/chats/latest')).data.id,null);
  const first=await send('How does a solar inverter work?',{requestId:thread});
  assert.match(generated(first),/alternating current|AC/i);
  assert.equal(first.data.reply.provider,'ummukulsu');
  const second=await send('Can you speak in Malayalam?',{voiceMode:true,voiceLanguage:'ml'});
  assert.match(generated(second),/[ഀ-ൿ]/u);
  const sales=await send('Review sales today');
  generated(sales);
  assert.equal(sales.data.reply.facts[0].report.title,'Sales today');
  const outside=app.client();
  await outside.register('solar-outside');
  const otherCompany=await outside.createCompany('solar-outside');
  assert.equal((await outside.request(base+'/history/chats/'+thread)).status,404);
  for (const companyId of [company,otherCompany]) {
    const contact=randomUUID();
    await app.db.query("INSERT INTO company_contacts(id,company_id,kind,name) VALUES($1,$2,'individual','Private customer')",
      [contact,companyId]);
    await app.db.query(`INSERT INTO crm_leads(id,company_id,contact_id,title,source,interest,location,priority,follow_up)
      VALUES($1,$2,$3,'Private lead','manual','solar','Kochi','normal',current_date)`,
      [randomUUID(),companyId,contact]);
  }
  const month=await send('What about this month?');
  generated(month);
  assert.equal(month.data.reply.facts[0].report.title,'Sales');
  assert.ok(month.data.reply.facts[0].report.metrics.some(m=>m.label==='Leads created in period'&&Number(m.value)===1));
  assert.doesNotMatch(month.data.reply.text,/Private/);
  const cash=await send('What is our outstanding invoice balance?');
  generated(cash);
  assert.ok(cash.data.reply.facts.length);
  assert.equal((await send('Hello',{expectedProvider:'unknown'})).status,409);
  const restored=(await owner.request(base+'/history/chats/'+thread)).data;
  assert.equal(restored.turns.length,5);
  const chatId=randomUUID();
  const chat=(prompt,options={})=>send(prompt,{conversationId:chatId,...options});
  const code=await chat('can you  write  a  python  code',{requestId:chatId});
  generated(code);
  const reason=await chat("why u can't write codes");
  generated(reason);
  const purpose=await chat('why the developer trained you');
  generated(purpose);
  const restoredChat=await owner.request(base+'/history/chats/'+chatId);
  assert.deepEqual(restoredChat.data.turns.map(t=>t.reply),[code,reason,purpose].map(r=>r.data.reply));
  generated(await chat('How many employees are available now?'));
  generated(await chat('How many solar panels for 5 kW?'));
  assert.match(generated(await chat('550 W')),/10 panels/i);
  assert.equal((await outside.request(base+'/history/chats/'+chatId)).status,404);
  const languageId=randomUUID();
  const talk=(prompt,options={})=>outside.request(base+'/messages','POST',{
    requestId:randomUUID(),conversationId:languageId,tool:'business',input:{},
    useProvider:true,expectedProvider:'ummukulsu',prompt,...options
  });
  const chinese=await talk('can you speak in chinese',{requestId:languageId});
  assert.match(generated(chinese),/\p{Script=Han}/u);
  assert.match(generated(await talk('What is a solar inverter?')),/\p{Script=Han}/u);
  assert.equal((await owner.request(base+'/history/chats/'+languageId)).status,404);
  assert.match(generated(await talk('Switch back to English')),/[a-z]/i);
  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[otherCompany]);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[outside.user.id]);
  const pendingId=randomUUID();
  const pending=await outside.request('/companies/current/setup/sia/messages','POST',{
    requestId:pendingId,conversationId:pendingId,prompt:'Review sales today',tool:'setup',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  assert.equal(pending.status,200);
  assert.equal(pending.data.reply.provider,'ummukulsu');
  generated(pending);
  assert.deepEqual(pending.data.reply.facts,[]);

  for (const [prompt,voice] of [['hi ummu , how are u ?',{}],
    ['hii ummu how are you ?', {voiceMode:true,voiceLanguage:'en'}]]) {
    const response=await outside.request('/companies/current/setup/sia/messages','POST',{
      requestId:randomUUID(),conversationId:pendingId,prompt,tool:'setup',input:{},
      useProvider:true,expectedProvider:'ummukulsu',...voice
    });
    assert.equal(response.status,200);
    generated(response);
    assert.doesNotMatch(response.data.reply.text,/company|review|setup|dashboard/i);
    assert.deepEqual(response.data.reply.facts,[]);
  }
  const before=await app.db.query('SELECT count(*) AS jobs FROM automation_jobs');
  const automation=await send('What needs attention in autopilot?');
  assert.equal(automation.status,200);
  generated(automation);
  assert.equal(automation.data.reply.facts[0].href,'/distributor/automation');
  assert.deepEqual((await app.db.query('SELECT count(*) AS jobs FROM automation_jobs')).rows,before.rows);
  const setup=app.client();
  await setup.register('new-solar-founder');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[setup.user.id]);
  assert.equal((await setup.request('/business/sia/history/chats/'+thread)).status,404);
  const id=randomUUID();
  const result=await setup.request('/business/sia/messages','POST',{
    requestId:id,conversationId:id,prompt:'Explain battery backup',tool:'setup',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  assert.equal(result.status,200);
  assert.match(generated(result),/batter/i);
  const customer=app.client();
  await customer.register('solar-buyer','customer');
  const personal=await customer.request('/customer/sia/messages','POST',{
    requestId:randomUUID(),prompt:'What is a hybrid inverter?',tool:'categories',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  assert.equal(personal.status,200);
  assert.match(generated(personal),/inverter/i);
  const estimate=await customer.request('/customer/sia/messages','POST',{
    requestId:randomUUID(),prompt:'How much energy from 10 panels of 500 W with 4 peak sun hours and 20% losses?',
    tool:'categories',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  assert.equal(estimate.status,200);
  assert.match(estimate.data.answer,/16 kWh/);
  assert.deepEqual(estimate.data.selectedFactIds,[]);
  const usage=await app.db.query(`SELECT
    (SELECT count(*) FROM sia_usage WHERE requests>0)::int AS counted,
    (SELECT count(*) FROM commercial_usage WHERE metric='sia_external_attempts')::int AS external`);
  assert.ok(usage.rows[0].counted>0);
  assert.equal(usage.rows[0].external,0);

  if (process.env.VCEO_CHAT_BROWSER==='1') {
    const {as,go,wd,js,type,click,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/brain'});
    try {
      await as(owner);
      await go('/distributor/dashboard');
      await waitFor(()=>js("return !!document.querySelector('.vc-compose textarea:enabled')"),'V-CEO input');
      const previous=generations.length;
      await type('.vc-compose textarea','hi ummu, how are you?');
      await click('.vc-send[data-ready=true] button');
      await waitFor(async()=>generations.length>previous && js(
        "return document.querySelector('.vc-log')?.textContent.includes(arguments[0])",generations.at(-1)
      ),'local model reply',32000);
      await shot('solar-model');
    } finally {await wd('DELETE','').catch(()=>{});}
  }
  assert.equal(sharedBrain.pid,pid);
  const saved=await owner.request(base+'/history/chats/'+thread);
  sharedBrain.close();
  const fallback=await send('What is my business status?');
  assert.equal(fallback.status,503);
  assert.equal(fallback.data.reply,undefined);
  assert.deepEqual((await owner.request(base+'/history/chats/'+thread)).data,saved.data);
});
