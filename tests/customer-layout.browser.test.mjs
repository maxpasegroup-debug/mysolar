import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

const tabs=['/customer/home','/vendors','/search','/customer/enquiry/new?guided=1','/customer/enquiries',
  '/customer/quotations','/customer/orders','/customer/installation','/customer/invoices','/customer/service',
  '/customer/notifications','/customer/settings','/customer/referrals'];

test('customer tabs keep clear of the header on desktop and mobile',{
  skip:!process.env.TEST_DATABASE_URL||process.env.CUSTOMER_LAYOUT_BROWSER!=='1',timeout:150000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const api=await app.start();
  const customer=app.client();
  await customer.register('customer-layout','customer');
  const {as,go,wd,js,find,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/customer-layout'});
  await as(customer);
  for(const width of [1440,390,320,360,768,1100]){
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:width<800?844:900,deviceScaleFactor:1,mobile:width<800}});
    for(const path of [1440,390].includes(width) ? tabs : [tabs[0]]){
      await go(path);
      await find('.customer-desktop-shell .cd-header');
      await waitFor(()=>js(`return !!document.querySelector('#main h1') && !document.querySelector('#main [data-solar-loading]')`),'content on '+path);
      await js('return document.fonts.ready.then(()=>true)');
      const metrics=await js(`
        const header=document.querySelector('.cd-header'), main=document.querySelector('#main');
        const first=[...main.children].find(el=>el.offsetHeight && !el.matches('script'));
        const bar=header.getBoundingClientRect(), content=first.getBoundingClientRect();
        const nav=document.querySelector('.customer-desktop-shell ~ .mobile-work-nav');
        return {gap:content.top-bar.bottom, left:content.left-bar.left, right:bar.right-content.right,
          footer:!!document.querySelector('.customer-desktop-shell > footer'),
          navHeight:nav?.offsetHeight||0, bottomPadding:parseFloat(getComputedStyle(main).paddingBottom),
          overflow:document.documentElement.scrollWidth-innerWidth, headerOverflow:header.scrollWidth-header.clientWidth};
      `);
      const context=width+' '+path+' '+JSON.stringify(metrics);
      assert.equal(metrics.footer,false,context);
      if(width<=760)assert.ok(metrics.navHeight>0 && metrics.bottomPadding>=metrics.navHeight,context);
      assert.ok(metrics.gap>=15 && metrics.gap<=32,context);
      assert.ok(Math.abs(metrics.left)<2 && Math.abs(metrics.right)<2,context);
      assert.ok(metrics.overflow<=1 && metrics.headerOverflow<=1,context);
      await shot(width+'-'+path.split('?')[0].split('/').at(-1));
    }
  }
});
