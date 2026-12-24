import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Ummukulsu opens the last active conversation even with a stale or missing tab pointer',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const greetings=mockChatModel(t,request=>{
    if(request.prompt==='Hello, are you there?')throw new Error('rate_limited');
    return 'The solar workspace is ready for review.';
  });
  const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/chat-start'
  });
  const owner=app.client();
  await owner.register('chat-start-owner');
  await owner.createCompany('chat-start');
  const base='/companies/current/sia';
  async function ask(prompt,conversationId) {
    const requestId=randomUUID();
    const response=await owner.request(base+'/messages','POST',{
      requestId,conversationId:conversationId || requestId,prompt,tool:'business',input:{},useProvider:true,expectedProvider:'ummukulsu'
    });
    assert.equal(response.status,200);
    return response.data.conversationId;
  }
  const remove=async conversationId=>assert.equal((await owner.request(base+'/history','DELETE',{conversationId,confirm:true})).status,200);
  const first=await ask('First conversation');
  const second=await ask('Second conversation');
  await ask('Most recent question',first);
  await as(owner);
  const oldKey='mysolar.vceo.chat.'+owner.user.id+'.'+owner.company.id;
  await js('sessionStorage.setItem(arguments[0],arguments[1])',oldKey,randomUUID());
  await js("localStorage.setItem(arguments[0],'overview')",'mysolar.vceo.home.'+owner.user.id+'.'+owner.company.id);
  const open=async text=>{
    await go('/distributor/dashboard');
    await waitFor(()=>js("return document.querySelector('.vc-log')?.textContent.includes(arguments[0])",text),text);
    assert.equal(await js("return document.querySelector('.vc-nav [aria-current=page]')?.textContent"),'Talk to Ummukulsu');
    assert.equal(await js("return !!document.querySelector('.vc-chat [role=alert]')"),false);
  };
  await open('Most recent question');
  assert.deepEqual(await js(`return [...document.querySelectorAll('.vc-nav .solar-menu-trigger')].map(el=>el.textContent.trim())`),
    ['Ummukulsu tools','Customers','Sales','Stock & purchases','My work','More']);
  assert.equal(await js(`return [...document.querySelectorAll('.vc-nav .solar-menu-trigger')].every(el=>
    el.lastElementChild.matches('.solar-menu-chevron') && el.getAttribute('aria-expanded')==='false')`),true);
  assert.ok(await js(`
    const more=document.querySelector('.vc-nav .solar-menu-trigger:has(.lucide-list-chevrons-down-up)');
    if (more?.textContent.trim()!=='More') return false;
    const entries=document.getElementById(more.getAttribute('aria-controls')).querySelectorAll('.nav-item');
    const icons=Array.from(entries,item=>item.querySelector('svg.icon')?.innerHTML);
    return icons.length>1 && icons.every(Boolean) && new Set(icons).size===icons.length;
  `),'More has a separate icon for each permitted destination');
  assert.equal(await js("return document.querySelectorAll('.sidebar').length===1 && document.querySelectorAll('.sidebar-bottom button').length===1 && !document.querySelector('.sidebar [data-account-action=logout]')"),true);
  await shot('owner-home');
  assert.equal(await js("return document.querySelector('.vc-log article:last-child > p').textContent"),'The solar workspace is ready for review.');
  assert.equal(await js("return getComputedStyle(document.querySelector('.vc-company [data-home-company-trigger]')).color"),'rgb(18, 61, 28)');
  await click('.vc-company [data-home-company-trigger]');
  await waitFor(()=>js("return document.querySelector('[role=menu]')?.textContent.includes('Register another company')"),'company menu on Home');
  assert.ok(await js("return document.querySelector('[role=menu]').textContent.includes('Log out')"));
  await wd('POST','/actions',{actions:[{type:'key',id:'keyboard',actions:[{type:'keyDown',value:'\uE00C'},{type:'keyUp',value:'\uE00C'}]}]});
  await waitFor(()=>js("return !document.querySelector('[role=menu]')"),'company menu closed');
  await waitFor(()=>js("return document.querySelector('.vc-thread-open[aria-current=true]')?.title==='First conversation'"),'active history row');
  assert.equal(await js("return document.querySelectorAll('.vc-log article').length"),4);
  assert.equal(await js("return document.querySelectorAll('.vc-history-day').length"),1);
  await type('.vc-archive input','conversation');
  await waitFor(()=>js("return document.querySelectorAll('.vc-thread-open').length===2"),'history search');
  const width=await js("return document.querySelector('.vc-archive').offsetWidth");
  await js(`
    const layout=document.querySelector('.vc-chat-layout'),initialWidth=arguments[0];
    layout.addEventListener('transitionrun',function sample(event){
      if (event.target!==layout || event.propertyName!=='grid-template-columns') return;
      layout.removeEventListener('transitionrun',sample);
      const slide=layout.getAnimations().find(animation=>animation.transitionProperty===event.propertyName);
      slide.currentTime=slide.effect.getTiming().duration/2;
      const {left,right,width}=layout.querySelector('.vc-archive').getBoundingClientRect();
      window.historySliding=left<innerWidth && right>innerWidth && Math.round(width)===initialWidth;
    });
  `,width);
  await click('.vc-archive-close');
  await waitFor(()=>js(`
    const panel=document.querySelector('.vc-archive-panel');
    return panel.inert && panel.ariaHidden==='true' && getComputedStyle(panel).visibility==='hidden'
      && document.activeElement===document.querySelector('.vc-history');
  `),'collapsed panel returns keyboard focus to its trigger');
  assert.equal(await js("return document.querySelector('.vc-archive').offsetWidth"),width,'the hidden list stays at full width');
  assert.equal(await js('return window.historySliding'),true,'the list slides without compressing');
  await click('.vc-history');
  await waitFor(()=>js(`
    const panel=document.querySelector('.vc-archive-panel');
    return !panel.inert && panel.ariaHidden==='false' && !panel.parentElement.getAnimations().length
      && Math.abs(panel.getBoundingClientRect().right-innerWidth)<1;
  `),'history reopens flush with the screen');
  assert.equal(await js("return document.querySelector('.vc-archive input').value"),'conversation');
  const motion=value=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',
    params:{features:[{name:'prefers-reduced-motion',value}]}});
  await motion('reduce');
  await click('.vc-history');
  assert.equal(await js(`return !document.querySelector('.vc-chat-layout').getAnimations().length
    && getComputedStyle(document.querySelector('.vc-archive-panel')).visibility==='hidden'`),true);
  await click('.vc-history');
  await motion('no-preference');
  await type('.vc-compose textarea','Continue this thread');
  await click('.vc-send[data-ready=true] button');
  await waitFor(()=>js("return !!document.querySelector('.vc-log article:nth-child(6).vceo')"),'continued saved chat');
  const turns=(await owner.request(base+'/history/chats/'+first)).data.turns;
  assert.equal(turns.at(-1).prompt,'Continue this thread');

  // Merely looking at an older thread does not make it the last chat.
  await click('.vc-thread-open[title="Second conversation"]');
  await waitFor(()=>js("return document.querySelector('.vc-log')?.textContent.includes('Second conversation')"),'manual history selection');
  await js('sessionStorage.setItem(arguments[0],arguments[1])',oldKey,second);
  await open('Continue this thread');
  await click('.vc-new-chat');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions') && document.activeElement===document.querySelector('.vc-compose textarea')"),'new chat ready');
  const tools='.vc-tools-group .solar-menu-trigger';
  const firstTool='.vc-tools-group .solar-menu-items button';
  async function expandTools({keyboard=false}={}) {
    if (keyboard) {
      await js('document.querySelector(arguments[0]).focus()',tools);
      await wd('POST','/actions',{actions:[{type:'key',id:'keyboard',actions:[{type:'keyDown',value:'\uE007'},{type:'keyUp',value:'\uE007'}]}]});
    } else await click(tools);
    await waitFor(()=>js(`
      const trigger=document.querySelector(arguments[0]);
      const panel=document.getElementById(trigger.getAttribute('aria-controls'));
      return trigger.ariaExpanded==='true' && !panel.inert && panel.querySelectorAll('button').length===12
        && panel.clientHeight>0 && panel.clientHeight===panel.querySelector('.solar-menu-items').offsetHeight
        && panel.getBoundingClientRect().bottom<=document.querySelector('.vc-overview').getBoundingClientRect().top;
    `,tools),'all assistant tools expanded inline');
  }
  await expandTools();
  await shot('owner-tools');
  await click(tools);
  await waitFor(()=>js("const p=document.querySelector('.vc-tools-group .solar-menu-panel');return p.inert && p.clientHeight===0"),'collapsed tools skip keyboard focus');
  await click('.vceo-sidebar .dashboard-rail-size');
  await waitFor(()=>js("return !!document.querySelector('.vceo-sidebar[data-compact]')"),'compact owner sidebar');
  await expandTools({keyboard:true});
  assert.equal(await js("return document.querySelector('.vceo-sidebar').hasAttribute('data-compact')"),false);
  await click(firstTool);
  await click('.vc-bar .vc-talk');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions') && !document.querySelector('.vc-log')"),'new chat survives a tab change');
  await click('.vc-overview');
  await waitFor(()=>js("return !!document.querySelector('.boss-home') && !!document.querySelector('.vc-overview[aria-current=page]')"),'original business overview');
  await shot('business-overview');
  await click('.vc-nav .workspace-nav-group:not(.vc-tools-group) .solar-menu-trigger');
  await waitFor(()=>js("return !!document.querySelector('.vc-nav .workspace-nav-group:not(.vc-tools-group) .solar-menu-trigger[aria-expanded=true]')"),'customers open');
  await click('.vc-nav a[href="#/distributor/customers"]');
  await waitFor(()=>js("return location.pathname==='/distributor/customers' && !!document.querySelector('.vc-nav a[aria-current=page]')"),'customer workspace');
  await shot('customer-list');
  await expandTools();
  await click(firstTool);
  await waitFor(()=>js("return document.querySelector('.vc-bar h1')?.textContent==='Business Pulse'"),'open assistant tool from a business page');
  assert.equal(await js("return document.querySelector('.vc-tools-group [aria-current=page]')?.textContent"),'Business Pulse');
  await click('.vc-chat-link');
  await waitFor(()=>js("return !!document.querySelector('.vc-compose')"),'return to chat');

  await remove(first);
  await js('sessionStorage.removeItem(arguments[0])',oldKey);
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
    width:390,height:800,deviceScaleFactor:1,mobile:true
  }});
  await open('Second conversation');
  await click('.vc-history');
  await waitFor(()=>js(`
    const drawer=document.querySelector('.vc-archive-drawer');
    return drawer?.querySelector('.vc-thread-open[aria-current=true]')?.title==='Second conversation'
      && Math.abs(drawer.getBoundingClientRect().right-innerWidth)<1 && drawer.scrollWidth<=drawer.clientWidth;
  `),'mobile chat history');
  await shot('history-mobile');
  await type('.vc-archive input','Second');
  await waitFor(()=>js("return !!document.querySelector('.vc-archive-drawer .vc-thread-open')"),'mobile history search');
  await click('.vc-archive-close');
  await waitFor(()=>js("return !document.querySelector('.vc-archive-drawer') && document.querySelector('.vc-history').ariaExpanded==='false'"),'mobile history closes');
  await motion('reduce');
  await click('.vc-history');
  assert.equal(await js("return document.querySelector('.vc-archive-drawer input')?.value"),'Second');
  await click('.vc-archive-close');
  await motion('no-preference');
  await click('.vc-bar .mobile-toggle');
  await waitFor(()=>js("return document.querySelector('.vceo-sidebar[data-drawer].open')?.getBoundingClientRect().left>=0"),'mobile owner navigation');
  await shot('owner-drawer');
  await expandTools();
  await shot('owner-mobile-tools');
  await click(firstTool);
  await waitFor(()=>js("return !document.querySelector('.sidebar.open') && !!document.querySelector('.vc-bar .vc-talk')"),'mobile tool closes drawer');
  await remove(second);
  await go('/distributor/dashboard');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions') && !!document.querySelector('.vc-voice-mode-trigger:enabled')"),'empty history starts fresh');
  assert.equal(await js("return !!document.querySelector('.vc-chat [role=alert],.vc-log')"),false);
  await waitFor(async()=>greetings.length && await js("return document.querySelector('.vc-suggestions h3')?.textContent===arguments[0]",greetings.at(-1)),'model welcome');
  const previous=greetings.at(-1);
  await click('.vc-new-chat');
  await waitFor(async()=>greetings.at(-1)!==previous && await js("return document.querySelector('.vc-suggestions h3')?.textContent===arguments[0]",greetings.at(-1)),'regenerated welcome');
  await type('.vc-compose textarea','Hello, are you there?');
  await click('.vc-send[data-ready=true] button');
  await waitFor(()=>js("return !!document.querySelector('.vc-chat [role=alert]') && !document.querySelector('.vc-log')"),'no fallback on helper failure');
  assert.equal(await js("return document.querySelector('.vc-compose textarea').value"),'Hello, are you there?');
});
