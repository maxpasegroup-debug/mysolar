import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('dashboard skeletons follow pending requests, errors and recovery across roles',{
  skip:!process.env.TEST_DATABASE_URL || process.env.DASHBOARD_BROWSER!=='1',timeout:120000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {as,go,js,wd,shot,click}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/dashboard-loading'
  });
  const owner=app.client(),customer=app.client(),admin=app.client(),employee=app.client();
  await owner.register('loading-owner');
  await customer.register('loading-customer','customer');
  await admin.register('loading-admin');
  await employee.register('loading-employee');
  await app.db.query('UPDATE users SET email_verified_at=now()');
  await app.db.query("INSERT INTO platform_admin_grants(user_id,reason) VALUES($1,'[TEST] Dashboard loading fixture')",[admin.user.id]);
  // Keep one real dashboard request in flight without delaying session or asset requests.
  await wd('POST','/goog/cdp/execute',{cmd:'Page.addScriptToEvaluateOnNewDocument',params:{source:`
    const request=window.fetch.bind(window);
    window.fetch=async (url,options)=>{
      if(url==='/api/graphql' && !window.finishDashboard){
        const path=JSON.parse(options.body).variables.path?.split('?')[0];
        if(['/auth/business-preview','/auth/private-demo','/customer/experience/overview','/platform/companies',
          '/companies/current/operations/dashboard','/companies/current/operations/list/contacts'].includes(path)){
          const fail=await new Promise(resolve=>{window.finishDashboard=resolve;});
          if(fail)throw new Error('Simulated request failure');
        }
      }
      return request(url,options);
    };
  `}});
  async function pending(path,kind,name,width=1440) {
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
      width,height:870,deviceScaleFactor:1,mobile:width<760
    }});
    await go(path);
    await waitFor(()=>js(`
      const loader=document.querySelector('#main .dashboard-skeleton');
      return !!window.finishDashboard && loader?.dataset.skeletonKind===arguments[0] &&
        loader.getAttribute('role')==='status' && !!loader.querySelector('.dash-placeholder') &&
        loader.querySelector('.sr-only').textContent.length>0;
    `,kind),name+' skeleton');
    await new Promise(resolve=>setTimeout(resolve,400));
    assert.equal(await js(`
      const el=document.querySelector('.dashboard-skeleton');
      return el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().height>100;
    `),true,name+' fits');
    await shot(name);
  }
  async function finish(selector,fail=false){
    await js('window.finishDashboard(arguments[0])',fail);
    await waitFor(()=>js("return !document.querySelector('.dashboard-skeleton') && !!document.querySelector(arguments[0])",selector),selector);
  }
  async function finishCharts(count) {
    const placeholders = await js(`
      window.cardBounds = grid=>Array.from(grid.children, el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return [x,y,width,height];
      });
      function firstFrame(){
        const grid=document.querySelector('.overview-content :is(.overview-charts,.overview-details)');
        if(!grid || getComputedStyle(grid).visibility==='hidden') return requestAnimationFrame(firstFrame);
        window.firstCharts={
          plots:grid.querySelectorAll('.overview-plot .apexcharts-svg').length,
          bounds:window.cardBounds(grid),
          loading:!!document.querySelector('.dash-plot-loader')
        };
      }
      requestAnimationFrame(firstFrame);
      return window.cardBounds(document.querySelector('.dashboard-skeleton :is(.overview-charts,.overview-details)'));
    `);
    await finish('.overview-chart');
    await waitFor(()=>js('return !!window.firstCharts'),'first visible chart frame');
    const first=await js('return window.firstCharts');
    assert.equal(first.plots,count);
    assert.equal(first.loading,false);
    assert.equal(first.bounds.length,placeholders.length);
    const settled=await js(`
      return window.cardBounds(document.querySelector('.overview-content :is(.overview-charts,.overview-details)'));
    `);
    assert.deepEqual(first.bounds,settled,'cards stay aligned after the first frame');
    for (const [i,box] of first.bounds.entries()) {
      assert.ok(box.every((n,j)=>Math.abs(n-placeholders[i][j])<=1),
        'card '+i+' moved from '+placeholders[i]+' to '+box);
    }
  }
  await as(owner);
  await pending('/distributor/dashboard?view=business','business-charts','overview');
  assert.equal(await js("return document.querySelectorAll('.dash-loader-chart').length"),12);
  await finish('.overview-filters[role=alert]',true);
  await click('.overview-filters button');
  await waitFor(()=>js("return document.querySelectorAll('.overview-plot .apexcharts-svg').length===12 && !document.querySelector('.dash-plot-loader')"),'all charts recovered');
  await pending('/distributor/dashboard?view=business','business-charts','overview-ready');
  await finishCharts(12);
  await pending('/distributor/dashboard?view=business','business-charts','overview-mobile',320);
  await finishCharts(12);
  await pending('/distributor/customers','business-menu','menu',390);
  await finishCharts(1);
  assert.equal(await js("return !!document.querySelector('.overview-list')"),true);
  await pending('/account/preview','dashboard','private');
  await finish('.pd-home');
  const company=await owner.createCompany('loading-company');
  await pending('/distributor/dashboard?view=business','dashboard','owner');
  await finish('.boss-home');
  await waitFor(()=>js(`return !!document.querySelector('.boss-sales-plot .apexcharts-svg')
    && !document.querySelector('.boss-sales-plot .dash-plot-loader')`),'owner sales chart');
  await pending('/distributor/customers','dashboard-list','directory');
  await finish('#main h1');
  await pending('/distributor/vceo?view=overview','dashboard','pulse');
  await finish('.vc-welcome');
  await app.db.query(`INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_scope,employee_permissions,employee_name)
    VALUES($1,$2,$3,'sales','tasks','{}','Loading Employee')`,[randomUUID(),company,employee.user.id]);
  assert.equal((await employee.request('/companies/select','POST',{companyId:company})).status,200);
  await as(employee);
  await pending('/distributor/dashboard','dashboard','employee');
  await finish('#main h1');
  await as(customer);
  await pending('/customer/home','customer-dashboard','customer');
  await finish('.cd-dashboard-v2');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',params:{
    features:[{name:'prefers-reduced-motion',value:'reduce'}]
  }});
  await pending('/customer/home','customer-dashboard','customer-mobile',320);
  assert.equal(await js("return getComputedStyle(document.querySelector('.dash-loader-panel'),'::after').animationName"),'none');
  await finish('.cd-dashboard-v2');
  await as(admin);
  await pending('/platform','platform-dashboard','platform');
  await finish('.company-review-header');
});
