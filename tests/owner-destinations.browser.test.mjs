import test from 'node:test';
import assert from 'node:assert/strict';
import {ownerSections} from '../shared/owner-workspace.js';
import {connectedFixture} from './helpers/connected-fixture.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('an owner can open every primary menu destination and return to the original workspace',{
  skip:!process.env.TEST_DATABASE_URL||process.env.VCEO_CHAT_BROWSER!=='1',timeout:158000
},async t=>{
  const webPort=await freePort();
  const {a,api}=await connectedFixture(t,{origin:'http://127.0.0.1:'+webPort,beforeStart:()=>mockChatModel(t)});
  const {as,go,wd,js,click,shot}=await workspaceBrowser(t,{webPort,api,artifactDirectory:'.verification/destinations'});
  await as(a);
  await go('/distributor/dashboard');
  const has=selector=>js('return !!document.querySelector(arguments[0])',selector);
  const ready=selector=>waitFor(()=>has(selector),selector);
  const screens={
    overview:'.vc-welcome',skills:'.vc-playbooks',
    automation:'.pilot',salesAutomation:'.pilot',ceoActivity:'.pilot',approvals:'.pilot',
    listingPerformance:'.og-metrics',pipeline:'.og-table',growth:'.og-metrics',channels:'.og-empty',
    campaigns:'.og-empty',chatbots:'.og-empty',inbox:'.og-table',digitalLeads:'.og-empty',
    conversions:'.og-stats',salesSkills:'.vc-playbooks'
  };
  const opened=[];
  for(const section of ownerSections){
    for(const item of section.items){
      const trigger='[data-section="'+section.id+'"] .owner-trigger';
      const target=item.path||'/distributor/vceo?view='+item.view;
      const row='[data-destination="'+target+'"]';
      try{
        await ready(trigger);
        if(!await has(trigger+'[aria-expanded=true]'))await click(trigger);
        await waitFor(()=>js(`
          const button=document.querySelector(arguments[0]);
          const panel=document.getElementById(button.getAttribute('aria-controls'));
          return button.ariaExpanded==='true' && panel.clientHeight>0 && panel.scrollHeight===panel.clientHeight`,trigger),item.label);
        await click(row);
        if(item.path)await waitFor(()=>js('return location.pathname+location.search===arguments[0]',item.path),item.label+' page');
        await ready(row+'[aria-current=page]');
        if(screens[item.view])await ready(screens[item.view]);
        await waitFor(()=>js(`
          const main=document.querySelector('main');
          return main?.innerText.trim().length>12 && !main.querySelector('.og-loading,[data-skeleton],.dashboard-skeleton')
            && !/Loading (?:this page|the page|company figures)../i.test(main.innerText)`),item.label+' content');
        const text=await js("return document.querySelector('main').innerText");
        assert.doesNotMatch(text,/page not found|not yet implemented|does not grant access|could not load (?:the|this) page|temporarily unavailable|unexpected error/i);
        assert.ok(await js(`
          const side=document.querySelector('.vceo-sidebar'),r=side.getBoundingClientRect();
          return r.top===0 && r.bottom===innerHeight && getComputedStyle(side).borderRadius==='0px'
            && side.querySelector('.vc-solar-mark')?.naturalWidth>0;`),'sidebar changed on '+target);
        opened.push(item.label);
      }catch(error){
        const where=await js("return location.pathname+location.search+' '+document.querySelector('main')?.innerText.slice(0,440)");
        t.diagnostic(item.label+' '+where);
        await shot('failure-'+section.id).catch(()=>{});
        throw error;
      }
    }
  }
  assert.equal(opened.length,32);
  await click('.vc-chat-link');
  await ready('.vc-compose');
  assert.ok(await has('.vc-chat-link[aria-current=page]'));
  await wd('POST','/url',{url:'about:blank'});
});
