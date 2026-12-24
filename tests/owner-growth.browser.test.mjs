import test from 'node:test';
import assert from 'node:assert/strict';
import {connectedFixture} from './helpers/connected-fixture.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('owners work a real enquiry, maintain acquisition links and show answers on a customer quotation',{
  skip:!process.env.TEST_DATABASE_URL||!process.env.VCEO_CHAT_BROWSER,timeout:135000
},async t=>{
  const webPort=await freePort();
  const {api,a,db,companyA,enquiryId}=await connectedFixture(t,{
    origin:'http://127.0.0.1:'+webPort,beforeStart:()=>mockChatModel(t)
  });
  const {as,go,wd,js,click,type,press,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/owner-sales'});
  const exists=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const expected=selector=>waitFor(()=>exists(selector),selector,15000);
  const text=(selector,expected)=>waitFor(()=>js('return document.querySelector(arguments[0])?.innerText.includes(arguments[1])',selector,expected),expected,15000);
  const fits=()=>js('return document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll(".owner-growth,.og-panel,.og-actions,.og-heading,.og-controls,.og-table,.og-faq")].every(n=>n.scrollWidth<=n.clientWidth+2)');
  const resize=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:844,deviceScaleFactor:1,mobile:true}});
  async function visit(view,selector){
    await go('/distributor/vceo?view='+view);
    await expected('.owner-growth[data-view="'+view+'"] '+selector);
    assert.ok(await fits(),'horizontal overflow in '+view);
  }
  try{
    await as(a);
    await visit('pipeline','.og-table');
    await shot('pipeline');
    const conversation='.og-table a[href="#/distributor/enquiry?id='+enquiryId+'"]';
    assert.ok(await exists(conversation));
    await click('.og-origin:nth-child(2)');
    await expected('.og-empty');
    await click('.og-crm');
    await expected('.og-table');
    await press('Add to CRM','.og-table ');
    await press('Create lead','.og-modal ');
    await expected('.og-table a[href*="kind=leads"]');
    assert.equal(await js('return document.querySelectorAll(".og-table tbody tr").length'),1);
    await shot('converted');
    const target=await js('return document.querySelector(\'.og-table a[href*="kind=leads"]\').getAttribute("href").slice(1)');
    await click('.og-table a[href*="kind=leads"]');
    await waitFor(()=>js('return location.pathname+location.search===arguments[0] || location.hash==="#"+arguments[0]',target),'existing lead details');
    await visit('listingPerformance','.og-metrics');
    await shot('performance');
    await visit('growth','.og-metrics');
    await shot('booster');
    const question='Where are you based?',answer='Our office is in Kochi.';
    for(const [kind,view] of [['campaign','campaigns'],['channel','channels'],['chatbot','chatbots']]){
      await visit(view,'.og-empty');
      await press('New '+kind,'.og-panel ');
      await type('.og-modal input:not([type=hidden])','Solar '+kind);
      if(kind==='chatbot'){
        await type('.og-question input',question);
        await type('.og-question textarea',answer);
        await shot('question-editor');
      }
      await press('Create '+kind,'.og-modal ');
      await text('.og-item','Solar '+kind);
      await text('.og-item','Active');
      await press('Pause','.og-item ');
      await text('.og-item','Paused');
      await press('Resume','.og-item ');
      await text('.og-item','Copy link');
      assert.ok(await fits(),kind+' card width');
      await shot(view);
    }
    const {rows:[bot]}=await db.query("SELECT id,answers FROM company_growth_links WHERE company_id=$1 AND kind='chatbot' AND active",[companyA]);
    assert.deepEqual(bot.answers,[{question,answer}]);
    await visit('conversions','.og-stats');
    await shot('analysis');
    await visit('digitalLeads','.og-empty');
    for(const width of [390,320]){
      await resize(width);
      await visit('pipeline','.og-table');
      await shot('pipeline-'+width);
      await visit('inbox','.og-table');
      await shot('inbox-'+width);
      assert.ok(await exists(conversation));
      await visit('chatbots','.og-item');
    }
    await resize(390);
    await wd('DELETE','/cookie');
    const link='/customer/enquiry/new?companyId='+companyA+'&ref='+bot.id;
    await go(link);
    await type('#account-login input[name=email]','journey-customer@example.invalid');
    await type('#account-login input[name=password]','Integration-only password 123!');
    await click('#account-login button[type=submit]');
    await expected('.og-faq');
    assert.equal(await js('return location.pathname+location.search'),link);
    assert.equal(await js("return document.querySelector('[name=growthLinkId]')?.value"),bot.id);
    await press('Ask a question','.og-faq ');
    await press(question,'.og-faq ');
    await text('.og-faq [role=status]',answer);
    assert.ok(await fits(),'customer answer overflow');
    await shot('answers');
    await wd('POST','/url',{url:'about:blank'});
  }catch(error){
    t.diagnostic(await js('return location.pathname+" "+document.body.innerText.slice(-1100)'));
    t.diagnostic(await js('return [...document.querySelectorAll("*")].filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).slice(0,12).map(n=>[n.className?.toString().slice(0,50),n.clientWidth,n.scrollWidth])'));
    await shot('failure').catch(()=>{});
    throw error;
  }
});
