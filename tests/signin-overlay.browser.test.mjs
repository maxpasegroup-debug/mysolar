import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('guest sign-in keeps the landing page and never renders workspace navigation', {
  skip:!process.env.TEST_DATABASE_URL || process.env.SIGNUP_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {go,click,press,js,wd,shot,type}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/signin-overlay'
  });
  async function checkLogin(audience){
    await waitFor(()=>js(`
      const login=document.querySelector('#signin-dialog[open] .auth-login');
      return login?.dataset.audience===arguments[0] && login.querySelector('#account-login [name=email]');
    `,audience),audience+' sign-in modal');
    assert.equal(await js(`return !!document.querySelector(
      '.sidebar,.workspace,.workspace-header,.business-bottom-nav,.customer-desktop-shell,body.distributor-os,body.business-workspace-screen'
    )`),false);
    assert.equal(await js("return document.querySelectorAll('#signin-dialog').length"),1);
  }
  for(const width of [1440,390]){
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
      width,height:850,deviceScaleFactor:1,mobile:width<800
    }});
    await go('/');
    await waitFor(()=>js("return !!document.querySelector('.lp-sia-examples button')"),'owner assistant examples');
    await js("document.querySelector('#lp-sia').scrollIntoView({block:'center',behavior:'instant'})");
    await waitFor(()=>js(`
      const section=document.querySelector('#lp-sia');
      return section.querySelector('.lp-sia-mascot').naturalWidth && document.fonts.status==='loaded'
        && getComputedStyle(section.querySelector('.lp-sia-ask')).opacity==='1';
    `),'owner assistant portrait and chat');
    await shot('assistant-'+width);
    for (const [topic,question] of [['Today','site visits'],['Customers','new solar customer'],['Invoices','solar invoice']]){
      await press(topic,'.lp-sia-topics ');
      await waitFor(()=>js(`
        const selected=document.querySelectorAll('.lp-sia-examples [aria-pressed=true]');
        return selected.length===1 && selected[0].textContent===arguments[0]
          && document.querySelector('.lp-sia-ask')?.textContent.includes(arguments[1])
          && !document.querySelector('.lp-sia-reply');
      `,topic,question),topic+' example question');
    }
    await click('.lp-sia-send');
    await waitFor(()=>js("return !!document.querySelector('.lp-sia-exchange small[role=status]')"),'disabled assistant status');
    assert.ok(await js("return !document.querySelector('.lp-sia-reply')"));
    await js("window.dashboardLink=document.querySelector('.lp-sia-action')");
    await click('.lp-sia-action');
    await checkLogin('business');
    assert.ok(await js("return window.dashboardLink.isConnected && location.pathname==='/distributor/dashboard'"));
    await shot('owner-'+width);
    await click('#signin-dialog [data-signin-close]');
    await waitFor(()=>js("return location.pathname==='/' && !document.querySelector('#signin-dialog')"),'dismiss sign in');
    assert.ok(await js(`
      const bounds=window.dashboardLink.getBoundingClientRect();
      return bounds.top>=0 && bounds.bottom<=innerHeight && document.activeElement===window.dashboardLink
        && document.querySelector('.lp-sia-examples [aria-pressed=true]').textContent==='Invoices';
    `));
  }
  for(const path of ['/distributor/dashboard','/distributor/customers','/distributor/vceo','/customer/home','/workspace/account-security']){
    await go(path);
    await checkLogin(path.startsWith('/distributor')?'business':'customer');
  }
  await go('/distributor/onboarding');
  await waitFor(()=>js("return !!document.querySelector('#onboarding-dialog[open] [name=companyName]')"),'business registration');
  assert.ok(await js("return !!document.querySelector('.lp-page') && !document.querySelector('.sidebar,#signin-dialog')"));
  const owner=app.client();
  await owner.register('signin-overlay','business');
  await owner.createCompany('signin-overlay');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.clearDeviceMetricsOverride',params:{}});
  await go('/');
  await waitFor(()=>js("return !!document.querySelector('.lp-sia-examples')"),'owner assistant ready');
  await click('.lp-sia-action');
  await checkLogin('business');
  await type('#account-login [name=email]',owner.user.email);
  await type('#account-login [name=password]','Integration-only password 123!');
  await click('#account-login button[type=submit]');
  await waitFor(()=>js("return !!document.querySelector('.vceo-sidebar')"),'owner sign-in complete');
  assert.ok(await js("return !document.querySelector('#signin-dialog,.lp-page')"));
  await go('/');
  await waitFor(()=>js("return !!document.querySelector('.lp-sia-examples') && !!Account.user"),'signed-in landing page');
  await click('.lp-sia-action');
  await waitFor(()=>js("return !!document.querySelector('.vceo-sidebar')"),'owner dashboard');
  assert.ok(await js("return !document.querySelector('#signin-dialog,.lp-page')"));
});
