import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {previewMenus} from '../shared/business-preview.js';

const newCharts=['customers','quotations','orders','procurement','service','payables'];

test('Business overview keeps setup, plan, preview and company selection accessible',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:120000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {as,go,js,wd,click,shot,type}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/business-overview'
  });
  const owner=app.client();
  await owner.register('overview');
  await as(owner);
  const open=async(count=12)=>{
    await go('/distributor/dashboard?view=business');
    await waitFor(()=>js("return document.querySelectorAll('.overview-area').length===arguments[0]",count),'workspace preview');
  };
  await open(6);
  assert.equal(await js("return document.querySelectorAll('.overview-chart').length"),0);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  await open();
  const charts=()=>waitFor(()=>js("return document.querySelectorAll('.overview-plot .apexcharts-svg').length===12"),'twelve charts');
  await charts();
  assert.equal(await js("return document.querySelector('#main h1').textContent"),'Workspace preview');
  assert.doesNotMatch(await js("return document.querySelector('#main').textContent"),/Ummukulsu|Set up your company|sample data/i);
  assert.equal(await js("return getComputedStyle(document.querySelector('.overview-action')).color"),'rgb(255, 255, 255)');
  assert.deepEqual(await js("return Array.from(document.querySelectorAll('.overview-area'),a=>a.hash)"),
    ['crm','projects','inventory','team','sales-booster','accounts',...newCharts].map(path=>'#/distributor/'+path));
  const size=async(width,height=850)=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
      width,height,deviceScaleFactor:1,mobile:width<760
    }});
    await waitFor(()=>js(`
      const area=document.querySelector('.precompany-dashboard');
      return innerWidth===arguments[0] && area.scrollWidth<=area.clientWidth &&
        Array.from(area.querySelectorAll('a')).every(link=>link.scrollWidth<=link.clientWidth+1);
    `,width),'overview fits '+width);
    await new Promise(resolve=>setTimeout(resolve,700));
  };
  for (const width of [1440,768,390,320]) {
    await size(width,width===1440 ? 1510 : 850);
    assert.equal(await js(`
      return [...document.querySelectorAll('.overview-dates')].every(el=>{
        const grid=el.previousElementSibling.querySelector('.apexcharts-grid').getBoundingClientRect();
        const gap=el.getBoundingClientRect().top-grid.bottom;
        return gap>=0 && gap<18 && grid.height>=70;
      });
    `),true,'date labels fit just below full-height charts at '+width);
    await shot('overview-'+width);
    if (width===390) {
      await js("document.querySelector('[data-area=customers]').scrollIntoView({behavior:'instant'})");
      await shot('additional-390');
      await js("window.scrollTo({top:0,behavior:'instant'})");
    }
    if (width===1440) {
      const legend='[data-area="sales"] .overview-legend li:last-child button';
      const series=()=>js("return document.querySelectorAll('[data-area=sales] .apexcharts-area-series .apexcharts-series').length");
      assert.equal(await series(),2);
      await click(legend);
      await waitFor(async()=>await series()===1,'focus quotations');
      await click(legend);
      await waitFor(async()=>await series()===2,'restore both series');
    }
  }
  const sales=()=>js("return document.querySelector('[data-area=sales] .overview-stat strong')?.textContent");
  const initial=await sales();
  const samples={};
  for (const menu of newCharts) samples[menu]=(await owner.request('/auth/business-preview?menu='+menu)).data.records;
  const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
  for (const period of [7,90,180,30]) {
    await click('.overview-period button[aria-label="'+period+' days"]');
    await charts();
    assert.equal(await js("return document.querySelector('.overview-period button[aria-pressed=true]').textContent"),period+'D');
    assert.equal((await sales())===initial,period===30);
    const amounts=key=>samples[key].slice(-period).reduce((sum,r)=>sum+r.amount,0);
    const resolved=samples.service.slice(-period).filter(r=>r.status==='Resolved').length;
    assert.deepEqual(await js(`return arguments[0].map(id=>document.querySelector('[data-area="'+id+'"] .overview-stat strong').title)`,newCharts),[
      String(samples.customers.slice(-period).filter(r=>r.status==='New').length),
      currency.format(amounts('quotations')),currency.format(amounts('orders')),currency.format(amounts('procurement')),
      String(resolved),currency.format(samples.payables.slice(-period).filter(r=>r.status!=='Paid').reduce((sum,r)=>sum+r.amount,0))
    ]);
    assert.equal(await js("return document.querySelector('.overview-share').textContent"),Math.round(resolved*100/period)+'% resolved');
  }
  await click('.overview-area[href="#/distributor/crm"]');
  await waitFor(()=>js("return location.pathname==='/distributor/crm' && !!document.querySelector('.activation-preview')"),'sales preview');
  await waitFor(()=>js("return document.querySelectorAll('.overview-list table tbody tr').length===4"),'narrow records');
  await size(1440);
  await click('.record-pages [aria-label="next page button"]');
  assert.match(await js("return document.querySelector('.overview-page').textContent"),/11–20 of 180/);
  await click('.overview-statuses button');
  await waitFor(()=>js("return new Set(Array.from(document.querySelectorAll('.overview-badge'),el=>el.textContent)).size===1"),'filtered records');
  await click('.overview-statuses button');
  await type('.overview-search input','CRM-1001');
  await waitFor(()=>js("return document.querySelectorAll('.overview-list table tbody tr').length===1"),'search');
  await go('/distributor/customers');
  await waitFor(()=>js("return document.querySelector('.overview-list')?.textContent.includes('CUS-')"),'customer menu');
  await click('.overview-search input');
  assert.equal(await js("return getComputedStyle(document.querySelector('.overview-search input')).outlineStyle"),'none');
  await shot('customers');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',params:{
    features:[{name:'prefers-reduced-motion',value:'reduce'}]
  }});
  for (const [menu,[title,area]] of Object.entries(previewMenus)) {
    await js("window.Account.navigate('/distributor/'+arguments[0])",menu);
    await waitFor(()=>js(`
      return document.querySelector('#main h1')?.textContent===arguments[0]
        && document.querySelector('.overview-chart')?.dataset.area===arguments[1]
        && document.querySelector('.overview-page')?.textContent.includes('1–10 of 180')
        && document.querySelectorAll('.overview-list table tbody tr').length===10
        && !!document.querySelector('.overview-plot .apexcharts-svg');
    `,title,newCharts.includes(menu)?menu:area),menu+' preview',5000);
  }
  await open();
  await click('.overview-plans');
  await waitFor(()=>js("return location.pathname==='/distributor/subscription' && !!document.querySelector('.activation-preview')"),'plans');
  await open();
  await click('.overview-action');
  await waitFor(()=>js("return !!document.querySelector('.scs-dialog[open] #account-company-create')"),'setup form');
  const first=await owner.createCompany('overview-first');
  await owner.createCompany('overview-second');
  await app.db.query('UPDATE sessions SET active_company_id=NULL WHERE user_id=$1',[owner.user.id]);
  await open(6);
  assert.equal(await js("return document.querySelectorAll('.overview-company').length"),2);
  await shot('company-selection');
  await click('.overview-company[data-company="'+first+'"]');
  await waitFor(()=>js("return window.Account?.activeCompany?.id===arguments[0] && !!document.querySelector('.vc-chat')",first),'selected company home');
});
