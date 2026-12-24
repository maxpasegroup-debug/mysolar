import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('role header, contextual commands and confirmed record changes work inside the business dashboard',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/workspace-assistant'
  });
  const owner=app.client();
  await owner.register('page-assistant-owner');
  await owner.createCompany('assistant');
  await as(owner);
  const ready=()=>waitFor(()=>js("return !!document.querySelector('.vc-page-assistant textarea:enabled')"),'assistant ready');
  const speak=async text=>{
    await type('.vc-page-assistant .vc-compose textarea',text);
    await click('.vc-page-assistant .vc-send[data-ready=true] button');
    await waitFor(()=>js("return !!document.querySelector('.vc-log article:last-child.workspace') && !document.querySelector('.vc-replying')"),text);
  };
  const contacts=async()=>(await owner.request('/companies/current/operations/list/contacts')).data.items;
  try {
    await go('/distributor/customers');
    await waitFor(()=>js("return !!document.querySelector('#main input[name=search]')"),'customers ready');
    assert.equal(await js("return document.querySelector('.vc-brand bdi').textContent===Account.activeCompany.role_label"),true);
    assert.equal(await js("return document.querySelector('.vc-brand small').textContent"),'Powered by Ummukulsu');
    await click('.vc-page-trigger');
    await ready();
    await shot('customer-assistant');
    await speak('What can I do here?');
    assert.match(await js("return document.querySelector('.vc-log article:last-child').textContent"),/Search/i);
    assert.equal(await js("return !!document.querySelector('.vc-log .vc-answer-tools,.vc-log .vceo')"),false);
    await speak('Set search to Garden');
    await click('.vc-log article:last-child .vc-review');
    await waitFor(()=>js("return !document.querySelector('.vc-page-assistant') && document.querySelector('#main input[name=search]').value==='Garden'"),'dashboard field filled');
    await click('.vc-page-trigger');
    await ready();
    await speak('Apply filters');
    await click('.vc-log article:last-child .vc-review');
    await waitFor(()=>js("return location.search.includes('search=Garden') && !!document.querySelector('#main input[name=search]') && !document.querySelector('.vc-page-assistant')"),'native filter applied');
    await click('.vc-page-trigger');
    await ready();
    await speak('Create customer Garden Works with phone 9876543210');
    await click('.vc-log article:last-child .vc-review');
    await waitFor(()=>js("return document.querySelector('.vc-owner-dialog input[name=name]')?.value==='Garden Works'"),'review on top of chat');
    assert.equal((await contacts()).length,0);
    await shot('customer-review');
    await click('.vc-owner-confirm');
    await waitFor(()=>js("return !!document.querySelector('.vc-owner-receipt')"),'saved once');
    const [contact]=await contacts();
    assert.equal(contact.phone,'9876543210');
    await speak('Find customer Garden Works');
    await speak('Change their phone to 9898989898');
    await click('.vc-log article:last-child .vc-review');
    await waitFor(()=>js("return document.querySelector('.vc-owner-dialog input[name=phone]')?.value==='9898989898'"),'follow-up on a live match');
    await click('.vc-owner-confirm');
    await waitFor(()=>js("return document.querySelectorAll('.vc-owner-receipt').length===2"),'edited customer');
    assert.equal((await contacts())[0].phone,'9898989898');
    await speak('Open tasks');
    await click('.vc-log article:last-child .vc-review');
    await waitFor(()=>js("return location.pathname==='/distributor/tasks'"),'navigation from a chat command');
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:360,height:800,deviceScaleFactor:1,mobile:true}});
    await go('/distributor/record?kind=contacts&id='+contact.id);
    await waitFor(()=>js("return !!document.querySelector('#main input[name=phone]')"),'customer record');
    await click('.vc-page-trigger');
    await ready();
    await speak('Edit this customer');
    await shot('record-mobile');
    assert.ok(await js("return document.querySelector('.vc-page-assistant').getBoundingClientRect().width<=innerWidth+1 && document.querySelector('.vc-mic').getBoundingClientRect().right<=innerWidth+1"));
    assert.equal(await js("return !!document.querySelector('.vc-voice-mode-trigger')"),false);
    await click('.vc-log article:last-child .vc-review');
    await waitFor(()=>js("return document.querySelector('.vc-owner-dialog input[name=name]')?.value==='Garden Works'"),'selected current record');
  } catch(error) {
    await shot('failure');
    throw error;
  }
});
