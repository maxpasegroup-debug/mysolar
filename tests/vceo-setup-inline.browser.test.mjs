import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {sharedBrain} from '../server/sia/brain.js';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('owner answers setup in chat, reviews once, then sees the actual saved checklist', {
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:155000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const calls=[];
  if(process.env.UMMUKULSU_WRITER_TEST==='1'){
    Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_TIMEOUT_MS:'26000',
      SIA_VOICE_ENABLED:'false',UMMUKULSU_LOCAL_LLM:'true'});
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.writerReady,'local model',80000);
    const respond=sharedBrain.respond.bind(sharedBrain);
    t.mock.method(sharedBrain,'respond',async (body,timeout)=>{
      const result=await respond(body,timeout);
      const request=JSON.parse(body);
      if(!request.welcome)calls.push({...request,answer:result.answer});
      return result;
    });
  }else mockChatModel(t,request=>{
    const {goal,next}=JSON.parse(request.evidence);
    const answer=goal==='question' ? 'Generated question for '+next+'?' : 'Generated checklist '+goal+'.';
    calls.push({...request,answer});
    return answer;
  });
  const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/chat-setup'
  });
  const owner=app.client();
  await owner.register('inline-owner');
  const company=await owner.createCompany('inline-company');
  await app.db.query('UPDATE company_onboarding SET profile_saved_at=now(),brand_saved_at=now(),business_saved_at=now() WHERE company_id=$1',[company]);
  await app.db.query(`INSERT INTO company_service_areas(id,company_id,scope,label,state,state_key,district,district_key)
    VALUES($1,$2,'district','Test coverage','Kerala','kerala','Kochi','kochi')`,[randomUUID(),company]);
  const progress=async()=>(await owner.request('/companies/current/setup/guide')).data.guide.completed;
  const send=async text=>{
    await type('.vc-compose textarea',text);
    await click('.vc-send[data-ready=true] button');
  };
  const step=async id=>{
    await waitFor(()=>js('return !!document.querySelector(arguments[0])','.vc-setup-inline[data-step='+id+']'),id,30000);
    assert.equal(await js('return !!document.querySelector(".vc-owner-dialog")'),false);
    if(id!=='review'){
      const {answer,evidence}=calls.at(-1);
      assert.equal(JSON.parse(evidence).goal,'question');
      assert.equal(JSON.parse(evidence).next,id);
      assert.match(answer,/\?/);
      assert.equal(await js('return document.querySelector(".vc-setup-question").textContent'),answer);
    }
  };
  const choose=key=>click('.vc-setup-inline [data-choice='+key+']');
  const captureReply=async name=>{
    await waitFor(()=>js(`return document.querySelector(".vc-log article:last-child")
      ?.getAnimations().every(animation=>animation.playState==="finished")`),'reply settled');
    await shot(name);
  };
  await as(owner);
  await go('/distributor/dashboard');
  await waitFor(()=>js('return !!document.querySelector(".vc-compose textarea:enabled")'),'active chat');
  await send('Please complete my account setup');
  await step('offers');
  await captureReply('inline-choices');
  await choose('not_needed');
  await step('team');
  await send('solo');
  await step('opening');
  assert.equal(calls.length,4,'one chat analysis and three questions, no separate chat message for a typed option');
  assert.ok(calls.every(({prompt})=>prompt==='setup'));
  await choose('start_fresh');
  await step('communications');
  await choose('yes');
  await step('review');
  assert.equal(await progress(),3);
  assert.ok(await js('return document.querySelector(".vc-setup-save").disabled'));
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
    params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
  await type('.vc-setup-inline input[name=reason]','Owner reviewed the starting choices');
  await waitFor(()=>js('return !!document.querySelector(".vc-setup-save:enabled")'),'review ready');
  assert.ok(await js(`const input=document.querySelector('.vc-setup-inline input');
    const css=getComputedStyle(input),wrapper=input.closest('[data-slot=input-wrapper]');
    return css.outlineStyle==='none' && css.boxShadow==='none' &&
      getComputedStyle(wrapper).boxShadow!=='none';`),'one focus indicator around the reason');
  assert.equal(await js('const b=document.querySelector(".vc-setup-inline").getBoundingClientRect();return b.left>=0&&b.right<=innerWidth'),true);
  await shot('owner-review');
  await click('.vc-setup-save');
  await waitFor(()=>js('return document.querySelector(".vc-owner-receipt")?.textContent.includes("7 of 7 complete")'),'refreshed progress',35000);
  assert.equal(await progress(),7);
  assert.equal(JSON.parse(calls.at(-1).evidence).goal,'summary');
  assert.equal(JSON.parse(calls.at(-1).evidence).pending,0);
  assert.equal(await js('return document.querySelector(".vc-setup-summary")?.textContent'),calls.at(-1).answer);
  assert.equal(await js('return document.querySelector(".vc-owner-receipt").closest("article").textContent.includes(arguments[0])',
    calls[0].answer),false,'previous progress is no longer displayed after save');
  assert.doesNotMatch(JSON.stringify(calls),/Owner reviewed the starting choices|inline-company|Test coverage/);
  await send('so my account setup is completed?');
  await waitFor(()=>calls.length===7,'rechecked setup',30000);
  assert.equal(JSON.parse(calls.at(-1).evidence).pending,0);
  if(process.env.UMMUKULSU_WRITER_TEST==='1'){
    assert.ok(calls.at(-1).answer);
    await waitFor(()=>js('return document.querySelector(".vc-log article:last-child").textContent.includes(arguments[0])',
      calls.at(-1).answer),'show the model response unchanged');
    await captureReply('confirmed');
  }
});
