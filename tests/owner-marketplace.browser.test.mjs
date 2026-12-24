import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {connectedFixture} from './helpers/connected-fixture.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('owner marketplace connects the inbox, company presence, listings and performance',{
  skip:!process.env.TEST_DATABASE_URL||process.env.VCEO_CHAT_BROWSER!=='1',timeout:155000
},async t=>{
  const webPort=await freePort();
  const {a,b,stranger,db,api,companyA,companyB,product,enquiryId}=await connectedFixture(t,{
    origin:'http://127.0.0.1:'+webPort,beforeStart:()=>mockChatModel(t)
  });
  const extra=randomUUID();
  await db.query(`INSERT INTO catalogue_products(id,category_id,name,unit,schema_revision,created_by,published_by,published_at,status,public_visible)
    SELECT $1,category_id,'Test solar module',unit,schema_revision,created_by,published_by,now(),'published',true FROM catalogue_products WHERE id=$2`,[extra,product]);
  const {as,go,js,wd,click,press,type,option,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/owner-marketplace'});
  const has=sel=>js('return !!document.querySelector(arguments[0])',sel);
  const ready=sel=>waitFor(()=>has(sel),sel);
  const textIn=(sel,phrase)=>waitFor(()=>js('return document.querySelector(arguments[0])?.innerText.includes(arguments[1])',sel,phrase),phrase);
  const mainLink=target=>click('main a[href="#/distributor/'+target+'"]');
  const related=async(parent,child)=>{
    await click('[data-destination="/distributor/'+parent+'"] + .owner-related');
    await click('.owner-nav-popover [role="menuitem"][data-key="/distributor/'+child+'"]');
  };
  const rows='.om-record';
  const dialog='[role="dialog"]';
  const inbox='/companies/current/enquiries/'+enquiryId;
  function checkSpacing(page){
    // The page entrance animation briefly translates the first panel.
    return waitFor(()=>js(`
      const bar=document.querySelector('.workspace-header').getBoundingClientRect();
      const panel=document.querySelector('main .og-panel').getBoundingClientRect();
      const gaps=[panel.top-bar.bottom,panel.left-bar.left,bar.right-panel.right].map(Math.round);
      return gaps.every(gap=>gap>=8&&gap<=12)&&Math.max(...gaps)-Math.min(...gaps)<=1;
    `),page+' aligned top and side spacing',3000);
  }
  try{
    await as(a);
    await go('/distributor/marketplace-leads');
    await ready('.om-stats');
    await checkSpacing('Marketplace overview');
    await shot('overview');
    await mainLink('leads?status=unread');
    await textIn(rows,'Connected solar request');
    await press('Preview','main ');
    await ready(dialog+' textarea');
    await press('Mark as read',dialog+' ');
    await textIn(dialog,'Marked as read');
    await ready(dialog+' textarea');
    await type(dialog+' textarea','We can arrange a site survey.');
    await press('Send reply',dialog+' ');
    await textIn(dialog,'Reply sent');
    assert.equal((await a.request(inbox)).data.messages.items[0].body,'We can arrange a site survey.');
    assert.equal((await b.request(inbox)).data.messages.items.length,0);
    await click(dialog+' a[href*="/distributor/enquiry?"]');
    await ready('#purchase-message');
    await ready('[data-destination="/distributor/leads"][aria-current=page]');
    await click('[data-destination="/distributor/leads"]');
    await ready(rows);
    await type('.om-form input[type=search]','nomatch');
    await press('Search','.om-form ');
    await textIn('main','No matches found');
    await press('Reset','.om-form ');
    await ready(rows);
    await mainLink('vceo?view=listingPerformance');
    await textIn('.og-metrics','100%');
    await click('.om-period button');
    await option('Last 7 days');
    await textIn('main','received in the last 7 days');
    await mainLink('catalogue');
    await ready('main a[href$="product='+extra+'"]');
    await ready('main a[href*="/distributor/offer?id="]');
    assert.equal(await has('main a[href$="product='+product+'"]'),false);
    await shot('catalogue');
    await press('Details','main ');
    await textIn(dialog,'published seller offers');
    await press('Close',dialog+' ');
    await waitFor(async()=>!await has(dialog),'close product');
    await mainLink('offer?product='+extra);
    await ready('#market-offer');
    await type('#market-offer input[name=sku]','INV-TEST-1');
    await press('Save private offer','#market-offer ');
    await ready('[data-market-action="offer-submit"]');
    await click('[data-market-action="offer-submit"]');
    await waitFor(async()=>(await a.request('/companies/current/offers?status=pending')).data.items[0]?.product_id===extra,'offer review');
    assert.equal((await a.request('/companies/current/offers?status=live')).data.total,1);
    await textIn('main .market-details','pending');
    await related('catalogue','offers');
    await textIn('main','Pending');
    await textIn('main','INV-TEST-1');
    await mainLink('service-areas');
    await ready('#owner-coverage');
    await press('Add area','#owner-coverage ');
    await ready('[aria-label="Remove area 2"]');
    await click('[aria-label="Remove area 2"]');
    assert.equal(await js('return document.querySelectorAll(".om-area").length'),1);
    await click('[data-destination="/distributor/public-profile"]');
    await textIn('.om-preview','[TEST] District');
    await textIn('.ol-caption','Published');
    await checkSpacing('Published business listing');
    assert.equal(await has('main .review-summary'),false);
    assert.equal(await has('.ol-banner a[href*="/storefront?company="]'),true);
    await press('Review history','main ');
    await textIn(dialog,'[TEST] isolated fixture approval');
    await press('Close',dialog+' ');
    await waitFor(async()=>!await has(dialog),'close history');
    await press('Company details','main ');
    await textIn(dialog,'Legal name');
    await press('Close',dialog+' ');
    await waitFor(async()=>!await has(dialog),'close private company details');
    await press('Withdraw marketplace inclusion','main ');
    await ready('[data-org-action="market-withdraw"]');
    await press('Cancel',dialog+' ');
    await waitFor(async()=>!await has(dialog),'cancel withdrawal');
    assert.equal((await a.request('/companies/current/os/leads')).data.published,true);
    await click('[aria-label="Refresh listing"]');
    await textIn('.ol-caption','Published');
    await mainLink('branding');
    await ready('#org-brand');
    await related('public-profile','setup');
    await ready('#org-profile');
    await related('public-profile','website');
    await textIn('main','Your company landing page');
    await ready('form[data-release="website/draft"]');
    await type('main input[name=title]','PV installation services');
    await type('main textarea[name=introduction]','Local solar installation services');
    await type('main textarea[name=about]','Residential solar installation team');
    await press('Save private draft','main ');
    await ready('main [data-private-preview]');
    const website=(await a.request('/companies/current/website')).data.website;
    assert.equal(website.content.title,'PV installation services');
    assert.ok(!website.published_version_id);
    assert.equal((await db.query('SELECT storefront_published FROM companies WHERE id=$1',[companyA])).rows[0].storefront_published,true);
    await go('/distributor/service-areas');
    await ready('.om-area');
    await type('.om-area input[name=label]',' coverage');
    await press('Save coverage','#owner-coverage ');
    await textIn(dialog,'Confirm coverage changes');
    await press('Cancel',dialog+' ');
    await waitFor(async()=>!await has(dialog),'cancel coverage changes');
    assert.equal((await a.request('/companies/current/os/leads')).data.published,true);
    await press('Save coverage','#owner-coverage ');
    await press('Confirm changes',dialog+' ');
    await textIn('main','Coverage saved');
    await go('/distributor/public-profile');
    await textIn('.om-preview','District coverage');
    await textIn('main','In review');
    assert.equal((await a.request('/companies/current/os/leads')).data.published,false);
    await press('Withdraw marketplace inclusion','main ');
    await click(dialog+' [data-org-action="market-withdraw"]');
    await textIn('.ol-status','Withdrawn');
    await ready('[data-org-action="market-request"]');
    assert.equal((await b.request('/companies/current/os/leads')).data.published,true);
    await db.query('INSERT INTO company_os_enrolment(company_id) VALUES($1)',[companyB]);
    await as(b);
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    for(const [page,selector] of [['marketplace-leads','.om-stats'],['leads',rows],['catalogue',rows],['public-profile','.om-preview'],['service-areas','.om-area']]){
      await go('/distributor/'+page);
      await ready(selector);
      await checkSpacing(page);
      if(page==='catalogue')await waitFor(async()=>!await has('.om-photo .cd-photo-skeleton'),'product images');
      await shot('mobile-'+page);
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector(".owner-marketplace").getBoundingClientRect().right<=innerWidth+1'),page+' overflow');
      if(page==='catalogue'){
        assert.equal(await has('main a[href*="/distributor/offer?"]'),false);
        await textIn('main','Plan & access');
        assert.equal(await js('return document.querySelector("#om-filters").offsetHeight'),0);
        await click('.om-toggle');
        assert.ok(await js('return document.querySelector("#om-filters").offsetHeight>0'));
      }
    }
    await go('/distributor/offers');
    await textIn('main','Published offers');
    assert.equal(await has('main a[href*="/distributor/offer?"]'),false);
    await go('/distributor/website');
    await textIn('main','Current public identity');
    assert.equal(await has('main [data-release="website/draft"]'),false);
    const draft=await stranger.request('/companies','POST',{
      name:'Fixture draft',city:'Kochi',email:'draft@example.invalid',phone:''
    });
    assert.equal(draft.status,201);
    await stranger.session();
    await as(stranger);
    await go('/distributor/public-profile');
    await textIn('.ol-status','0 of 3 setup steps saved');
    await textIn('.ol-caption','Unpublished');
    assert.equal(await has('main a[href*="/storefront?company="],main [data-org-action="submit"]'),false);
    assert.equal(await js('return document.querySelector(".ol-identity").innerText.includes("draft@example.invalid")'),false);
    await click('[aria-label="Listing tools"]');
    await click('[role="menuitem"][data-key="/distributor/setup"]');
    await ready('#org-profile');
    // A draft company follows the activation prompt path, not the active directories.
    await go('/distributor/leads');
    await textIn('.om-setup h1','My Solar Leads');
    await textIn('.om-meter','0 of 3 saved');
    await checkSpacing('Mobile leads setup');
    assert.equal(await has('main .activation-preview,main .om-results'),false);
    assert.equal(await js('return document.documentElement.scrollWidth<=innerWidth+1'),true);
    await shot('mobile-leads-setup');
    await click('.om-intro .og-primary');
    await ready('#org-profile');
    const setup=(await stranger.request('/companies/current/setup')).data;
    const profile=await stranger.request('/companies/current/onboarding/profile','PUT',{
      revision:setup.company.revision,legalName:'Fixture draft',displayName:'Fixture draft',
      businessType:'both',contactPerson:'Test owner',email:'draft@example.invalid',phone:'9000000001',
      address:'Test address',state:'Kerala',district:'Ernakulam',pin:'682001',language:'en',website:''
    });
    assert.equal(profile.status,200);
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:1440,height:900,deviceScaleFactor:1,mobile:false}});
    await go('/distributor/marketplace-leads');
    await ready('.om-stats');
    await click('[data-destination="/distributor/catalogue"]');
    await textIn('.om-setup h1','Products & services');
    await textIn('.om-meter','1 of 3 saved');
    await checkSpacing('Desktop catalogue setup');
    assert.equal(await has('main .activation-preview,main .om-results'),false);
    await textIn('.om-step[href$="step=brand"]','Next step');
    await shot('catalogue-setup');
    await mainLink('setup?step=brand');
    await ready('#org-brand');
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await go('/distributor/marketplace-leads');
    await textIn('main','Complete setup');
    await mainLink('service-areas');
    await ready('#owner-coverage');
    await press('Add area','#owner-coverage ');
    await ready('.om-area');
    assert.equal(await has('.om-area input[name=label]'),true);
  }catch(error){
    await shot('failure');
    t.diagnostic(await js('return location.pathname+location.search+" "+document.querySelector("main")?.innerText.slice(-520)+" "+document.querySelector("[role=dialog]")?.innerText.slice(-300)'));
    throw error;
  }finally{await wd('POST','/url',{url:'about:blank'});}
});
