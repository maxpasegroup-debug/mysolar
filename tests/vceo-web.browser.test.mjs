import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';
import {mockChatModel} from './helpers/vceo-model.mjs';

test('owner sees public web progress before the response, then can inspect the cited sources after a reload',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:165000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const live=process.env.UMMUKULSU_WEB_LIVE_TEST==='1';
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_WEB_SEARCH_ENABLED:'true',
    SIA_GOOGLE_SEARCH_ENABLED:'false',SIA_VOICE_ENABLED:'false',SIA_TIMEOUT_MS:'26000',UMMUKULSU_LOCAL_LLM:'true'});
  const gate=Promise.withResolvers();
  const question='What is the James Webb Space Telescope?';
  const sentence='The James Webb Space Telescope observes the universe in infrared light.';
  const citation='https://science.nasa.gov/mission/webb/';
  const person='who  is  apj abdul kalam';
  const bio='A. P. J. Abdul Kalam was an aerospace scientist and served as president of India from 2002 to 2007.';
  if(live){
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.writerReady,'local writer',80000);
  }else{
    mockChatModel(t,request=>{
      assert.equal(request.mode,'document_qa');
      assert.equal(request.web,true);
      if(request.question.includes('abdul kalam'))return {unverified:true};
      return {answer:sentence+' [1]',used:1};
    });
  }
  const api=await app.start();
  if(!live){
    const fetchLocal=globalThis.fetch;
    t.mock.method(globalThis,'fetch',async(url,options)=>{
      if(!String(url).startsWith('https://'))return fetchLocal(url,options);
      await gate.promise;
      if(String(url)==='https://api.mwmbl.org/search/?s=apj+abdul+kalam')return Response.json([
        {url:'https://news.example/apj',title:[{value:'APJ Abdul Kalam'}],extract:[{value:'Get all the latest news, photos and videos on APJ Abdul Kalam.'}]},
        {url:'https://en.wikipedia.org/wiki/A._P._J._Abdul_Kalam',title:[{value:'A. P. J. Abdul Kalam'}],extract:[{value:'A. P. J. Abdul Kalam was an Indian aerospace…'}]}
      ]);
      if(String(url)==='https://en.wikipedia.org/api/rest_v1/page/summary/A._P._J._Abdul_Kalam')
        return Response.json({title:'A. P. J. Abdul Kalam',namespace:{id:0},type:'standard',extract:bio});
      assert.equal(String(url),'https://api.mwmbl.org/search/?s=james+webb+space+telescope');
      return Response.json([{url:citation,title:[{value:'James Webb Space Telescope'}],extract:[{value:sentence}]}]);
    });
  }
  const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{
    webPort,api,artifactDirectory:'.verification/web-search'
  });
  const owner=app.client();
  await owner.register('web-owner');
  await owner.createCompany('web-test');
  await as(owner);
  await go('/distributor/dashboard');
  const visible=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const links=()=>js('return [...document.querySelectorAll(".vc-web-source")].map(el=>el.href)');
  try{
    await waitFor(()=>visible('.vc-search-toggle:enabled'),'web search available',30000);
    assert.equal(await js('return document.querySelector(".vc-search-toggle").textContent.trim()'),'DeepSearch');
    const resize=async(width,height)=>{
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
        params:{width,height,deviceScaleFactor:1,mobile:width<700}});
      await waitFor(()=>js('return innerWidth===arguments[0]',width),'viewport '+width);
    };
    const fits=()=>js('const bar=document.querySelector(".vc-write-bar");'+
      'const controls=[...bar.querySelectorAll("button,textarea")].map(el=>el.getBoundingClientRect());'+
      'const bounds=bar.getBoundingClientRect();return controls.every(c=>c.left>=bounds.left-1 && c.right<=bounds.right+1'+
      ' && c.width>0 && c.height>0) && bar.scrollWidth<=bar.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1');
    for(const [w,h] of [[320,568],[390,844],[500,390],[768,1024],[1440,960]]){
      await resize(w,h);
      await waitFor(fits,'composer controls fit '+w);
    }
    await click('.vc-search-toggle');
    await waitFor(()=>visible('.vc-search-toggle[aria-pressed=true]'),'selected DeepSearch');
    assert.equal(await visible('.vc-search-hint'),false);
    await type('.vc-compose textarea',question);
    const selected=()=>js('const button=document.querySelector(".vc-search-toggle");'+
      'return button.getAttribute("aria-pressed")==="true" && getComputedStyle(button).boxShadow.includes("4px")'+
      ' && !button.getAnimations().length && !document.querySelector(".vc-compose").innerText.includes("Mwmbl")');
    await waitFor(selected,'selected rings without helper text');
    await waitFor(()=>visible('.vc-compose .vc-mascot'),'mascot by input');
    await shot('deepsearch');
    await click('.vc-send[data-ready=true] button');
    await waitFor(()=>visible('.vc-web-progress[data-stage="searching"]'),'live search indicator',10000);
    await shot('searching');
    gate.resolve();
    await waitFor(()=>visible('.vc-web-source'),'clickable sources',42000);
    assert.equal(await visible('.vc-web-progress'),false);
    assert.equal(await visible('.vc-search-toggle[aria-pressed=true]'),true);
    const saved=await links();
    assert.ok(saved.length && saved.every(url=>url.startsWith('https://')));
    if(!live)assert.deepEqual(saved,[citation]);
    assert.ok(await js('return document.querySelector(".vc-web-meta").textContent.includes("DeepSearch")'));
    assert.ok(await js('return document.querySelector(".vc-web-source").rel.includes("noreferrer")'));
    const answer=await js('return document.querySelector(".vc-log article.vceo > p").textContent');
    assert.match(answer,/\[\d+\]/);
    if(!live)assert.equal(answer,sentence+' [1]');
    await click('.vc-web-details');
    await waitFor(()=>visible('.vc-web-excerpt blockquote'),'quoted passages');
    assert.ok(await visible('.vc-web-excerpt time'));
    await shot('citations');
    await wd('POST','/refresh',{});
    await waitFor(()=>visible('.vc-web-source'),'saved references',30000);
    assert.deepEqual(await links(),saved);
    await resize(390,844);
    await waitFor(fits,'restored composer fits');
    await waitFor(()=>js('const log=document.querySelector(".vc-log");return log.scrollWidth<=log.clientWidth+1'),'mobile citations');
    await shot('deepsearch-mobile');
    await waitFor(selected,'mobile selection');
    await shot('deepsearch-selected-mobile');
    await type('.vc-compose textarea','show the above results in a table');
    await click('.vc-send[data-ready=true] button');
    await waitFor(()=>visible('.vc-citations tbody tr'),'comparison table from saved results',24000);
    const formatted=await js('return [...document.querySelectorAll(".vc-citations tbody a")].map(el=>el.href)');
    assert.deepEqual(formatted,saved);
    assert.ok(await js('const t=document.querySelector(".vc-citations"); return t.scrollWidth<=t.clientWidth+1 && [...t.querySelectorAll("td")].every(cell=>cell.scrollWidth<=cell.clientWidth+1)'));
    await waitFor(selected,'keep web selection after a presentation request');
    await waitFor(()=>js('return !document.querySelector(".vc-log article:last-of-type").getAnimations().some(a=>a.playState==="running")'),'settled table');
    await js('document.querySelector(".vc-log article:last-of-type").scrollIntoView({block:"start",behavior:"instant"})');
    assert.ok(await js('const rect=document.querySelector(".vc-citations tbody tr").getBoundingClientRect();'+
      'const log=document.querySelector(".vc-log").getBoundingClientRect();return rect.top>=log.top-1 && rect.bottom<=log.bottom+1'));
    await shot('source-table-mobile');
    await type('.vc-compose textarea',person);
    await click('.vc-send[data-ready=true] button');
    const lastReply=()=>js('return [...document.querySelectorAll(".vc-log article.vceo > p")].at(-1)?.textContent');
    await waitFor(async()=>/kalam/i.test(await lastReply()),'identity response',42000);
    const identity=await lastReply();
    assert.match(identity,/president of india.*2002.*2007.*\[1\]/i);
    assert.doesNotMatch(identity,/top stories|latest news|photos|videos/i);
    if(!live)assert.equal(identity,bio+' [1]');
    await waitFor(()=>js('return !document.querySelector(".vc-log article:last-of-type").getAnimations().some(a=>a.playState==="running")'),'settled biography');
    await js('document.querySelector(".vc-log article:last-of-type").scrollIntoView({block:"start",behavior:"instant"})');
    await shot('identity-mobile');
    await wd('POST','/refresh',{});
    await waitFor(async()=>await lastReply()===identity,'saved biography',30000);
    await waitFor(selected,'DeepSearch remains selected after a new subject');
    await type('.vc-compose textarea','my company invoices');
    await click('.vc-send[data-ready=true] button');
    await waitFor(()=>js('return document.querySelector(".vc-input-area [role=alert]")?.textContent.includes("private details")'),'private search blocked');
    await click('.vc-search-toggle');
    assert.ok(await visible('.vc-send button:enabled'));
    assert.ok(await visible('.vc-search-toggle[aria-pressed=false]'));
    await wd('POST','/refresh',{});
    await waitFor(()=>visible('.vc-search-toggle[aria-pressed=false]'),'manual deselection survives reload',30000);
    t.diagnostic('Restored '+saved.length+' references from the saved turn.');
  }catch(error){
    t.diagnostic(await js('return document.querySelector(".vc-chat")?.innerText.slice(-700)'));
    throw error;
  }finally{gate.resolve();}
});
