import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('operator directory, filtered pagination, decisions and recovery from concurrent edits',{
  skip:!process.env.TEST_DATABASE_URL||process.env.ADMIN_LOGIN_BROWSER!=='1',timeout:150000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  const {db}=app;
  await app.applyMigrations(db);
  const api=await app.start();
  const admin=app.client(),owner=app.client();
  await admin.register('review-operator');
  await owner.register('review-owner');
  await db.query("INSERT INTO platform_admin_grants(user_id,reason) VALUES ($1,'[TEST] independent platform reviewer')",[admin.user.id]);
  const name='Sunfield Solar',email='office@example.invalid',phone='9000000001';
  assert.equal((await owner.request('/companies','POST',{name,email,city:'Kozhikode',businessType:'both',phone})).status,201);
  await owner.session();
  const id=owner.company.id;
  const company=async()=>(await owner.request('/companies/current/setup')).data.company;
  const send=async(path,body,method='PUT')=>{
    const result=await owner.request('/companies/current/'+path,method,{revision:(await company()).revision,...body});
    assert.equal(result.status,200,JSON.stringify(result.data));
  };
  await send('onboarding/profile',{legalName:name,displayName:name,businessType:'both',contactPerson:'Test owner',
    email,phone,address:'Harbour Road, West Hill',state:'Kerala',district:'Kozhikode',pin:'673001',language:'en',website:''});
  await send('branding',{publicName:'Sunfield Energy',logoUrl:'',primary:'#123d1c',secondary:'#141b16',accent:'#b3ed70',
    welcome:'Welcome to Sunfield',email,phone:'',appearance:'clean',requestedDomain:'',description:'Local rooftop solar installers.'});
  await send('onboarding/business',{services:['solar_panels','rooftop_installation'],rooftop:true,areas:['Kozhikode'],contactMethod:'email',marketplaceRequested:true});
  await send('onboarding/submit',{},'POST');
  const list=async query=>(await admin.request('/platform/companies?'+query)).data;
  assert.equal((await list('queue=marketplace')).total,0);
  await send('onboarding/withdraw',{},'POST');
  assert.equal((await list('queue=returned')).total,0);
  await send('onboarding/submit',{},'POST');
  await db.query(`INSERT INTO companies(id,name,city,business_email,created_by,lifecycle,marketplace_status,created_at)
    SELECT gen_random_uuid(),'Harbor Energy '||n,'Kochi','sales@example.invalid',$1,'active','not_requested',now()-n*interval '1 hour'
    FROM generate_series(1,21) n`,[owner.user.id]);
  assert.equal((await list('search=%25')).total,0);
  assert.equal((await list('search=Kochi&page=3')).page,2);
  const {as,go,js,wd,shot,click,option,type}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/company-reviews'});
  const ready=selector=>waitFor(()=>js('return !!document.querySelector(arguments[0])',selector),selector);
  const text=selector=>js('return document.querySelector(arguments[0])?.innerText',selector);
  const photo=async(width,view)=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
      params:{width,height:width<700?850:940,deviceScaleFactor:1,mobile:width<700}});
    await delay(350);
    await shot(view+'-'+width);
    assert.equal(await js('return [...document.querySelectorAll("html,.platform-content-pane,main,.cr-sheet,.cr-viewport")].filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className).join(",")'),'',width+'px overflow');
  };
  const choose=async label=>{
    await click('#org-review button[aria-haspopup=listbox]');
    await option(label);
    await ready('#org-review .cr-info');
  };
  const confirm=async key=>{
    await click('#org-review button[type=submit]');
    await click('[data-confirm-decision="'+key+'"]');
    await ready('.cr-receipt');
    await waitFor(()=>js('return !document.querySelector("[role=dialog]")'),'dialog closed');
  };
  const reloadAfterSubmission=async()=>{
    await click('.cr-heading button');
    await waitFor(()=>js('return !document.querySelector(".cr-receipt") && !!document.querySelector("#org-review")'),'review refreshed');
    assert.equal((await list('queue=returned')).total,0);
  };
  try{
    await as(admin);
    await go('/platform');
    await ready('.cr-table');
    await photo(1440,'directory');
    assert.equal(await text('.company-review-total strong'),'22');
    assert.equal(await js('return document.querySelectorAll("#org-directory button[aria-haspopup=listbox]").length'),2);
    await type('#org-directory input[name=search]','Kochi');
    await click('#org-directory button[type=submit]');
    await waitFor(async()=>await text('.company-review-total strong')==='21','search by city');
    await js('window.originalFilter=document.querySelector("#org-directory")');
    await click('.cr-pages [data-slot=item]:not([data-active=true])');
    await ready('[data-admin-page-view][data-page="2"] .cr-open');
    assert.ok(await js('return document.querySelector("#org-directory")===window.originalFilter'));
    await click('.cr-name');
    await ready('.cr-back');
    await click('.cr-back');
    await ready('[data-admin-page-view][data-page="2"] .cr-open');
    assert.equal(await js('return document.querySelector("#org-directory input").value'),'Kochi');
    await click('[aria-label="Clear filters"]');
    await waitFor(async()=>await text('.company-review-total strong')==='22','clear filters');
    await type('#org-directory input[name=search]','Sunfield Energy');
    await click('#org-directory .cr-control button[aria-haspopup=listbox]');
    await option('Pending review');
    await waitFor(()=>js('return !document.querySelector(".cr-options [role=option]")'),'close lifecycle menu');
    await click('#org-directory .cr-control:nth-child(3) button[aria-haspopup=listbox]');
    await option('Pending review');
    await click('#org-directory button[type=submit]');
    await waitFor(async()=>await text('.company-review-total strong')==='1','combined filters');
    assert.equal(await js("return new URLSearchParams(location.search).get('marketplace')"),'pending');
    assert.equal(await js("return new URLSearchParams(location.search).get('lifecycle')"),'pending_review');
    await photo(1024,'filtered');
    await photo(390,'filtered');
    await photo(320,'filtered');
    await click('.cr-open');
    await ready('#org-review');
    await photo(390,'review');
    await photo(1440,'review');
    assert.ok(await js('return document.querySelector("#org-review button[type=submit]").disabled'));
    await choose('Request company corrections');
    await click('#org-review button[type=submit]');
    await waitFor(async()=> (await text('#org-review')).includes('at least 10 characters'),'required reason');
    await type('#org-review textarea','Please clarify your address.');
    await click('#org-review button[type=submit]');
    await ready('[data-confirm-decision=request_changes]');
    await photo(1440,'confirm');
    await click('.cr-confirm .cr-subtle');
    await waitFor(()=>js('return !document.querySelector("[role=dialog]")'),'cancel');
    assert.equal((await company()).lifecycle,'pending_review');
    await db.query('UPDATE companies SET revision=revision+1 WHERE id=$1',[id]);
    await click('#org-review button[type=submit]');
    await click('[data-confirm-decision=request_changes]');
    await ready('#org-review [role=alert]');
    assert.equal((await company()).lifecycle,'pending_review');
    await click('#org-review button.cr-primary');
    await ready('#org-review button[type=submit]:disabled');
    for(const [label,action] of [['Request company corrections','request_changes'],['Reject application','reject']]){
      await choose(label);
      await type('#org-review textarea','Please verify the registered\naddress.');
      await confirm(action);
      assert.equal((await company()).lifecycle,'onboarding');
      assert.equal((await list('queue=returned')).total,1);
      await send('onboarding/submit',{},'POST');
      await reloadAfterSubmission();
    }
    await choose('Approve activation');
    await confirm('approve');
    assert.equal((await company()).lifecycle,'active');
    assert.equal((await list('queue=marketplace')).total,1);
    for(const [label,action,state] of [['Return listing for corrections','return_marketplace','withdrawn'],['Reject marketplace listing','reject_marketplace','rejected']]){
      await choose(label);
      await type('#org-review textarea','Confirm public contact details.');
      await confirm(action);
      assert.equal((await company()).marketplace_status,state);
      assert.equal((await list('queue=returned')).total,1);
      await send('marketplace-request',{requested:true},'POST');
      await reloadAfterSubmission();
    }
    await choose('Approve marketplace listing');
    await confirm('approve_marketplace');
    assert.equal((await company()).storefront_published,false);
    await choose('Publish storefront');
    await confirm('publish');
    assert.equal((await company()).storefront_published,true);
    await click('.cr-evidence [data-key=storefront]');
    await ready('.cr-preview');
    await photo(1440,'storefront');
    await click('.cr-evidence [data-key=history]');
    await ready('.cr-history');
    assert.match(await text('.cr-history'),/Publish storefront/);
    await photo(1440,'history');
    await click('.cr-back');
    await ready('.cr-empty');
    await click('.cr-empty a');
    await ready('.cr-table');
    await go('/platform?queue=published');
    await ready('.cr-open');
    await photo(1440,'published');
    await photo(390,'published');
    await click('.cr-open');
    await ready('#org-review');
    await choose('Unpublish storefront');
    await type('#org-review textarea','Confirm updated public contact.');
    await confirm('unpublish');
    assert.equal((await company()).storefront_published,false);
    await choose('Suspend company');
    await type('#org-review textarea','Verify contact information with owner.');
    await confirm('suspend');
    assert.equal((await db.query('SELECT lifecycle FROM companies WHERE id=$1',[id])).rows[0].lifecycle,'suspended');
    await choose('Reactivate company');
    await confirm('reactivate');
    const restored=await company();
    assert.equal(restored.lifecycle,'active');
    assert.equal(restored.storefront_published,false);
  }catch(error){
    await shot('failure');
    t.diagnostic(await text('main'));
    throw error;
  }finally{await wd('POST','/url',{url:'about:blank'});}
});
