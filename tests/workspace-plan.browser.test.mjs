import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('owner reviews private products and staffing, opens Ummukulsu and updates the plan only while editable',{
  skip:!process.env.TEST_DATABASE_URL||process.env.SETUP_REVIEW_BROWSER!=='1',timeout:110000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const api=await app.start();
  const owner=app.client();
  await owner.register('workspace-plan-owner');
  const name='Sunfield Solar',email='office@example.invalid',phone='9000000001',website='https://current.example.invalid/';
  const endpoint='/companies/current/setup/sia-plan';
  const saved=async()=>(await owner.request(endpoint)).data;
  const send=async(path,body,method='PUT')=>{
    const revision=(await saved()).company.revision;
    const result=await owner.request('/companies/current/'+path,method,{revision,...body});
    assert.equal(result.status,200,JSON.stringify(result.data));
  };
  assert.equal((await owner.request('/companies','POST',{name,email,city:'Kozhikode',businessType:'both',phone})).status,201);
  await owner.session();
  const products=(await saved()).catalogue.products.map(([id])=>id);
  await send('setup/sia-plan',{plan:{products,otherProducts:'',website:'https://old.example.invalid/',
    emergencyContact:'9000000002',whatsapp:'9000000003',team:[{role:'telecaller',count:2},{role:'engineer',count:3}]}});
  await send('onboarding/profile',{legalName:name,displayName:name,businessType:'both',contactPerson:'Test owner',
    email,phone,address:'Harbour Road, West Hill',state:'Kerala',district:'Kozhikode',pin:'673001',language:'en',website});
  await send('branding',{publicName:name,logoUrl:'',primary:'#123d1c',secondary:'#141b16',accent:'#b3ed70',
    welcome:'Welcome to Sunfield',email,phone:'',appearance:'clean',requestedDomain:'',description:'Solar installers.'});
  await send('onboarding/business',{services:['solar_panels'],rooftop:true,areas:['Kozhikode'],contactMethod:'email',marketplaceRequested:true});
  await send('onboarding/submit',{},'POST');
  const pending=await saved();
  const {as,go,js,wd,shot,click,press,type}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/workspace-plan'});
  const has=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const ready=selector=>waitFor(()=>has(selector),selector);
  const resize=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
    params:{width,height:width>=1024?960:844,deviceScaleFactor:1,mobile:width<700}});
  const sizeCheck=async(width,file)=>{
    await resize(width);
    await delay(400);
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'),width+'px overflow');
    if(file==='plan'||file==='editable'){
      assert.ok(await js(`
        const links=document.querySelectorAll('[data-company-setup] a[href$="vceo?view=chat"]');
        const hero=document.querySelector('.cp-company');
        const help=hero.querySelector('.cp-help');
        if(links.length!==1||!help?.contains(links[0]))return false;
        const box=hero.getBoundingClientRect();
        return [links[0],help.querySelector('p'),help.querySelector('.vc-ummukulsu-avatar')].every(item=>{
          const rect=item.getBoundingClientRect();
          return rect.width>0&&rect.height>0&&rect.left>=box.left&&rect.right<=box.right&&
            rect.top>=box.top&&rect.bottom<=box.bottom;
        });
      `),width+'px should show one chat action, message and portrait inside the company hero');
    }
    await shot(file+'-'+width);
  };
  const openPlan=async()=>{
    await click('.cs-header a[href$="step=sia"]');
    await ready('#sia-company-plan');
  };
  try{
    await as(owner);
    await go('/distributor/setup');
    await ready('.cs-review');
    await ready('.cs-header a[href$="step=sia"] .vc-ummukulsu-avatar');
    await openPlan();
    await ready('.cs-readonly');
    assert.equal(await has('#sia-company-plan button'),false);
    assert.equal(await js('return document.querySelectorAll("[data-plan-product]").length'),10);
    assert.equal(await js('return document.querySelector("[data-plan-role=telecaller] [data-count]").textContent'),'2');
    assert.equal(await js('return document.querySelector(".cp-stats strong").textContent'),'5');
    assert.equal(await has('.cp-company .cp-help .vc-ummukulsu-avatar image'),true);
    assert.match(await js('return document.querySelector(".cp-help p").textContent'),/review status/);
    await waitFor(()=>js('return !!document.querySelector(".cp-company img")?.naturalWidth'),'plan cover');
    for(const w of [1440,1024,768,390,320])await sizeCheck(w,'plan');
    await click('.cp-company .cp-help a');
    await ready('.vc-compose textarea:enabled');
    await ready('.vc-prompts button:enabled');
    assert.equal((await saved()).company.revision,pending.company.revision);
    await go('/distributor/setup?step=sia');
    await ready('.cs-readonly');
    await click('.cs-readonly a');
    await ready('.cs-review');
    await press('Withdraw to edit','main ');
    await click('[role=dialog] [data-org-action="withdraw"]');
    await ready('.cs-activation [data-org-action="submit"]');
    await openPlan();
    await ready('[aria-label="Edit product categories"]');
    await click('[aria-label="Edit product categories"]');
    await ready('.cp-options');
    await sizeCheck(320,'products');
    await press('Cancel','[role=dialog] ');
    await waitFor(async()=>!await has('[role=dialog]'),'dismiss editor');
    const current=await saved();
    await sizeCheck(1440,'editable');
    assert.match(await js('return document.querySelector(".cp-help p").textContent'),/planning your team/);
    await click('[aria-label="Edit product categories"]');
    await ready('.cp-options');
    await delay(300);
    await shot('products-1440');
    await click('.cp-option:has([value=pumps])');
    await type('[name=otherProducts]','Solar street lights');
    await press('Team','.cp-modal ');
    await ready('[name=telecaller]');
    await delay(250);
    await shot('team-1440');
    const replace='\uE009a\uE000\uE003';
    await type('[name=telecaller]',replace+'101');
    await ready('.cp-foot [role=alert]');
    await type('[name=telecaller]',replace+'4');
    await type('[name=accountant]','1');
    await press('Review plan','.cp-foot ');
    await ready('.cp-modal [data-plan-role=accountant]');
    await press('Back','.cp-foot ');
    await ready('[name=accountant]');
    await press('Review plan','.cp-foot ');
    await ready('.cp-modal [data-plan-role=accountant]');
    assert.equal((await saved()).company.revision,current.company.revision);
    await press('Save plan','.cp-foot ');
    await ready('.cp-feedback');
    const latest=await saved();
    assert.equal(latest.company.revision,current.company.revision+1);
    assert.equal(latest.profile.website,website);
    assert.equal(latest.plan.website,website);
    assert.equal(latest.plan.whatsapp,pending.plan.whatsapp);
    assert.equal(latest.plan.emergencyContact,pending.plan.emergencyContact);
    assert.deepEqual(latest.plan.products,products.filter(id=>id!=='pumps').sort());
    assert.equal(latest.plan.otherProducts,'Solar street lights');
    assert.deepEqual(latest.plan.team,[{role:'accountant',count:1},{role:'engineer',count:3},{role:'telecaller',count:4}]);
    await go('/distributor/setup?step=sia');
    await ready('[data-plan-role=accountant]');
    assert.equal(await js('return document.querySelector(".cp-stats strong").textContent'),'8');
  }catch(error){
    await shot('failure');
    t.diagnostic(await js('return document.querySelector("main")?.innerText.slice(-480)'));
    throw error;
  }finally{await wd('POST','/url',{url:'about:blank'});}
});
