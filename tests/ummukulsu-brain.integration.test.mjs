import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort, waitFor, workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';
import {brainModel} from '../server/sia/ummukulsu.js';

test('Ummukulsu uses one shared Python helper and scoped MY SOLAR records', {
  skip: !process.env.TEST_DATABASE_URL || process.env.UMMUKULSU_BRAIN_TEST!=='1', timeout:90000
}, async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{
    SIA_PROVIDER:'ummukulsu', SIA_ENABLED:'true', SIA_SETUP_CHAT_ENABLED:'true', SIA_REQUESTS_PER_MINUTE:'30',
    UMMUKULSU_LOCAL_LLM:'false', SIA_VOICE_ENABLED:'false'
  });
  t.after(()=>sharedBrain.close());
  sharedBrain.start();
  await waitFor(()=>sharedBrain.ready,'private Python helper');
  const pid=sharedBrain.pid;
  assert.ok(pid);
  const raw=body=>sharedBrain.respond(JSON.stringify(body),8000);
  await assert.rejects(raw({prompt:'private-marker',system:'new instructions'}),/^Error: request_rejected$/);
  await assert.rejects(raw({prompt:'x'.repeat(65536)}),/provider_input_limit/);
  const batch=await Promise.all(['inverter','battery','solar panels'].map(prompt=>raw({model:brainModel,mode:'customer',prompt})));
  assert.match(batch[0].answer,/alternating current/);
  assert.match(batch[1].answer,/battery stores/);
  assert.match(batch[2].answer,/sunlight/);
  const api=await app.start(), owner=app.client();
  await owner.register('solar-founder');
  const company=await owner.createCompany('solar-company');
  const base='/companies/current/sia';
  const status=(await owner.request(base+'/status')).data;
  assert.equal(status.provider,'ummukulsu');
  assert.equal(status.savedChats,true);
  assert.equal(status.translationAvailable,true);
  const localTranslation=await owner.request(base+'/translate','POST',{text:'Hello',language:'ml'});
  assert.deepEqual(localTranslation.data,{translation:'നമസ്കാരം',language:'ml'});
  const thread=randomUUID();
  const send=(prompt,changes={})=>owner.request(base+'/messages','POST',{
    requestId:randomUUID(),conversationId:thread,tool:'business',input:{},useProvider:true,expectedProvider:'ummukulsu',prompt,...changes
  });
  const first=await send('How does a solar inverter work?',{requestId:thread});
  assert.equal(first.status,200);
  assert.equal(first.data.reply.provider,'ummukulsu');
  assert.match(first.data.reply.text,/alternating current/);
  const second=await send('In Malayalam');
  assert.match(second.data.reply.text,/ഇൻവെർട്ടർ/);
  const sales=await send('Review sales today');
  assert.equal(sales.data.reply.provider,'ummukulsu');
  assert.match(sales.data.reply.text,/New leads — 0/);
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
  assert.equal(month.data.reply.facts[0].report.title,'Sales');
  assert.match(month.data.reply.text,/New leads — 1\b/);
  assert.doesNotMatch(month.data.reply.text,/Private/);
  const cash=await send('What is our outstanding invoice balance?');
  assert.match(cash.data.reply.text,/INR 0.00/);
  assert.equal((await send('Hello',{expectedProvider:'unknown'})).status,409);
  const restored=(await owner.request(base+'/history/chats/'+thread)).data;
  assert.equal(restored.turns.length,5);
  const chatId=randomUUID();
  const chat=(prompt,options={})=>send(prompt,{conversationId:chatId,...options});
  const code=await chat('can you  write  a  python  code',{requestId:chatId});
  assert.match(code.data.reply.text,/What were you hoping to do/);
  const reason=await chat("why u  can't  write  codes");
  assert.match(reason.data.reply.text,/why I don’t write programs/);
  const purpose=await chat('why  the  developer trained you');
  assert.match(purpose.data.reply.text,/trained me to make solar decisions easier/);
  const restoredChat=await owner.request(base+'/history/chats/'+chatId);
  assert.deepEqual(restoredChat.data.turns.map(t=>t.reply),[code,reason,purpose].map(r=>r.data.reply));
  const example=await chat('Like what?');
  assert.match(example.data.reply.text,/installation charges/);
  assert.equal(example.data.reply.facts,undefined);
  const changed=await chat('How does an inverter work?');
  assert.match(changed.data.reply.text,/alternating current/);
  const back=await chat('Why?');
  assert.doesNotMatch(back.data.reply.text,/programming|write programs|trained me/);
  const next=await chat('Can you code?');
  assert.match(next.data.reply.text,/write or debug/);
  const spoken=await chat('Why not?',{voiceMode:true,voiceLanguage:'ml'});
  assert.match(spoken.data.reply.text,/പ്രോഗ്രാമിങ്/u);
  const capacity=await chat('How many 550 W panels for 600 kWh over 30 days with 5 peak sun hours and 20% losses?');
  assert.equal(capacity.status,200);
  assert.match(capacity.data.reply.text,/10 panels.*5\.5 kWp/);
  assert.deepEqual(capacity.data.reply.facts,[]);
  const difference=await chat('Compare solar quotes ₹2,50,000 for 5 kW and ₹3,30,000 for 6 kW');
  assert.match(difference.data.reply.text,/₹50\/W\n.*₹55\/W/);
  const mathHistory=await owner.request(base+'/history/chats/'+chatId);
  assert.deepEqual(mathHistory.data.turns.at(-1).reply,difference.data.reply);
  const missing=await chat('How many solar panels for 5 kW?');
  assert.match(missing.data.reply.text,/watt rating/);
  const completed=await chat('550 W');
  assert.match(completed.data.reply.text,/10 panels.*5\.5 kWp/);
  assert.equal((await outside.request(base+'/history/chats/'+chatId)).status,404);

  const languageId=randomUUID();
  // Exercise another owner's threads without exhausting the first owner's
  // request allowance before the browser portion of the test.
  const talk=(prompt,options={})=>outside.request(base+'/messages','POST',{
    requestId:randomUUID(),conversationId:languageId,tool:'business',input:{},
    useProvider:true,expectedProvider:'ummukulsu',prompt,...options
  });
  const chinese=await talk('can you  speak in chinese',{requestId:languageId});
  assert.equal(chinese.status,200);
  assert.match(chinese.data.reply.text,/中文/u);
  assert.equal(chinese.data.reply.facts,undefined);
  assert.match((await talk('How are you?')).data.reply.text,/很好/u);
  assert.match((await talk('What is a solar inverter?')).data.reply.text,/逆变器/u);
  assert.match((await talk('太阳能板是怎么工作的？')).data.reply.text,/直流电/u);
  const secondId=randomUUID();
  assert.match((await talk('What is an inverter?',{requestId:secondId,conversationId:secondId})).data.reply.text,/alternating current/i);
  assert.equal((await owner.request(base+'/history/chats/'+languageId)).status,404);
  const languageHistory=await outside.request(base+'/history/chats/'+languageId);
  assert.equal(languageHistory.data.turns[0].reply.text,chinese.data.reply.text);
  assert.match((await talk('Switch back to English')).data.reply.text,/English/);
  assert.match((await talk('What is an inverter?')).data.reply.text,/alternating current/i);
  assert.match((await talk('Can we talk in Mandarin?',{voiceMode:true,voiceLanguage:'zh'})).data.reply.text,/中文/u);
  assert.match((await talk('Are you there?')).data.reply.text,/here/i);

  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[otherCompany]);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[outside.user.id]);
  const pendingId=randomUUID();
  const pending=await outside.request('/companies/current/setup/sia/messages','POST',{
    requestId:pendingId,conversationId:pendingId,prompt:'Review sales today',tool:'setup',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  assert.equal(pending.status,200);
  assert.equal(pending.data.reply.provider,'ummukulsu');
  assert.match(pending.data.reply.text,/setup chat/);
  assert.deepEqual(pending.data.reply.facts,[]);
  const before=await app.db.query('SELECT count(*) AS jobs FROM automation_jobs');
  const automation=await send('What needs attention in autopilot?');
  assert.equal(automation.status,200);
  assert.match(automation.data.reply.text,/Approved rules enabled/);
  assert.match(automation.data.reply.text,/Nothing was changed/);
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
  assert.match(result.data.reply.text,/battery stores/);
  const customer=app.client();
  await customer.register('solar-buyer','customer');
  const personal=await customer.request('/customer/sia/messages','POST',{
    requestId:randomUUID(),prompt:'What is a hybrid inverter?',tool:'categories',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  assert.equal(personal.status,200);
  assert.match(personal.data.answer,/alternating current/);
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
      await type('.vc-compose textarea','What is the difference between kW and kWh?');
      await click('.vc-send[data-ready=true] button');
      await waitFor(()=>js("return document.querySelector('.vc-log')?.textContent.includes('kW measures power')"),'trained model reply');
      await shot('solar-model');
      for (const [prompt,expected] of [
        ['can you  write  a  python  code','What were you hoping to do'],
        ["why u  can't  write  codes",'why I don’t write programs'],
        ['why  the  developer trained you','trained me to make solar decisions easier'],
        ['can you  speak in chinese','我们可以用中文聊天'],
        ['how are you','谢谢你的关心'],
        ['What is an inverter?', '逆变器'],
        ['switch back to English','let’s speak in English']
      ]) {
        await waitFor(()=>js("return !!document.querySelector('.vc-compose textarea:enabled')"),'ready to follow up');
        await type('.vc-compose textarea',prompt);
        await click('.vc-send[data-ready=true] button');
        await waitFor(()=>js("return document.querySelector('.vc-log')?.textContent.includes(arguments[0])",expected),expected);
      }
      await shot('assistant-conversation');
      await type('.vc-compose textarea','10 panels of 550 W with 4.5 peak sun hours, 12.5% losses for 30 days');
      await click('.vc-send[data-ready=true] button');
      await waitFor(()=>js("return document.querySelector('.vc-log')?.textContent.includes('649.688 kWh')"),'verified answer');
      await shot('solar-calculation');
    } finally {await wd('DELETE','').catch(()=>{});}
  }
  assert.equal(sharedBrain.pid,pid);
  sharedBrain.close();
  const fallback=await send('What is my business status?');
  assert.equal(fallback.status,200);
  assert.equal(fallback.data.reply.provider,undefined);
  assert.match(fallback.data.reply.text,/try again shortly/);
  assert.ok(fallback.data.reply.notice);
});
