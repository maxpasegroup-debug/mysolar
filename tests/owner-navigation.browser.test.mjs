import test from 'node:test';
import assert from 'node:assert/strict';
import {ownerSections} from '../shared/owner-workspace.js';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('owner sidebar on desktop, compact and mobile retains the five sections and their destinations',{
  skip:!process.env.TEST_DATABASE_URL||!process.env.VCEO_CHAT_BROWSER,timeout:140000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  mockChatModel(t,()=> 'What would you like to work on today?');
  const {as,go,wd,js,click,shot}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/owner-nav'});
  const a=app.client();
  await a.register('owner-navigation');
  await a.createCompany('owner-navigation');
  await as(a);
  const exists=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const flat=()=>js('return [...document.querySelectorAll(".owner-trigger")].map(n=>n.textContent.trim())');
  const expectPage=async(selector,label)=>waitFor(()=>exists(selector),label,18000);
  const checkLogo=()=>waitFor(()=>js(`
    const logo=document.querySelector('.vceo-sidebar .vc-brand img.vc-solar-mark');
    const rail=document.querySelector('.vceo-sidebar')?.getBoundingClientRect();
    const rect=logo?.getBoundingClientRect();
    return logo?.complete && logo.naturalWidth>0 && logo.alt==='MY SOLAR'
      && new URL(logo.src).pathname==='/assets/my-solar-mark.svg' && rect.width===38
      && rect.height>0 && rect.left>=rail.left && rect.right<=rail.right;
  `),'original sidebar logo');
  const fits=()=>js('return document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll(".owner-trigger,.owner-brand-contact,.owner-nav")].every(n=>n.scrollWidth<=n.clientWidth+1)');
  try{
    await wd('POST','/window/rect',{width:1440,height:947});
    await go('/distributor/dashboard');
    await expectPage('.vc-chat','chat');
    await expectPage('.owner-nav','owner sidebar');
    assert.deepEqual(await flat(),ownerSections.map(s=>s.label));
    assert.equal(await js('return document.querySelectorAll(".owner-tier-lock").length'),3);
    assert.equal(await js('return document.querySelectorAll(".owner-nav-link").length'),32);
    assert.ok(!await exists('[data-section=talk] :is(.owner-submenu,[aria-expanded],[aria-controls])'));
    const flush=()=>js('const side=document.querySelector(".vceo-sidebar");const r=side.getBoundingClientRect();return r.top===0 && r.bottom===innerHeight && getComputedStyle(side).borderRadius==="0px"');
    assert.ok(await flush());
    assert.ok(await js('return [...document.querySelectorAll(".owner-plan-trigger,.owner-nav-link,.owner-brand-contact")].every(el=>parseInt(getComputedStyle(el).color.slice(4))<85)'));
    await checkLogo();
    await waitFor(()=>js('return !!document.querySelector(".vc-suggestions h3")?.textContent.trim()'),'welcome message');
    await shot('sidebar');
    await click('.owner-plan-trigger');
    await expectPage('.owner-nav-popover [role=menuitem]','plan menu');
    await shot('plans');
    await click('.owner-nav-popover [role=menuitem]:last-child');
    await expectPage('.boss-home','business overview');
    const railWidth=()=>js('return document.querySelector(".vceo-sidebar").offsetWidth');
    const width=await railWidth();
    for(const group of ownerSections){
      const parent='[data-section="'+group.id+'"]';
      const trigger=parent+' .owner-trigger';
      if(group.view){
        await click(trigger);
        await expectPage('.vc-compose','direct chat');
        await expectPage(trigger+'[aria-current=page]','active chat tab');
        assert.ok(!await exists('.owner-trigger[aria-expanded=true]'));
        continue;
      }
      if(!await exists(trigger+'[aria-expanded=true]'))await click(trigger);
      await expectPage(trigger+'[aria-expanded=true]',group.label+' expanded');
      assert.deepEqual(await js('return [...document.querySelectorAll(arguments[0])].map(n=>n.textContent.trim())',parent+' .owner-nav-link'),
        group.items.map(item=>item.label));
      await waitFor(()=>js('const n=document.querySelector(arguments[0]);return n.clientHeight>0&&n.clientHeight===n.scrollHeight;',parent+' .owner-submenu'),'expanded');
      assert.equal(await railWidth(),width);
      await shot(group.id);
    }
    await click('.dashboard-rail-size');
    await waitFor(async()=>(await railWidth())<90,'compact sidebar');
    await checkLogo();
    assert.ok(await flush());
    await shot('compact');
    await click('.vc-chat-link');
    await expectPage('.vc-compose','direct chat on compact sidebar');
    assert.ok((await railWidth())<90);
    await click('[data-section=autopilot] .owner-trigger');
    await waitFor(async()=>(await railWidth())===width,'sidebar reopened');
    await click('[data-destination="/distributor/vceo?view=automation"]');
    await expectPage('.pilot','automation');
    assert.ok(await fits());
    for(const width of [390,320]){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:844,deviceScaleFactor:1,mobile:true}});
      await go('/distributor/dashboard');
      await expectPage('.vceo-sidebar[data-drawer]','mobile sidebar');
      await click('.mobile-toggle');
      await expectPage('.vceo-sidebar.open','open mobile sidebar');
      await waitFor(()=>js('return document.querySelector(".vceo-sidebar").getBoundingClientRect().x>=0'),'settled drawer');
      assert.ok(await fits());
      assert.ok(await flush());
      await checkLogo();
      await shot('mobile-'+width);
      await click('[data-section=talk] .owner-trigger');
      await waitFor(async()=>!await exists('.vceo-sidebar.open'),'drawer closed on direct chat');
      await expectPage('.vc-compose','direct chat on mobile');
      await click('.vc-history');
      await expectPage('.vc-archive-drawer','conversation history drawer');
      assert.ok(!await exists('.vceo-sidebar.open'));
    }
    // End the drawer's in-flight refresh before the fixture closes its API.
    await wd('POST','/url',{url:'about:blank'});
  }catch(error){
    t.diagnostic(await js('return document.body.innerText.slice(0,600)'));
    await shot('failure').catch(()=>{});
    throw error;
  }
});
