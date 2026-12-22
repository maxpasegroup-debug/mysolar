import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Distributor logout needs confirmation and ends only the current session',{
  skip:!process.env.TEST_DATABASE_URL || process.env.SECURITY_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {as,go,wd,js,click,press,shot}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/distributor-logout'
  });
  const owner=app.client();
  await owner.register('logout-owner');
  await owner.createCompany('logout-company');
  const userId=owner.user.id;
  const other=app.client();
  await other.session();
  assert.equal((await other.request('/auth/login','POST',{
    email:owner.user.email,password:'Integration-only password 123!',accountType:'business'
  })).status,200);
  await as(owner);
  const trigger='.sidebar .distributor-account-trigger';
  const key=value=>wd('POST','/actions',{actions:[{type:'key',id:'keyboard',
    actions:[{type:'keyDown',value},{type:'keyUp',value}]}]});
  const ready=()=>waitFor(()=>js("return !!document.querySelector('.vc-compose')"),'dashboard ready');
  const warning=()=>waitFor(()=>js(`
    const dialog=document.querySelector('.logout-dialog[role=dialog]');
    return dialog?.textContent.includes('unsaved changes') && !dialog.getAnimations().length;
  `),'logout warning');
  const cancel=async()=>{
    await press('Cancel','.logout-dialog ');
    await waitFor(()=>js("return !document.querySelector('.logout-dialog')"),'warning dismissed');
    assert.equal((await owner.session()).data.user?.id,userId);
  };
  const open=async label=>{
    await click(trigger);
    await waitFor(()=>js("return !!document.querySelector('.distributor-account-menu [role=menuitem] .lucide-log-out')"),'logout action');
    await shot(label+'-menu');
    await click('.distributor-account-menu [role=menuitem]:has(.lucide-log-out)');
    await warning();
    await shot(label+'-warning');
  };

  await go('/distributor/dashboard');
  await ready();
  await open('desktop');
  await waitFor(()=>js("return document.activeElement.textContent.trim()==='Cancel'"),'Cancel focused');
  await cancel();
  await waitFor(()=>js("return document.activeElement.matches(arguments[0])",trigger),'focus returns to the account menu',2500);
  await key('\uE007'); // Enter
  await waitFor(()=>js("return !!document.querySelector('.distributor-account-menu [role=menuitem]:focus')"),'keyboard menu');
  await key('\uE010'); // End
  await key('\uE007');
  await warning();
  await key('\uE00C'); // Escape
  await waitFor(()=>js("return !document.querySelector('.logout-dialog') && document.activeElement.matches(arguments[0])",trigger),'Escape returns to menu trigger');
  await click('.sidebar .dashboard-rail-size');
  await open('compact');
  await cancel();
  await go('/distributor/dashboard?view=business');
  await waitFor(()=>js("return !!document.querySelector('.boss-home')"),'business overview');
  await click('.boss-profile');
  await press('Log out','.solar-profile-menu ');
  await warning();
  await cancel();

  const cdp=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd,params});
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await go('/distributor/dashboard');
  await ready();
  await click('.workspace-header .mobile-toggle');
  await waitFor(()=>js("return document.querySelector('.sidebar[data-drawer].open')?.getBoundingClientRect().left>=0"),'mobile sidebar open');
  await open('mobile');
  await cdp('Network.enable',{});
  await cdp('Network.setBlockedURLs',{urls:['*/api/auth/logout']});
  await press('Log out','.logout-dialog ');
  await waitFor(()=>js("return !!document.querySelector('.logout-dialog [role=alert]')"),'failed logout shows an error');
  assert.equal((await owner.session()).data.user?.id,userId);
  await cdp('Network.setBlockedURLs',{urls:[]});
  await press('Log out','.logout-dialog ');
  await waitFor(()=>js("return location.pathname==='/distributor/login' && !!document.querySelector('#account-login')"),'business sign-in');
  await click('#signin-dialog [data-signin-close]');
  await waitFor(()=>js("return location.pathname==='/' && !document.querySelector('#signin-dialog')"),'dismiss sign-in after logout');
  assert.equal((await owner.session()).data.user,null);
  assert.equal((await other.session()).data.user?.id,userId,'other session remains active');
});
