import test from 'node:test';
import assert from 'node:assert/strict';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockSignupMail,verifiedRegister} from './helpers/identity.mjs';
import nodemailer from 'nodemailer';
import {randomUUID} from 'node:crypto';

test('private demo in production Next on desktop and mobile',{
  skip:!process.env.TEST_DATABASE_URL||process.env.PRIVATE_DEMO_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort(),origin='http://127.0.0.1:'+webPort;
  const env=await isolatedApp(t,{origin});
  await env.applyMigrations(env.db);
  const email='private-preview@example.invalid',password='Demo!7'+randomUUID();
  process.env.PRIVATE_DEMO_EMAIL=email;
  const mail=mockSignupMail(t,nodemailer);
  const api=await env.start();
  const user=env.client();
  const signup=await verifiedRegister(user,{name:'Sample account',companyName:'Sample Solar',email,password,accountType:'business'},env.db,mail);
  assert.equal(signup.status,201,JSON.stringify(signup.data));
  assert.equal((await user.session()).data.privateDemo,true);
  assert.equal((await user.request('/auth/logout','POST',{})).status,200);
  const {go,click,find,js,wd,press,type,option,shot}=await workspaceBrowser(t,{api,webPort,artifactDirectory:'.verification/private-demo'});
  try {
    await go('/distributor/login');
    await type('#account-login [name=email]',email);
    await type('#account-login [name=password]',password);
    await click('#account-login button[type=submit]');
    await find('[data-demo-ref="ENQ-1001"]');
    await waitFor(()=>js('return document.querySelector(".pd-current").getBoundingClientRect().width>0'),'progress visible');
    assert.ok(await js('return document.querySelector(".pd-customer-heading").getBoundingClientRect().top-document.querySelector(".pd-top").getBoundingClientRect().bottom>=16'));
    await shot('customer');
    await click('.pd-stats button');
    await waitFor(()=>js('return document.querySelector(".pd-stats button").getAttribute("aria-pressed")==="true"'),'filter selected');
    await click('.pd-stats button');
    await click('.pd-tools [role=button][aria-label*="2"]');
    await find('[data-demo-ref="ENQ-1009"]');
    for(const section of ['quotations','orders','projects','invoices','service','notifications']){
      await click('[data-demo-section='+section+']');
      await waitFor(()=>js(`const title=document.querySelector('.pd-customer-heading h1')?.textContent;
        return title && document.querySelector('[data-demo-section="'+arguments[0]+'"]').textContent.includes(title)`,section),section+' title');
    }
    await click('[data-demo-role=owner]');
    await find('[data-demo-ref="LED-1001"]');
    await click('[data-demo-section=invoices]');
    await find('[data-demo-ref="INV-1001"]');
    await type('input[aria-label="Search records"]','INV-1042');
    await click('[data-demo-ref="INV-1042"]');
    await find('[role=dialog]');
    await press('Done');
    await click('[data-demo-role=admin]');
    await find('[data-demo-ref="ORG-1001"]');
    await click('[data-demo-section=products]');
    await find('[data-demo-ref="PRD-1001"]');
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await waitFor(()=>js('return window.innerWidth===390'),'mobile layout');
    await find('.pd-mobile-sections button');
    await shot('admin-mobile');
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth'));
    await click(".pd-mobile-sections button");
    await option("Companies");
    await find('[data-demo-ref="ORG-1001"]');
    await click('[data-demo-role=owner]');
    await find('[data-demo-ref="LED-1001"]');
    await go('/platform');
    await find('[data-demo-ref="ENQ-1001"]');
    await find('.pd-customer-heading');
    await shot('customer-mobile');
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth'));
    await press('Sign out');
    await find('#account-login [name=email]');

    // Reproduce an existing Business login that still needs to verify its address.
    await env.db.query('UPDATE users SET email_verified_at=NULL WHERE email=$1',[email]);
    await type('#account-login [name=email]',email);
    await type('#account-login [name=password]',password);
    await click('#account-login button[type=submit]');
    await press('Send verification email');
    const {mailTick}=await import('../server/mail-queue.js');
    const verification=await waitFor(async()=>{
      await mailTick();
      return mail.find(message=>message.text.includes('verification='));
    },'test verification email');
    const link=new URL(verification.text.match(/https?:\/\/[^\s]+verification=[\w-]+/)[0]);
    assert.equal(link.origin,origin);
    await go(link.pathname+link.search+link.hash);
    await press('Confirm email');
    await find('[data-demo-ref="ENQ-1001"]');
  } catch(error) {
    await shot('failure');
    t.diagnostic(await js('return location.pathname+" "+document.body.innerText.slice(0,300)'));
    throw error;
  }
});
