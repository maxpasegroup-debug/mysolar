import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {otp} from '../server/auth/totp.js';

test('Account security keeps sign-in actions usable across screen sizes and authenticator setup',{
  skip:!process.env.TEST_DATABASE_URL || process.env.SECURITY_BROWSER!=='1',timeout:100000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {as,go,js,wd,shot,press,click,type}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/security'
  });
  const owner=app.client();
  await owner.register('business-owner');
  await app.db.query("UPDATE users SET display_name='Anjali Nair', email_verified_at=now() WHERE id=$1",[owner.user.id]);
  const id=await owner.createCompany('greenwave');
  await app.db.query("UPDATE companies SET lifecycle='pending_review', name='Greenwave Solar' WHERE id=$1",[id]);
  await as(owner);
  await go('/workspace/account-security');
  const visible=selector=>js('return !!document.querySelector(arguments[0])?.getClientRects().length',selector);
  const wait=selector=>waitFor(()=>visible(selector),selector);
  const closed=()=>waitFor(async()=>!(await visible('.security-dialog')),'closed dialog');
  const viewport=async width=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:844,deviceScaleFactor:1,mobile:width<760}});
    await delay(340);
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'),'fits '+width+'px');
  };
  await wait('.security-preview');
  await delay(420);
  await shot('desktop');
  assert.equal(await visible('input[type=password]'),false);
  assert.equal(await js('return document.querySelector(".security-email .security-status").textContent.trim()'),'Verified');
  for(const width of [1024,768,320,360,390]){
    await viewport(width);
    await shot('layout-'+width);
    assert.ok(await js(`return [...document.querySelectorAll('.security-art')].every(box=>{
      const bounds=box.getBoundingClientRect();
      return [...box.querySelectorAll('.security-illustration > div')].every(item=>{
        const rect=item.getBoundingClientRect();
        return rect.width>0 && rect.left>=bounds.left && rect.right<=bounds.right;
      });
    })`),'illustrations fit '+width+'px');
  }
  const submit='.security-dialog button[type=submit]';
  const current='.security-dialog input[autocomplete=current-password]';
  const code='.security-dialog input[name=code]';
  await press('Change password');
  await wait(current);
  assert.equal(await visible(code),false);
  assert.ok(await visible('.security-dialog .auth-field-hint'));
  await delay(330);
  assert.ok(await js(`const field=document.querySelector('.security-dialog input:focus');
    return field && getComputedStyle(field).outlineStyle==='none' &&
      getComputedStyle(field.closest('[data-slot=input-wrapper]')).boxShadow!=='none'`),'single focus ring');
  await shot('password-mobile');
  await type(current,'test');
  await type('.security-dialog input[name=password]','invalid');
  await click(submit);
  await wait('.security-dialog .business-signin-error');
  await shot('password-validation');
  await click('.security-dialog .security-close');
  await closed();
  await viewport(1440);
  await press('Set up authenticator');
  await wait(current);
  await delay(330);
  await shot('setup');
  await type(current,'Integration-only password 123!');
  await click(submit);
  await wait('.security-key code');
  // Test credentials are confined to this disposable account and never captured in screenshots.
  const secret=await js('return document.querySelector(".security-key code").textContent');
  await js('void window.Account.refresh({preserveForm:true})');
  await delay(400);
  await type(code,otp(secret,Math.floor(Date.now()/30000)));
  await click(submit);
  await wait('.security-codes');
  assert.equal(await js('return document.querySelectorAll(".security-codes code").length'),8);
  const recovery=await js('return document.querySelector(".security-codes code").textContent');
  const secondCode=await js('return document.querySelectorAll(".security-codes code")[1].textContent');
  await press('I’ve saved my codes','.security-dialog ');
  await closed();
  assert.equal(await visible('.security-key'),false);
  await wait('.security-title [data-active=true]');
  await shot('enabled');
  await press('Confirm code');
  await wait(code);
  await type(code,recovery);
  await click(submit);
  await wait('.security-message');
  await closed();
  await waitFor(()=>js('return document.querySelector(".security-option-copy p")?.textContent.includes("7 recovery codes")'),'updated count');
  await press('Change password');
  await wait(code);
  await press('Cancel','.security-dialog ');
  await closed();
  await press('Turn off');
  await wait(code);
  await wait(current);
  await press('Cancel','.security-dialog ');
  await closed();
  assert.equal((await owner.request('/auth/security')).data.mfaEnabled,true);
  await press('Turn off');
  await type(current,'Integration-only password 123!');
  await type(code,secondCode);
  await click(submit);
  await waitFor(()=>js("return location.pathname==='/distributor/login' && !!document.querySelector('#account-login')"),'business sign in after disabling');
  assert.equal((await owner.session()).data.user,null);

  const customer=app.client();
  await customer.register('customer-with-a-long-email-address-for-layout','customer');
  await as(customer);
  await go('/workspace/account-security');
  await wait('.security-email');
  await viewport(360);
  assert.equal(await visible('.security-preview'),false);
  await shot('customer');
  await press('Change password');
  await type(current,'Integration-only password 123!');
  await type('.security-dialog input[name=password]','Updated test password 456!');
  await click(submit);
  await waitFor(()=>js("return location.pathname==='/customer/login' && !!document.querySelector('#account-login')"),'customer sign in after password change');
  assert.equal((await customer.session()).data.user,null);
});
