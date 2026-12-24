import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';

test('visitor and customer see streamed solar search and can open source details on mobile',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:145000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_WEB_SEARCH_ENABLED:'true',SIA_GOOGLE_SEARCH_ENABLED:'false'});
  const sentence='The rooftop solar subsidy applies to residential installations.';
  let gate;
  mockChatModel(t,async request=>{
    assert.equal(request.mode,'document_qa');
    await gate.promise;
    return {answer:sentence+' [1]',used:1};
  });
  const api=await app.start();
  const local=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(!String(url).startsWith('https://'))return local(url,options);
    if(String(url).includes('shop.waaree.com'))return new Response(
      '<article class="card " ><h3 class="card-title"><a href="https://shop.waaree.com/panel-550/">Waaree 550Wp Mono PERC Solar Panel</a></h3>'+
      '<span data-product-price-with-tax>₹10,299.00</span><button>Add to cart</button></article>',
      {headers:{'Content-Type':'text/html'}});
    return new Response('<article><p>'+sentence+'</p></article>',{headers:{'Content-Type':'text/html'}});
  });
  const {as,go,wd,js,click,type,shot,find}=await workspaceBrowser(t,{
    webPort,api,artifactDirectory:'.verification/web-search'
  });
  const customer=app.client();
  await customer.register('web-shopper','customer');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
    params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
  for(const page of ['visitor','customer']){
    gate=Promise.withResolvers();
    if(page==='customer')await as(customer);
    await go(page==='visitor'?'/':'/customer/home');
    await find('.ca-launcher');
    await click('.ca-launcher');
    try{
      await find('.ca-composer input:enabled');
      await type('.ca-composer input','Latest solar subsidy in Kerala?\uE007');
      await find('.ca-log .vc-web-progress');
      gate.resolve();
      await find('.ca-log .vc-web-source');
      await click('.ca-log .vc-web-details');
      await find('.ca-log .vc-web-excerpt blockquote');
      assert.equal(await js('return document.querySelector(".ca-turn .ca-reply").textContent'),sentence+' [1]');
      assert.equal(await js('const log=document.querySelector(".ca-log");return log.scrollWidth<=log.clientWidth+1;'),true);
      await shot('mobile-'+page);
      await type('.ca-composer input','Individual Solar Panel Rates (Per Watt)\uE007');
      await find('.ca-log .vc-prices-table tbody td');
      assert.match(await js('return document.querySelector(".ca-log .vc-prices-table").innerText'),/₹18\.73/);
      assert.ok(await js('const log=document.querySelector(".ca-log"),t=log.querySelector(".vc-prices-table");'+
        'return log.scrollWidth<=log.clientWidth+1 && t.scrollWidth<=t.parentElement.clientWidth+1'));
      await shot('rates-'+page);
    }catch(error){
      t.diagnostic(await js('return document.querySelector(".ca-panel")?.innerText.slice(-600)'));
      throw error;
    }finally{gate.resolve();}
  }
});
