import test from 'node:test';
import assert from 'node:assert/strict';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('MY SOLAR branding is visible on desktop and mobile, including the compact rail',{
  skip:!process.env.TEST_DATABASE_URL||process.env.LOGO_BROWSER!=='1',timeout:120000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  mockChatModel(t);
  const {go,click,as,js,wd,shot}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/site-logo'});
  const resize=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
    width,height:width<800?840:900,deviceScaleFactor:1,mobile:width<800
  }});
  async function logo(parent,{compact=false,reverse=false}={}){
    const selector=parent+' .ms-logo';
    await waitFor(()=>js(`
      const logo=document.querySelector(arguments[0]);
      const mark=logo?.querySelector('.site-mark'),copy=logo?.querySelector('.ms-logo-copy');
      if(!mark || !copy)return false;
      if(arguments[2]){
        const symbol=mark.querySelector('use');
        if(symbol?.getAttribute('href')!=='/assets/my-solar-reverse.svg#solar-m' || symbol.getBBox().width<300)return false;
        if(getComputedStyle(logo).color!=='rgb(255, 255, 255)')return false;
      }else if(!mark.naturalWidth || !mark.src.endsWith('/assets/my-solar-mark.svg'))return false;
      const box=logo.getBoundingClientRect(),symbol=mark.getBoundingClientRect();
      if(logo.getAttribute('aria-label')!=='MY SOLAR SOLUTIONS' || box.left< -1 || box.right>innerWidth+1 ||
         getComputedStyle(logo).backgroundColor!=='rgba(0, 0, 0, 0)' ||
         symbol.width<30 || Math.abs(symbol.width/symbol.height-387/244)>.1)return false;
      if(arguments[1])return !copy.getClientRects().length;
      const [name,subtitle]=copy.children;
      const first=name.getBoundingClientRect(),second=subtitle.getBoundingClientRect();
      return name.textContent==='MY SOLAR' && subtitle.textContent==='SOLUTIONS'
        && first.height>second.height && second.height>0 && first.bottom<=second.top
        && first.left>=symbol.right && Math.max(first.right,second.right)<=box.right+1;
    `,selector,compact,reverse),selector,7500);
  }
  async function notifications(role){
    await go('/'+role+'/notifications');
    await logo('.page-heading .notification-brand',{reverse:true});
    await waitFor(()=>js(`
      const logo=document.querySelector('.page-heading .notification-brand');
      return logo?.getBoundingClientRect().width>100 && getComputedStyle(logo).backgroundColor==='rgb(18, 61, 28)';
    `),role+' notifications logo');
    await shot(role+'-notifications');
  }
  try{
    await resize(1440);
    await go('/');
    await logo('.ph-brand');
    assert.ok(await js('return document.querySelector(\'link[rel="icon"][href="/assets/my-solar-icon.svg"]\') !== null'));
    assert.ok(await js('return document.querySelector(".ph-brand .ms-logo").getBoundingClientRect().width <= 172'));
    await logo('.lp-footer-brand',{reverse:true});
    await waitFor(()=>js('return [...document.querySelectorAll(".lp-hero-line")].every(el=>Math.abs(el.getBoundingClientRect().top-el.parentElement.getBoundingClientRect().top)<5)'),'landing title',3500);
    await shot('home');
    await click('[data-ph-start]');
    await logo('#ph-journey[open]');
    await go('/catalogue');
    await logo('.mp-brand');
    await shot('marketplace');
    await go('/support');
    await logo('.doc-brand');
    await shot('support');
    await go('/offline.html');
    await logo('main');
    await shot('offline');
    await resize(320);
    await go('/');
    await logo('.ph-brand');
    await resize(360);
    await logo('.ph-brand');
    assert.ok(await js('return document.querySelector(".ph-brand .ms-logo").getBoundingClientRect().width <= 150'));
    await waitFor(()=>js('return [...document.querySelectorAll(".lp-hero-line")].every(el=>Math.abs(el.getBoundingClientRect().top-el.parentElement.getBoundingClientRect().top)<5)'),'mobile landing title',3500);
    await shot('home-mobile');
    await click('[data-ph-mobile]');
    await logo('#ph-mobile-title');
    await go('/customer/login');
    await logo('#signin-dialog .solar-photo-brand');
    await shot('login-mobile');
    await click('#signin-dialog a[href^="#/register"]');
    await logo('#onboarding-dialog .signup-banner');
    await shot('register-mobile');
    await resize(1440);
    const customer=app.client();
    await customer.register('logo-customer','customer');
    await as(customer);
    await go('/customer/home');
    await logo('.cd-sidebar');
    await shot('customer');
    await click('.cd-sidebar .dashboard-rail-size');
    await logo('.cd-sidebar[data-compact]',{compact:true});
    await shot('compact');
    await click('.cd-sidebar .dashboard-rail-size');
    for(const width of [320,360,390,430]){
      await resize(width);
      await logo('.cd-header',{compact:width<=385});
      assert.ok(await js(`
        const logo=document.querySelector('.cd-header .ms-logo').getBoundingClientRect();
        return logo.right<=document.querySelector('.cd-header .cd-language-select').getBoundingClientRect().left;
      `),'customer logo clear of language selector at '+width);
      await shot('customer-'+width);
    }
    await notifications('customer');
    const owner=app.client();
    await owner.register('logo-owner','business');
    await owner.createCompany('logo-workspace');
    await as(owner);
    await resize(1440);
    await go('/distributor/dashboard');
    await waitFor(()=>js(`
      const menu=document.querySelector('.vceo-sidebar .owner-nav');
      const brand=document.querySelector('.vceo-sidebar .vc-brand');
      const logo=brand?.querySelector('img.vc-solar-mark');
      return menu && getComputedStyle(menu).borderTopWidth==='1px' &&
        brand?.getAttribute('aria-label')?.includes('MY SOLAR') &&
        logo?.naturalWidth>0 && logo.alt==='MY SOLAR' && logo.src.endsWith('/assets/my-solar-mark.svg')
        && !brand.querySelector('.vc-ummukulsu-avatar') && brand.innerText.includes('Powered by Ummukulsu');
    `),'owner MY SOLAR mark and sidebar divider');
    await shot('owner');
    await notifications('distributor');
    const admin=app.client();
    await admin.register('logo-admin','business');
    await app.db.query("INSERT INTO platform_admin_grants(user_id,reason) VALUES($1,'Isolated visual test')",[admin.user.id]);
    await as(admin);
    await go('/platform');
    await logo('.platform-home');
    await resize(360);
    await logo('.platform-home',{compact:true});
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'));
    await shot('admin-mobile');
  }catch(error){
    await shot('failure');
    throw error;
  }
});
