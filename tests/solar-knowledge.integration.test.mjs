import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';

test('trained solar library serves public, customer and owner questions and keeps citations in history',{
  skip:!process.env.TEST_DATABASE_URL || process.env.UMMUKULSU_WRITER_TEST!=='1',timeout:170000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_WEB_SEARCH_ENABLED:'true',
    SIA_GOOGLE_SEARCH_ENABLED:'false',SIA_VOICE_ENABLED:'false',SIA_TIMEOUT_MS:'25000',
    UMMUKULSU_LOCAL_LLM:'true',SIA_REQUESTS_PER_MINUTE:'30'});
  sharedBrain.start();
  t.after(()=>sharedBrain.close());
  await waitFor(()=>sharedBrain.solarKnowledgeReady,'local knowledge model',70000);
  const api=await app.start();
  const owner=app.client(),customer=app.client(),visitor=app.client();
  await owner.register('solar-library-owner');
  await owner.createCompany('private-company');
  await customer.register('solar-library-customer','customer');
  const external=[];
  const local=globalThis.fetch;
  t.mock.method(globalThis,'fetch',(url,options)=>{
    if(String(url).startsWith('https://')){
      external.push(new URL(url).hostname);
      throw new Error('Unexpected external request');
    }
    return local(url,options);
  });
  const prompt='who is  the  father of  solar';
  const base='/companies/current/sia';
  function verify(text,web){
    assert.match(text,/Alexandre-Edmond Becquerel.*1839.*photovoltaic effect.*1954/s);
    assert.equal(web?.mode,'library');
    assert.deepEqual(web.sources.map(s=>new URL(s.url).hostname),['www.open.edu','www.aps.org']);
    assert.equal(web.checkedAt,undefined);
  }
  const body={prompt,useProvider:true,expectedProvider:'ummukulsu',input:{}};
  const guest=await visitor.request('/public/assistant','POST',{prompt});
  assert.equal(guest.status,200,JSON.stringify(guest.data));
  verify(guest.data.answer,guest.data.web);
  const buyer=await customer.request('/customer/sia/messages','POST',{
    ...body,requestId:randomUUID(),tool:'categories'
  });
  assert.equal(buyer.status,200,JSON.stringify(buyer.data));
  verify(buyer.data.answer,buyer.data.web);
  for(const webSearch of [false,true]){
    const conversationId=randomUUID();
    const send=async (question,requestId=randomUUID())=>{
      const result=await owner.request(base+'/messages','POST',{
        ...body,tool:'business',requestId,conversationId,webSearch,prompt:question
      });
      assert.equal(result.status,200,JSON.stringify(result.data));
      return result.data.reply;
    };
    const reply=await send(prompt,conversationId);
    verify(reply.text,reply.web);
    assert.deepEqual(reply.facts,[]);
    assert.equal(Boolean(reply.web.deep),webSearch);
    const more=await send('give more details with table format');
    assert.equal(more.web.view,'details');
    assert.deepEqual(more.web.points,reply.web.points);
    const history=await owner.request(base+'/history/chats/'+conversationId);
    assert.deepEqual(history.data.turns[0].reply,reply);
    const different=await send('Who invented solar panels?');
    assert.match(different.text,/Charles Fritts.*1883/);
    assert.equal(different.web.mode,'library');
    const short=await send('Who is father of solar');
    verify(short.text,short.web);
  }
  if(process.env.VCEO_CHAT_BROWSER==='1'){
    const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{
      webPort,api,artifactDirectory:'.verification/solar-knowledge'
    });
    const browserOwner=app.client();
    await browserOwner.register('library-browser');
    await browserOwner.createCompany('library-test');
    await as(browserOwner);
    await go('/distributor/dashboard');
    const visible=selector=>js('return !!document.querySelector(arguments[0])',selector);
    try{
      await waitFor(()=>visible('.vc-search-toggle:enabled'),'DeepSearch toggle',30000);
      await click('.vc-search-toggle');
      await type('.vc-compose textarea',prompt);
      await click('.vc-send[data-ready=true] button');
      const library='.vc-web-sources[data-mode=library]';
      await waitFor(()=>visible(library),'library sources in chat',30000);
      const settled=()=>js('return !document.querySelector(".vc-log article:last-of-type").getAnimations().some(a=>a.playState==="running")');
      await waitFor(settled,'settled answer');
      const chat=()=>js('return document.querySelector(".vc-log").innerText');
      assert.match(await chat(),/Becquerel.*1839.*Solar library/s);
      assert.ok(await visible('.vc-search-toggle[aria-pressed=true]'));
      await shot('solar-history');
      await wd('POST','/refresh',{});
      await waitFor(()=>visible(library),'saved library citations',30000);
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
        params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
      await waitFor(()=>js('return innerWidth===390'),'mobile');
      await click('.vc-web-details');
      await waitFor(()=>visible('.vc-web-excerpt'),'expanded reference titles');
      assert.match(await chat(),/First Practical Silicon Solar Cell/i);
      assert.ok(await js('const el=document.querySelector(".vc-log");return el.scrollWidth<=el.clientWidth+1'));
      await shot('solar-history-mobile');
      await type('.vc-compose textarea','give more details with table format');
      await click('.vc-send[data-ready=true] button');
      await waitFor(()=>visible(library+' table'),'library details table');
      await waitFor(settled,'settled details');
      assert.ok(await js('return [...document.querySelectorAll(".vc-library-table td")].every(cell=>cell.scrollWidth<=cell.clientWidth+1)'));
      await js('document.querySelector(".vc-library-table").scrollIntoView({block:"center",behavior:"instant"})');
      assert.match(await chat(),/1839/);
      assert.ok(await visible('.vc-search-toggle[aria-pressed=true]'));
      await shot('solar-details-mobile');
    }catch(error){
      t.diagnostic(await js('return document.querySelector(".vc-chat")?.innerText.slice(-680)'));
      throw error;
    }
  }
  assert.deepEqual(external,[]);
});
