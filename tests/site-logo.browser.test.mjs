import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('MY SOLAR branding is visible on desktop and mobile, including the compact rail',{
  skip:!process.env.TEST_DATABASE_URL||process.env.LOGO_BROWSER!=='1',timeout:120000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {go,click,as,js,wd,shot}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/site-logo'});
  const resize=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
    width,height:width<800?840:900,deviceScaleFactor:1,mobile:width<800
  }});
  async function logo(parent,compact=false){
    const selector=parent+' img.site-logo';
    await waitFor(()=>js(`
      const el=document.querySelector(arguments[0]);
      if(!el?.naturalWidth || el.alt!=='MY SOLAR' || !el.src.endsWith('/assets/my-solar-logo.webp'))return false;
      const box=el.getBoundingClientRect(),style=getComputedStyle(el);
      const width=box.width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      return box.width>=(arguments[1]?32:68) && box.height>20 && box.left>=-1 && box.right<=innerWidth+1
        && style.filter==='none' && (arguments[1]?style.objectFit==='cover' && box.width<48:Math.abs(width/box.height-3)<0.1);
    `,selector,compact),selector,7500);
  }
  try{
    await resize(1440);
    await go('/');
    await logo('.ph-brand');
    assert.ok(await js('return document.querySelector(".ph-brand .site-logo").getBoundingClientRect().width <= 114'));
    await logo('.lp-footer-brand');
    await waitFor(()=>js('return [...document.querySelectorAll(".lp-hero-line")].every(el=>Math.abs(el.getBoundingClientRect().top-el.parentElement.getBoundingClientRect().top)<5)'),'landing title',3500);
    await shot('home');
    await click('[data-ph-start]');
    await logo('#ph-journey[open]');
    await go('/catalogue');
    await logo('.mp-brand');
    await go('/support');
    await logo('.doc-brand');
    await go('/offline.html');
    await logo('main');
    await resize(360);
    await go('/');
    await logo('.ph-brand');
    assert.ok(await js('return document.querySelector(".ph-brand .site-logo").getBoundingClientRect().width <= 96'));
    await click('[data-ph-mobile]');
    await logo('#ph-mobile-title');
    await go('/customer/login');
    await logo('#signin-dialog .solar-photo-brand');
    await shot('login-mobile');
    await click('#signin-dialog a[href^="#/register"]');
    await logo('#onboarding-dialog .signup-banner');
    await resize(1440);
    const customer=app.client();
    await customer.register('logo-customer','customer');
    await as(customer);
    await go('/customer/home');
    await logo('.cd-sidebar');
    await shot('customer');
    await click('.cd-sidebar .dashboard-rail-size');
    await logo('.cd-sidebar[data-compact]',true);
    await shot('compact');
    await click('.cd-sidebar .dashboard-rail-size');
    for(const width of [320,360,390,430]){
      await resize(width);
      await logo('.cd-header',width<=385);
      assert.ok(await js(`
        const logo=document.querySelector('.cd-header .site-logo').getBoundingClientRect();
        return logo.right<=document.querySelector('.cd-header .cd-language-select').getBoundingClientRect().left;
      `),'customer logo clear of language selector at '+width);
      await shot('customer-'+width);
    }
    const owner=app.client();
    await owner.register('logo-owner','business');
    await owner.createCompany('logo-workspace');
    await as(owner);
    await resize(1440);
    await go('/distributor/dashboard');
    await waitFor(()=>js("return document.querySelector('.vceo-sidebar .vc-nav-divider')?.getBoundingClientRect().height===1"),'owner sidebar divider');
    await waitFor(()=>js(`
      const brand=document.querySelector('.vceo-sidebar .vc-brand');
      const mark=brand?.querySelector('img');
      return mark?.naturalWidth>0 && mark.alt==='MY SOLAR' && mark.src.endsWith('/assets/app-mark.png')
        && !brand.querySelector('.vc-ummukulsu-avatar');
    `),'owner sidebar MY SOLAR mark');
    await shot('owner');
    const admin=app.client();
    await admin.register('logo-admin','business');
    await app.db.query("INSERT INTO platform_admin_grants(user_id,reason) VALUES($1,'Isolated visual test')",[admin.user.id]);
    await as(admin);
    await go('/platform');
    await logo('.platform-home');
    await resize(360);
    await logo('.platform-home',true);
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'));
    await shot('admin-mobile');
  }catch(error){
    await shot('failure');
    throw error;
  }
});
