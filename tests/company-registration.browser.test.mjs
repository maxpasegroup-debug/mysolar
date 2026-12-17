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
  const api=await app.start();
  const {mailTick}=await import('../server/mail-queue.js');
  const {go,wd,js,find,click,type,press,option,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/company-registration'});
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
    await fill('address','Sample Street, Kochi');
    await choose('State / Union territory','Kerala');
    await choose('District','Ernakulam');
    await fill('pin','682001');
    if(resume){
      await press('Finish later','.cr-actions ');
      await waitFor(()=>js('return location.pathname==="/distributor/dashboard"'),'saved private draft');
      assert.equal((await app.db.query('SELECT id FROM companies')).rowCount,0);
      await go('/distributor/setup');
      await step(1);
      assert.equal(await js('return document.querySelector(".cr-form [name=pin]").value'),'682001');
    }
    await next(2);
    await fill('listingDescription','Solar installation and maintenance.');
    await fill('serviceAreas','Kochi, Ernakulam');
    await click('.cr-options label');
    if(resume)await shot('listing-mobile');
    else await click('.cr-fields > label');
    await next(3);
    await click('.cr-options label');
    await next(4);
    await click('.cr-team label');
    await next(5);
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
