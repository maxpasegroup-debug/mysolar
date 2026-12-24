import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sharedBrain} from '../server/sia/brain.js';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

const prompt='Design a 100 MW hybrid solar power system with bifacial PV panels, battery storage, and grid-islanding capability. '+
  'Develop a unified AI optimization model combining nonlinear PV physics, stochastic forecasting, battery degradation, '+
  'reinforcement learning, MPC, and predictive maintenance. Derive the governing equations, optimize lifetime NPV, '+
  'guarantee electrical safety, and mathematically evaluate system stability, uncertainty, and computational feasibility.';

function checkDesign(text) {
  assert.ok(text && text.length<=4000);
  for(const term of ['100 MW','bifacial','Iph','storage','Pgrid = 0','forecast','cycle fade','reinforcement learning',
    'MPC','predictive maintenance','NPV','stability','safety','computational feasibility','critical load'])
    assert.ok(text.toLowerCase().includes(term.toLowerCase()),'Missing '+term+' from '+text);
  assert.doesNotMatch(text,/unverified|could not be verified|guarantees electrical safety|safety is guaranteed/i);
}

test('complex solar questions work across chats, retain the full prompt and reopen in owner history',{
  skip:!process.env.TEST_DATABASE_URL,timeout:240000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_SETUP_CHAT_ENABLED:'true',
    SIA_VOICE_ENABLED:'false',SIA_WEB_SEARCH_ENABLED:'true',SIA_TIMEOUT_MS:'25000',SIA_REQUESTS_PER_MINUTE:'30'});
  const real=process.env.UMMUKULSU_WRITER_TEST==='1';
  if(real) {
    process.env.UMMUKULSU_LOCAL_LLM='true';
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.writerReady,'local model',80000);
  } else {
    mockChatModel(t,request=>{
      assert.equal(request.intent,'solarDesign');
      assert.deepEqual(request.facts,[]);
      assert.deepEqual(request.history,[]);
      return 'Peak net demand and outage duration determine battery sizing. Safety needs an independent engineering review.';
    });
  }
  const api=await app.start();
  const owner=app.client(), customer=app.client(), visitor=app.client();
  await owner.register('design-owner');
  await owner.createCompany('private-design-company');
  await customer.register('design-customer','customer');
  const thread=randomUUID();
  const base='/companies/current/sia';
  const body={prompt,expectedProvider:'ummukulsu',input:{},useProvider:true};
  const ownerQuestion={...body,tool:'business',requestId:thread,conversationId:thread};
  const response=await owner.request(base+'/messages','POST',{...ownerQuestion,webSearch:true});
  assert.equal(response.status,200,JSON.stringify(response.data));
  const {reply}=response.data;
  checkDesign(reply.text);
  assert.equal(reply.web,undefined,'local calculations stay local while DeepSearch is selected');
  assert.deepEqual(reply.facts,[]);
  assert.equal(reply.review,undefined);
  const history=await owner.request(base+'/history/chats/'+thread);
  assert.equal(history.data.turns[0].prompt,prompt);
  assert.deepEqual(history.data.turns[0].reply,reply);
  if(real){
    const ml=await owner.request(base+'/translate','POST',{text:reply.text,language:'ml'});
    assert.equal(ml.status,200,JSON.stringify(ml.data));
    assert.match(ml.data.translation,/\p{Script=Malayalam}/u);
    assert.match(ml.data.translation,/100 MW/);
    const formulae=text=>text.split('\n').filter(line=>/[=<>≤≥]/u.test(line));
    assert.deepEqual(formulae(ml.data.translation),formulae(reply.text));
  }

  const longPrompt=(prompt+'\nInclude the following environmental constraints in the model. ').padEnd(1199,' ')+'?';
  const purchase=await customer.request('/customer/sia/messages','POST',{
    ...body,requestId:randomUUID(),tool:'categories',prompt:longPrompt,previous:prompt
  });
  assert.equal(purchase.status,200,JSON.stringify(purchase.data));
  checkDesign(purchase.data.answer);
  const guest=await visitor.request('/public/assistant','POST',{prompt,previous:longPrompt});
  assert.equal(guest.status,200,JSON.stringify(guest.data));
  checkDesign(guest.data.answer);
  const longer=longPrompt+'x';
  for(const invalid of [{prompt:longer},{prompt,previous:longer},{prompt:'<script>bad</script>'},{prompt:'bad\u0001input'}])
    assert.equal((await visitor.request('/public/assistant','POST',invalid)).status,400);
  assert.equal((await owner.request(base+'/messages','POST',{
    ...ownerQuestion,requestId:randomUUID(),prompt:longer
  })).status,400);

  if(process.env.VCEO_CHAT_BROWSER==='1'){
    const {as,go,wd,js,type,click,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/solar-design'});
    await as(owner);
    await go('/distributor/dashboard');
    const replies=()=>js('return [...document.querySelectorAll(".vc-log article.vceo > p")].map(p=>p.textContent.trim())');
    await waitFor(async()=>(await replies()).includes(reply.text),'stored design',35000);
    await type('.vc-compose textarea',prompt);
    await click('.vc-send[data-ready=true] button');
    await waitFor(async()=>(await replies()).length===2,'second design reply',35000);
    const saved=await replies();
    checkDesign(saved[1]);
    const capture=async name=>{
      await waitFor(()=>js('return !document.querySelector(".vc-log article:last-of-type").getAnimations().some(a=>a.playState==="running")'),'settled chat');
      await js('document.querySelector(".vc-log article:last-of-type").scrollIntoView({block:"start",behavior:"instant"})');
      await shot(name);
    };
    await capture('owner');
    await wd('POST','/refresh',{});
    await waitFor(async()=>(await replies()).length===2,'reloaded design',35000);
    assert.deepEqual(await replies(),saved);
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
      params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await waitFor(()=>js('return document.querySelector(".vc-log")?.clientWidth > 0'),'mobile chat');
    assert.ok(await js('const log=document.querySelector(".vc-log");return log.scrollWidth<=log.clientWidth+1'));
    await capture('mobile');
  }
});
