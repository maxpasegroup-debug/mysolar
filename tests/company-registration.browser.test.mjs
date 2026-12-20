import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import nodemailer from 'nodemailer';
import {mockSignupMail} from './helpers/identity.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Business signup submits exactly one company per owner, in place or from a saved draft',{
  skip:!process.env.TEST_DATABASE_URL||process.env.SIGNUP_BROWSER!=='1',timeout:95000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const mail=mockSignupMail(t,nodemailer);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_PROVIDER:'cohere',
    SIA_MODEL:'command-a-plus-05-2026',COHERE_API_KEY:'offline-fixture',SETUP_PHOTON_URL:'https://photon.komoot.io/reverse'});
  const api=await app.start();
  const {mailTick}=await import('../server/mail-queue.js');
  const {go,wd,js,find,click,type,press,option,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/company-registration'});
  const cdp=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd,params});
  const origin='http://127.0.0.1:'+webPort;
  const request=globalThis.fetch;
  let delayLookup=false,releaseLookup,delayDescription=false,releaseDescription;
  const descriptions=[];
  const suggestion='Sample Sun Energy എറണാകുളത്തെ സോളാർ സ്ഥാപനം ആണ്. കൊച്ചിയിൽ സോളാർ പാനലുകൾ സ്ഥാപിക്കുന്നു.';
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url==='https://api.cohere.com/v2/chat'){
      descriptions.push(JSON.parse(options.body));
      if(delayDescription)await new Promise(resolve=>{releaseDescription=resolve;});
      return Response.json({finish_reason:'COMPLETE',message:{content:[{type:'text',text:JSON.stringify({description:suggestion})}]}});
    }
    if(url instanceof URL && url.hostname==='photon.komoot.io'){
      if(delayLookup)await new Promise(resolve=>{releaseLookup=resolve;});
      return Response.json({features:[{properties:{countrycode:'IN',street:'Princess Street',city:'Kochi',
        district:'Fort Kochi',postcode:'682001',name:'Another company'}}]});
    }
    return request(url,options);
  });
  await cdp('Network.enable',{});
  await cdp('Network.setBlockedURLs',{urls:['*://www.openstreetmap.org/*','*://tile.openstreetmap.org/*']});
  const address=()=>js(`
    const form=document.querySelector('.cr-form');
    return ['address','state','district','pin'].map(name=>form.elements.namedItem(name)?.value);
  `);
  const fill=(name,value)=>type('#onboarding-dialog [name="'+name+'"]',value);
  const step=async index=>{
    await waitFor(()=>js('return document.querySelector("[data-company-registration]")?.dataset.companyRegistration===arguments[0]',String(index)),'company step '+index,5500);
    assert.ok(await js('const d=document.querySelector("#onboarding-dialog");return d.scrollWidth<=d.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1'));
  };
  const choose=async(label,item)=>{await click('.cr-select button[aria-label="'+label+'"]');await option(item);};
  const selectLanguage=async(label,viewport)=>{
    const trigger='.cr-select button[aria-label="Preferred language"]';
    await click(trigger);
    await waitFor(()=>js(`
      const button=document.querySelector(arguments[0]);
      const list=document.querySelector('#onboarding-dialog [role="listbox"]');
      if(!list) return false;
      const bounds=list.getBoundingClientRect();
      return bounds.height>0 && bounds.top>=0 && bounds.bottom<=button.getBoundingClientRect().top+1;
    `,trigger),'language options above the field');
    await shot('language-menu-'+viewport);
    assert.deepEqual(await js(`
      const card=document.querySelector('.cr-card');
      return [card,...card.querySelectorAll('.signup-body,.cr-form,.cr-fields')]
        .filter(el=>el.scrollHeight>el.clientHeight+1 && getComputedStyle(el).overflowY!=='visible')
        .map(el=>el.className);
    `),[],'The company card should fit its fields without an internal scrollbar');
    await option(label);
    assert.ok(await js('return document.querySelector(arguments[0]).textContent.includes(arguments[1])',trigger,label));
  };
  const next=async index=>{await click('.cr-actions button[type=submit]');await step(index);};
  for(const resume of [true,false]){
   try{
    await go('/distributor/login');
    await click('#signin-dialog a[href^="#/register"]');
    await fill('name','Sample Owner');
    const companyName=resume?'Sample Sun Energy':'Sample Spring Solar';
    const email=resume?'stepper@example.invalid':'direct@example.invalid';
    await fill('companyName',companyName);
    await fill('email',email);
    await fill('password','Signup1!'+randomUUID());
    await click('#onboarding-dialog button[type=submit]');
    await find('#onboarding-dialog [name=otp]');
    await mailTick();
    const code=mail.at(-1).text.match(/\b\d{6}\b/)[0];
    if(await js('return !!document.querySelector(".signup-policies input")'))await click('.signup-policies label');
    await fill('otp',code);
    await step(0);
    await find('[name=emergencyContact]');
    const viewport=resume?{width:390,height:844}:{width:1366,height:768};
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{...viewport,deviceScaleFactor:1,mobile:resume}});
    if(!resume){
      const layout=await js(`
        const dialog=document.querySelector('#onboarding-dialog');
        const button=dialog.querySelector('.cr-actions button[type=submit]').getBoundingClientRect();
        return {overflow:dialog.scrollHeight-dialog.clientHeight,scrollTop:dialog.scrollTop,
          continueVisible:button.height>0 && button.top>=0 && button.bottom<=innerHeight};
      `);
      assert.ok(layout.overflow<=1,'Desktop company dialog overflows by '+layout.overflow+'px');
      assert.equal(layout.scrollTop,0,'The desktop dialog should start at the top');
      assert.ok(layout.continueVisible,'Continue should be fully visible without scrolling');
    }
    assert.equal(await js('return location.pathname'),'/distributor/login');
    assert.equal(await js('return document.querySelector(".cr-form [name=name]").value'),companyName);
    await shot('business');
    await choose('Business type','Installer / EPC');
    await fill('emergencyContact','0000000000');
    await selectLanguage(resume?'Malayalam':'Tamil',resume?'mobile':'desktop');
    await next(1);
    if(resume){
      await cdp('Browser.setPermission',{origin,permission:{name:'geolocation'},setting:'denied'});
      await click('.cr-locate');
      await waitFor(()=>js('return document.querySelector(".cr-location").textContent.includes("Allow location")'),'location permission message');
      await cdp('Browser.setPermission',{origin,permission:{name:'geolocation'},setting:'granted'});
      await cdp('Emulation.setGeolocationOverride',{latitude:9.9667,longitude:76.2425,accuracy:10});
      await click('.cr-locate');
      await waitFor(async()=>(await address())[3]==='682001','address from location');
      const detected=['Princess Street, Fort Kochi, Kochi','Kerala','Ernakulam','682001'];
      assert.deepEqual(await address(),detected);
      await shot('location-mobile');
      await click('.cr-map-hide');
      await press('Finish later','.cr-actions ');
      await waitFor(()=>js('return location.pathname==="/distributor/dashboard"'),'saved private draft');
      assert.equal((await app.db.query('SELECT id FROM companies')).rowCount,0);
      await go('/distributor/setup');
      await step(1);
      assert.deepEqual(await address(),detected);
    }else{
      await choose('State / Union territory','Kerala');
      await choose('District','Ernakulam');
      await fill('pin','682001');
      delayLookup=true;
      await click('.cr-locate');
      await waitFor(()=>!!releaseLookup,'address lookup started');
      await fill('address','Sample Street, Kochi');
      releaseLookup();
      await waitFor(()=>js('return document.querySelector(".cr-location").textContent.includes("Location found")'),'address lookup finished');
      assert.deepEqual(await address(),['Sample Street, Kochi','Kerala','Ernakulam','682001']);
      await click('.cr-map-hide');
    }
    await next(2);
    const description=()=>js("return document.querySelector('.cr-form [name=listingDescription]').value");
    assert.equal(await js("return !!document.querySelector('.cr-description select,.cr-description [aria-haspopup=listbox]')"),false);
    if(!resume){
      await shot('listing-desktop');
      delayDescription=true;
      await click('.cr-generate');
      await waitFor(()=>!!releaseDescription,'description request started');
      assert.match(descriptions.at(-1).messages[0].content,/Tamil/);
      assert.deepEqual(JSON.parse(descriptions.at(-1).messages[1].content).services,[]);
    }
    await fill('listingDescription','Solar installation and maintenance.');
    if(!resume){
      releaseDescription();
      await waitFor(()=>js("return !document.querySelector('.cr-generate').disabled"),'typing cancels generation');
      assert.equal(await description(),'Solar installation and maintenance.');
    }
    await fill('serviceAreas','Kochi, Ernakulam');
    await click('.cr-options label');
    if(resume){
      assert.equal(descriptions.length,0);
      await click('.cr-generate');
      await waitFor(async()=>(await description()).length===300,'300-character Ummukulsu suggestion');
      assert.ok((await description()).startsWith(suggestion));
      assert.match(descriptions[0].messages[0].content,/exactly 300 characters/);
      assert.equal(descriptions.length,1);
      assert.match(descriptions[0].messages[0].content,/Malayalam/);
      assert.deepEqual(JSON.parse(descriptions[0].messages[1].content),{
        name:companyName,businessType:'Solar installer / EPC',district:'Ernakulam',
        services:['Solar panels'],serviceAreas:['Kochi','Ernakulam']
      });
      await waitFor(()=>js("return !document.querySelector('.cr-generate').getAnimations({subtree:true}).length"),'description button ready');
      assert.ok(await js("const box=document.querySelector('.cr-description textarea');return box.scrollHeight<=box.clientHeight+1"),'whole description fits');
      await shot('listing-mobile');
      await click('.cr-description-footer button');
      assert.equal(await description(),'Solar installation and maintenance.');
      await click('.cr-generate');
      await waitFor(async()=>(await description()).length===300,'regenerate without a length picker');
    }else{
      assert.equal(await description(),'Solar installation and maintenance.');
      await click('button[aria-label="Find service areas on map"]');
      const radius='.sa-search .auth-field:nth-child(2) input';
      await click(radius);
      await type(radius,'12000');
      await click('.sa-find');
      await click('.sa-bulk');
      assert.ok(await js('return Number(document.querySelector(".sa-foot strong").textContent)>20'));
      await click('.sa-apply');
      await click('.cr-fields > label');
    }
    await next(3);
    await click('.cr-options label');
    await next(4);
    await click('.cr-team label');
    await next(5);
    if(resume)assert.ok(await js("return document.querySelector('.cr-review').textContent.includes(arguments[0])",suggestion));
    await click('[aria-label="Edit Team"]');
    await step(4);
    await next(5);
    await click('.cr-fields label');
    if(!resume)assert.equal(await js('return location.pathname'),'/distributor/login');
    await shot(resume?'review-mobile':'review-desktop');
    await next('complete');
    const result=await app.db.query(`SELECT c.lifecycle,c.marketplace_status,c.storefront_published,m.role_id,p.pin_code,p.language,p.business_preset,b.public_email,w.plan
      FROM companies c JOIN company_profiles p ON p.company_id=c.id JOIN company_memberships m ON m.company_id=c.id
      JOIN company_branding b ON b.company_id=c.id JOIN company_workspace_plans w ON w.company_id=c.id WHERE c.business_email=$1`,[email]);
    assert.equal(result.rowCount,1);
    if(!resume){
      const {rows:[profile]}=await app.db.query('SELECT p.service_areas FROM company_business_profiles p JOIN companies c ON p.company_id=c.id WHERE c.business_email=$1',[email]);
      assert.ok(profile.service_areas.length>20);
      assert.deepEqual(profile.service_areas.slice(0,2),['Kochi','Ernakulam']);
      assert.equal(profile.service_areas.filter(name=>name==='Kochi').length,1);
    }
    const {plan,...company}=result.rows[0];
    assert.deepEqual(company,{lifecycle:'pending_review',marketplace_status:resume?'not_requested':'pending',storefront_published:false,
      role_id:'owner',pin_code:'682001',language:resume?'ml':'ta',business_preset:'installer',public_email:email});
    assert.equal(plan.products.length,1);
    assert.equal(plan.team.length,1);
    await press('Open business Home');
    await waitFor(()=>js('return location.pathname==="/distributor/dashboard"'),'business Home');
    if(resume){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.clearDeviceMetricsOverride',params:{}});
      await wd('DELETE','/cookie');
    }
   }catch(error){
    t.diagnostic(await js('return location.pathname+" "+document.body.innerText.slice(-460)'));
    if(await js('return !!document.querySelector(".cr-form")'))await shot('diagnostic');
    throw error;
   }
  }
});
