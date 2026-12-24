import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';
import {mockChatModel} from './helpers/vceo-model.mjs';

test('persistent DeepSearch handles a greeting, retail rates and a per-watt table in owner chat',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:180000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const live=process.env.UMMUKULSU_WEB_LIVE_TEST==='1';
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_WEB_SEARCH_ENABLED:'true',
    SIA_GOOGLE_SEARCH_ENABLED:'false',SIA_VOICE_ENABLED:'false',SIA_TIMEOUT_MS:'26000',
    SIA_REQUESTS_PER_MINUTE:'30',UMMUKULSU_LOCAL_LLM:'true'});
  if(live){
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.writerReady,'local writer',80000);
  }else mockChatModel(t,request=>{
    if(request.intent==='identity')return 'I’m Ummukulsu, the MY SOLAR assistant.';
    if(request.intent==='requestTopic')return 'Which topic should I explain?';
    assert.equal(request.social,'hello');
    return 'Hello! What would you like to explore?';
  });
  const api=await app.start();
  const outbound=[];
  if(!live){
    const fetchLocal=globalThis.fetch;
    t.mock.method(globalThis,'fetch',async(url,options)=>{
      if(!String(url).startsWith('https://'))return fetchLocal(url,options);
      outbound.push(url);
      const cards=[['500Wp Mono PERC Solar Panel','10,000'],['550 Watt Bifacial Solar Panel','10,299']].map(([title,value],i)=>
        '<article class="card " ><h3 class="card-title"><a href="https://shop.waaree.com/panel-'+i+'/">Waaree '+title+'</a></h3>'+
        '<span data-product-price-with-tax>₹'+value+'.00</span><button>Add to cart</button></article>');
      return new Response(String(url).includes('shop.waaree.com')?cards.join(''):'',{headers:{'Content-Type':'text/html'}});
    });
  }
  const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/deepsearch-rates'});
  const owner=app.client();
  await owner.register('deepsearch-rates');
  await owner.createCompany('rates-check');
  await as(owner);
  await go('/distributor/dashboard');
  const visible=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const selected=()=>visible('.vc-search-toggle[aria-pressed=true]:enabled');
  const answers=()=>js('return [...document.querySelectorAll(".vc-log article.vceo")].map(el=>el.innerText)');
  const send=async text=>{
    const n=(await answers()).length;
    // Mirror Shift + Enter for line breaks without submitting a partial question.
    await type('.vc-compose textarea',text.replaceAll('\n','\uE008\uE007\uE000'));
    assert.equal(await js('return document.querySelector(".vc-compose textarea").value'),text);
    await click('.vc-send[data-ready=true] button');
    await waitFor(async()=>(await answers()).length>n && await selected(),'answer for '+text,42000);
    return (await answers()).at(-1);
  };
  const showTable=async name=>{
    await waitFor(()=>js('return !document.querySelector(".vc-log article:last-of-type").getAnimations().some(a=>a.playState==="running")'),'settled chat',10000);
    await js('document.querySelector(".vc-log article:last-of-type").scrollIntoView({block:"start",behavior:"instant"})');
    assert.ok(await js('const log=document.querySelector(".vc-log");const table=[...log.querySelectorAll(".vc-prices-table")].at(-1);'+
      'return table && log.scrollWidth<=log.clientWidth+1 && table.scrollWidth<=table.parentElement.clientWidth+1'+
      ' && [...table.querySelectorAll("td")].every(c=>c.scrollWidth<=c.clientWidth+1)'));
    await shot(name);
  };
  try{
    await waitFor(()=>visible('.vc-search-toggle:enabled'),'web toggle',35000);
    await click('.vc-search-toggle');
    await waitFor(selected,'DeepSearch selected');
    const who=await send('Halo  who  are  you');
    assert.match(who,/ummukulsu/i);
    assert.match(who,/my solar/i);
    assert.doesNotMatch(who,/halo infinite|gamesradar|deepsearch/i);
    const hello=await send('hii');
    assert.doesNotMatch(hello,/wikipedia|sources|NYSE|DJ Honda|DeepSearch/i);
    assert.match(hello,/\b(?:hi+|hello|hey|welcome|good (?:morning|afternoon|evening)|help|assist)\b/i);
    assert.equal(await visible('.vc-web-sources'),false);
    assert.equal(outbound.length,0);
    await shot('greeting');
    const market=await send('what  is  the  current  solar product  rate in the market ?');
    assert.match(market,/retail listing/i);
    assert.doesNotMatch(market,/storage affordable|exchange rate|mining news/i);
    await showTable('market');
    const listings=()=>js('const table=[...document.querySelectorAll(".vc-prices")].at(-1);return [table.querySelector("time").dateTime,'+
      '[...table.querySelectorAll("tbody tr")].map(tr=>[tr.querySelector("a").href,tr.children[1].textContent])]');
    const original=await listings(),requests=outbound.length;
    await wd('POST','/refresh',{});
    await waitFor(async()=>await selected() && (await answers()).length===3,'restored retail context',30000);
    const details=await send('give  more  details  with  table  format');
    assert.match(details,/per watt/i);
    assert.doesNotMatch(details,/github|saved searches|spectator|source excerpts/i);
    assert.deepEqual(await listings(),original);
    assert.ok(await visible('.vc-prices[data-view=details] .vc-item-specs'));
    assert.equal(outbound.length,requests);
    await showTable('market-details');
    assert.match(await send('which is cheaper?'),/lowest listed prices/i);
    assert.equal(outbound.length,requests);
    assert.match(await send('per watt?'),/per watt/i);
    if(!live){
      assert.match(await send('what about 550 W?'),/₹18\.73 per watt for 550 W/);
      assert.equal(await js('return [...document.querySelectorAll(".vc-prices-table")].at(-1).querySelectorAll("tbody tr").length'),1);
    }
    const after=await send('hii');
    assert.doesNotMatch(after,/per watt|wikipedia|sources|NYSE|DJ Honda|DeepSearch/i);
    assert.equal(await visible('.vc-log article:last-of-type .vc-web-sources'),false);
    await click('.vc-new-chat:enabled');
    await waitFor(async()=>await selected() && (await answers()).length===0,'selected in new chat');
    const panel=await send('give : Individual Solar Panel Rates (Per Watt)\n\ngive as table format');
    assert.match(panel,/per watt/i);
    assert.doesNotMatch(panel,/convert sunlight|source excerpts|US Department of Energy/i);
    const rows=await js('return [...document.querySelectorAll(".vc-prices-table tbody tr")].map(tr=>[...tr.querySelectorAll("td")].map(td=>td.innerText))');
    assert.ok(rows.length>=2,JSON.stringify(rows));
    for(const [product,amount,rate] of rows){
      const watt=Number(product.match(/(\d+) W\b/)[1]);
      const value=s=>Number(s.replace(/[₹,]/g,''));
      assert.equal(Math.round(value(amount)*100/watt),Math.round(value(rate)*100),product);
    }
    assert.ok(await js('return [...document.querySelectorAll(".vc-retail-link")].every(a=>a.href.startsWith("https://") && a.rel.includes("noreferrer"))'));
    assert.ok(outbound.every(url=>!url.includes('mwmbl.org')));
    await showTable('panels');
    const repeated=await send('give as table format');
    assert.match(repeated,/per watt/i);
    await wd('POST','/refresh',{});
    await waitFor(async()=>await selected() && (await answers()).length===2,'saved selected table',30000);
    for(const width of [390,320]){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
        params:{width,height:844,deviceScaleFactor:1,mobile:true}});
      await waitFor(()=>js('return window.innerWidth===arguments[0]',width),'mobile viewport');
      await showTable('panels-'+width);
    }
    await click('.vc-search-toggle');
    await waitFor(()=>visible('.vc-search-toggle[aria-pressed=false]'),'explicitly off');
    t.diagnostic(rows.length+' cited single-panel rows, each calculation checked.');
  }catch(error){
    t.diagnostic(await js('return document.querySelector(".vc-chat")?.innerText.slice(-670)'));
    await shot('failure').catch(()=>{});
    throw error;
  }
});
