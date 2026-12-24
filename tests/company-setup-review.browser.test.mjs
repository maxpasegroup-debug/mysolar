import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('company review shows saved setup and keeps pending details locked until confirmed withdrawal',{
  skip:!process.env.TEST_DATABASE_URL||process.env.SETUP_REVIEW_BROWSER!=='1',timeout:110000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const api=await app.start();
  const owner=app.client();
  await owner.register('setup-review-owner');
  const name='Sunfield Solar',email='office@example.invalid';
  const saved=async()=>(await owner.request('/companies/current/setup')).data;
  const send=async(path,body,method='PUT')=>{
    const revision=(await saved()).company.revision;
    const result=await owner.request('/companies/current/'+path,method,{revision,...body});
    assert.equal(result.status,200,JSON.stringify(result.data));
  };
  assert.equal((await owner.request('/companies','POST',{name,email,city:'Kozhikode',businessType:'both',phone:''})).status,201);
  await owner.session();
  await send('onboarding/profile',{legalName:name,displayName:name,businessType:'both',contactPerson:'Test owner',
    email,phone:'9000000001',address:'Harbour Road, West Hill',state:'Kerala',district:'Kozhikode',pin:'673001',language:'en',website:''});
  await send('branding',{publicName:name,logoUrl:'',primary:'#601c2b',secondary:'#292b29',accent:'#d8ab55',
    welcome:'Welcome to Sunfield',email:'solar@example.invalid',phone:'',appearance:'clean',requestedDomain:'',
    description:'We supply solar equipment and install rooftop systems for homes and businesses in Kozhikode. Tell us where you plan to install the system, how much electricity you use and when you want to start. For upgrades, include details of your existing equipment.'});
  const areas=['West Hill','Palazhi','Kovur','Nellikkode','Thondayad','Kallai','Puthiyara','Nadakkavu','Kottooli',
    'Mavoor','Feroke','Ramanattukara','Beypore','Chelavoor','Panniyankara','Elathur','Olavanna','Devagiri'];
  await send('onboarding/business',{services:['solar_panels','inverters','batteries','maintenance','rooftop_installation','energy_consultation'],
    rooftop:true,areas,contactMethod:'email',marketplaceRequested:true});
  await send('onboarding/submit',{},'POST');
  const pending=await saved();
  const {as,go,js,wd,shot,click,press,type,option}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/setup-review'});
  const has=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const ready=selector=>waitFor(()=>has(selector),selector);
  const closed=()=>waitFor(async()=>!await has('[role="dialog"]'),'close dialog');
  const text=selector=>js('return document.querySelector(arguments[0])?.innerText',selector);
  const size=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
    params:{width,height:width>=1024?960:844,deviceScaleFactor:1,mobile:width<700}});
  const checkDetails=async mode=>{
    await ready('#org-profile.co-'+mode);
    for(const width of [1440,1024,768,390,320]){
      await size(width);
      await delay(300);
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'),width+'px company '+mode+' overflow');
      if(mode==='editor'){
        assert.equal(await js('return document.querySelectorAll(".co-choice").length'),4);
        assert.ok(await js('return [...document.querySelectorAll(".co-choice")].every(el=>el.clientWidth>=115)'),
          width+'px workspace choices are readable');
        assert.ok(await js('return [...document.querySelectorAll(".co-editor .og-field")].every(el=>el.clientWidth>=180)'),
          width+'px fields have space for values');
      }
      await shot('details-'+mode+'-'+width);
    }
  };
  const checkCoverage=async mode=>{
    await ready((mode==='summary'?'section':'form')+'#org-business');
    await ready('.cv-locations');
    const names=()=>js('return Array.from(document.querySelectorAll(".cv-locations li"),el=>el.textContent.trim())');
    assert.deepEqual(await names(),areas);
    assert.equal(await js('return document.querySelectorAll(".cv-service").length'),6);
    for(const width of [1440,1024,768,390,320]){
      await size(width);
      await delay(300);
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'),width+'px coverage overflow');
      assert.ok(await js('return [...document.querySelectorAll(".cv-service")].every(el=>el.scrollWidth<=el.clientWidth+1)'),
        width+'px service label overflow');
      await shot('coverage-'+mode+'-'+width);
    }
    await type('.cv-search input','PALA');
    await waitFor(async()=>JSON.stringify(await names())==='["Palazhi"]','filter coverage');
    await click('.cv-clear');
    assert.deepEqual(await names(),areas);
  };
  const identityTab=async(label,field)=>{
    await press(label,'.pi-tabs ');
    await ready('#org-brand [name="'+field+'"]');
  };
  const checkPreview=async container=>{
    const palette=await js(`const card=document.querySelector(arguments[0]+' .pi-store');
      return [getComputedStyle(card.querySelector('.pi-tagline')).backgroundColor,
        getComputedStyle(card.querySelector('h3')).color,getComputedStyle(card.querySelector('.pi-scene')).borderBottomColor,
        getComputedStyle(card.querySelector('.pi-copy p')).color]`,container);
    assert.deepEqual(palette,['rgb(18, 61, 28)','rgb(18, 61, 28)','rgb(179, 237, 112)','rgb(20, 27, 22)']);
  };
  try{
    await as(owner);
    await go('/distributor/branding');
    await ready('fieldset:disabled #org-brand');
    assert.equal(await has('#org-brand button[type=submit]'),false);
    await waitFor(()=>js('return !!document.querySelector(".pi-scene img")?.naturalWidth'),'preview image');
    for(const width of [1440,1024,768,390,320]){
      await size(width);
      await delay(350);
      if(width===1440)await checkPreview('.pi-preview');
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'),width+'px identity overflow');
      await shot('identity-'+width);
    }
    await press('Preview','.pi-profile ');
    await ready('[role=dialog] .pi-copy');
    assert.match(await text('[role=dialog] .pi-copy'),/Welcome to Sunfield/);
    await delay(300);
    await checkPreview('[role=dialog]');
    await shot('identity-preview');
    await press('Close','[role=dialog] ');
    await closed();
    await identityTab('Style','primary');
    assert.ok(await js('return document.querySelector("#org-brand [name=primary]").matches(":disabled")'));
    await identityTab('Map & domain','publicLongitude');
    assert.equal((await saved()).company.revision,pending.company.revision);
    await go('/distributor/setup');
    await ready('.cs-review');
    assert.equal(await js('return document.querySelectorAll(".cs-step[data-saved=true]").length'),3);
    assert.equal(await js('return document.querySelectorAll(".cs-states [data-tone=pending]").length'),2);
    assert.match(await text('.cs-profiles'),/solar@example.invalid/);
    assert.match(await text('.cs-timeline'),/Marketplace preference recorded/);
    for(const width of [1440,1024,768,390,320]){
      await size(width);
      await waitFor(()=>js('return !!document.querySelector(".cs-art img")?.naturalWidth'),'review artwork');
      await delay(300);
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'),width+'px overflow');
      await shot('pending-'+width);
    }
    await press('View all 18','main ');
    await ready('[role=dialog] .cs-chips');
    await delay(300);
    await shot('areas-320');
    assert.equal(await js('return document.querySelectorAll("[role=dialog] .cs-chip").length'),areas.length);
    await press('Close','[role=dialog] ');
    await closed();
    await press('Withdraw to edit','main ');
    await ready('[role=dialog] [data-org-action="withdraw"]');
    await delay(300);
    await press('Cancel','[role=dialog] ');
    await closed();
    assert.equal((await saved()).company.revision,pending.company.revision);
    await click('.cs-step[href$="step=profile"]');
    await ready('.cs-readonly');
    await waitFor(()=>js('return !!document.querySelector(".co-banner img")?.naturalWidth'),'company artwork');
    await checkDetails('summary');
    assert.equal(await has('#org-profile :is(input,select,button,textarea)'),false);
    assert.match(await text('.co-summary'),/Combined sales & installation/);
    assert.doesNotMatch(await text('.co-summary'),/Dealer \/ retailer/);
    for(const value of [name,email,'Kozhikode','Kerala','673001','India','Test owner','9000000001']){
      assert.ok((await text('.co-summary')).includes(value),value);
    }
    await click('.cs-readonly a[href$="step=review"]');
    await ready('.cs-review');
    await click('.cs-step[href$="step=brand"]');
    await ready('fieldset:disabled #org-brand');
    await click('.cs-step[href$="step=business"]');
    await ready('.cs-readonly');
    await checkCoverage('summary');
    assert.equal(await has('#org-business :is([type=submit], [name=services], .cv-switch, .og-action)'),false);
    assert.match(await text('.cv-offerings'),/Available/);
    assert.match(await text('.cv-market'),/Requested/);
    assert.equal((await saved()).company.revision,pending.company.revision);
    await click('.cs-step[href$="step=review"]');
    await ready('.cs-review');
    await press('Withdraw to edit','main ');
    await click('[role=dialog] [data-org-action="withdraw"]');
    await ready('.cs-activation [data-org-action="submit"]');
    assert.equal((await saved()).company.lifecycle,'onboarding');
    await click('.cs-step[href$="step=profile"]');
    await checkDetails('editor');
    await size(1440);
    await click('.co-choice:has([value=dealer])');
    await ready('.co-choice input[value=dealer]:checked');
    await type('#org-profile [name=website]','http://example.invalid');
    await press('Save and continue','#org-profile ');
    await waitFor(async()=>!!(await text('#org-profile'))?.includes('complete HTTPS'),'website validation');
    const replace='\uE009a\uE000\uE003';
    await type('#org-profile [name=website]',replace+'https://example.invalid');
    await click('#org-profile button[aria-haspopup=listbox]');
    await option('മലയാളം');
    const state='.co-region:nth-child(1) input[role=combobox]';
    const district='.co-region:nth-child(2) input[role=combobox]';
    await type(state,replace+'Tamil');
    await option('Tamil Nadu');
    await waitFor(()=>js('return document.querySelector(arguments[0]).value===""',district),'clear previous district');
    await type(state,replace+'Keral');
    await option('Kerala');
    await type(district,'Other');
    await option('Other / district not listed');
    await type('#org-profile [name=districtOther]','New district');
    await press('Save and continue','#org-profile ');
    await ready('#org-brand [name=publicName]');
    const profile=(await saved()).profile;
    assert.equal(profile.business_preset,'dealer');
    assert.equal(profile.business_type,'distributor');
    assert.equal(profile.district,'New district');
    assert.equal(profile.state,'Kerala');
    assert.equal(profile.language,'ml');
    assert.equal(profile.website,'https://example.invalid/');
    await go('/distributor/setup?step=profile');
    await ready('#org-profile [name=districtOther]');
    assert.equal(await js('return document.querySelector("#org-profile [name=districtOther]").value'),'New district');
    await type(district,replace+'Kozhi');
    await option('Kozhikode');
    assert.equal(await has('#org-profile [name=districtOther]'),false);
    await press('Save and continue','#org-profile ');
    await ready('#org-brand [name=publicName]');
    assert.equal((await saved()).profile.district,'Kozhikode');
    await delay(300);
    await shot('identity-edit');
    await identityTab('Style','primary');
    await js(`const input=document.querySelector('#org-brand [name=primary]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'#16334d');
      input.dispatchEvent(new Event('input',{bubbles:true}));`);
    await waitFor(()=>js('return getComputedStyle(document.querySelector(".pi-tagline")).backgroundColor==="rgb(22, 51, 77)"'),
      'custom colour reflected in storefront preview');
    await press('Reset to defaults','#org-brand ');
    await waitFor(async()=>!!(await text('.pi-preview'))?.includes('Good energy starts here.'),'preview defaults');
    await checkPreview('.pi-preview');
    assert.equal((await saved()).brand.welcome_text,'Welcome to Sunfield');
    await go('/distributor/branding');
    await ready('#org-brand [name=publicName]');
    await type('#org-brand [name=publicName]',' Kerala');
    await waitFor(async()=>!!(await text('.pi-preview'))?.includes('Sunfield Solar Kerala'),'live preview');
    await identityTab('Style','logoUrl');
    await click('#org-brand [aria-haspopup=listbox]');
    await option('Warm neutral');
    await delay(250);
    await checkPreview('.pi-preview');
    await shot('identity-style');
    await identityTab('Map & domain','publicLatitude');
    await type('#org-brand [name=publicLatitude]','11.25');
    await press('Save brand','#org-brand ');
    await waitFor(async()=>!!(await text('#org-brand'))?.includes('Enter a longitude'),'paired coordinates');
    await type('#org-brand [name=publicLongitude]','75.77');
    await type('#org-brand [name=requestedDomain]','sunfield.example');
    await shot('identity-location');
    await identityTab('Profile','publicName');
    await press('Save brand','#org-brand ');
    await ready('#org-business');
    const edited=await saved();
    assert.equal(edited.brand.public_name,'Sunfield Solar Kerala');
    assert.equal(edited.brand.primary_color,pending.brand.primary_color);
    assert.equal(edited.brand.accent_color,pending.brand.accent_color);
    assert.equal(edited.brand.appearance,'warm');
    assert.equal(Number(edited.brand.public_latitude),11.25);
    assert.equal(Number(edited.brand.public_longitude),75.77);
    assert.equal(edited.brand.requested_domain,'sunfield.example');
    await checkCoverage('editor');
    await press('Edit areas','.cv-areas ');
    await ready('[role=dialog] textarea[name=areas]');
    await delay(300);
    await shot('coverage-dialog-320');
    await type('[role=dialog] textarea[name=areas]',replace);
    await waitFor(async()=>!!(await text('.cv-dialog'))?.includes('Add at least one service area.'),'empty area validation');
    await press('Cancel','[role=dialog] ');
    await closed();
    await size(1440);
    await press('Edit areas','.cv-areas ');
    await ready('[role=dialog] textarea[name=areas]');
    await delay(300);
    await shot('coverage-dialog-1440');
    await type('[role=dialog] textarea[name=areas]','\uE009\uE010\uE000\nPalazhi\nThondayad West');
    await press('Apply areas','[role=dialog] ');
    await closed();
    await waitFor(()=>js('return document.querySelectorAll(".cv-locations li").length===19'),'duplicate area removed');
    assert.deepEqual((await saved()).business.service_areas,areas);
    const service=id=>click('.cv-service:has(input[value="'+id+'"])');
    for(const id of edited.business.services)await service(id);
    await press('Save and continue','#org-business ');
    await waitFor(async()=>!!(await text('#org-business'))?.includes('Select at least one product or service.'),'empty services validation');
    assert.equal((await saved()).company.revision,edited.company.revision);
    await service('solar_panels');
    await service('inverters');
    await click('.cv-method:has(input[value=phone])');
    await ready('.cv-notice');
    assert.match(await text('.cv-notice'),/public phone number/);
    await click('.cv-offerings .cv-switch');
    await click('.cv-market .cv-switch');
    await press('Save and continue','#org-business ');
    await ready('.cs-review');
    const coverage=(await saved()).business;
    assert.deepEqual(coverage.services,['solar_panels','inverters']);
    assert.deepEqual(coverage.service_areas,[...areas,'Thondayad West']);
    assert.equal(coverage.rooftop_available,false);
    assert.equal(coverage.preferred_contact,'phone');
    assert.equal(coverage.marketplace_requested,false);
    await go('/distributor/setup?step=business');
    await ready('.cv-method input[value=phone]:checked');
    assert.equal(await js('return document.querySelectorAll(".cv-locations li").length'),19);
    assert.equal(await js('return document.querySelectorAll(".cv-service input:checked").length'),2);
    await click('.cs-step[href$="step=brand"]');
    await ready('#org-brand [name=phone]');
    await type('#org-brand [name=phone]','9000000002');
    await press('Save brand','#org-brand ');
    await ready('.cv-method input[value=phone]:checked');
    assert.equal(await has('.cv-notice'),false);
    await click('.cs-step[href$="step=review"]');
    await ready('.cs-activation [data-org-action="submit"]');
    await click('.cs-activation [data-org-action="submit"]');
    await waitFor(async()=>!!(await text('.cs-activation'))?.includes('Withdraw to edit'),'submitted for review again');
    assert.equal((await saved()).company.lifecycle,'pending_review');
    await click('.cs-step[href$="step=business"]');
    await ready('section#org-business .cv-grid');
    assert.equal(await js('return document.querySelectorAll(".cv-service").length'),2);
    assert.match(await text('.cv-market'),/Not requested/);
    assert.match(await text('.cv-offerings'),/Unavailable/);
    assert.match(await text('.cv-offerings'),/Phone/);
    await click('.cs-step[href$="step=review"]');
    await ready('.cs-review');
    await click('.cs-timeline button');
    await waitFor(()=>js('return document.querySelectorAll(".cs-timeline li").length>3'),'expand events');
  }catch(error){
    await shot('failure');
    t.diagnostic((await text('main'))?.slice(-470));
    throw error;
  }finally{await wd('POST','/url',{url:'about:blank'});}
});
