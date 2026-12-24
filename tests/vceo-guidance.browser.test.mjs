import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';

test('pending owner can ask about company setup, profile, priorities and the visible dashboard in one chat',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1' || process.env.UMMUKULSU_WRITER_TEST!=='1',
  timeout:300000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_PROVIDER:'ummukulsu',
    SIA_TIMEOUT_MS:'26000',SIA_VOICE_ENABLED:'false',UMMUKULSU_LOCAL_LLM:'true'});
  sharedBrain.start();
  t.after(()=>sharedBrain.close());
  await waitFor(()=>sharedBrain.writerReady,'local writer',80000);
  const {as,go,wd,js,click,type,shot}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/owner-guidance'
  });
  const owner=app.client();
  await owner.register('guidance-owner');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  const company=await owner.createCompany('guidance-company');
  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[company]);
  await app.db.query(`UPDATE company_onboarding SET profile_saved_at=now(),brand_saved_at=now(),
    business_saved_at=now() WHERE company_id=$1`,[company]);
  await app.db.query(`INSERT INTO company_service_areas(id,company_id,scope,label,state,state_key,district,district_key)
    VALUES($1,$2,'district','Test coverage','Kerala','kerala','Kochi','kochi')`,[randomUUID(),company]);
  const guide=async()=>{
    const response=await owner.request('/companies/current/setup/guide');
    assert.equal(response.status,200);
    return response.data.guide;
  };
  const before=await guide();
  assert.equal(before.total,7);
  assert.equal(before.completed,3);
  assert.deepEqual(before.steps.filter(step=>step.state==='saved').map(step=>step.id),['company','identity','coverage']);

  await as(owner);
  await go('/distributor/dashboard');
  const replies=()=>js(`return [...document.querySelectorAll('.vc-log article.vceo > p')].map(p=>p.textContent.trim())`);
  const ask=async (number,text)=>{
    await waitFor(()=>js('return !!document.querySelector(".vc-compose textarea:enabled")'),'chat ready',35000);
    await type('.vc-compose textarea',text);
    await click('.vc-send[data-ready=true] button');
    const answer=await waitFor(async()=>{
      const texts=await replies();
      return texts.length===number && texts.at(-1);
    },'reply '+number,35000);
    assert.equal(await js('return !!document.querySelector(".vc-owner-dialog,.vc-setup-inline")'),false);
    return answer;
  };
  try{
    const status=await ask(1,'what  is  my company setup status  ?');
    assert.match(status,/\b(3|three)\b/i);
    assert.match(status,/\b(7|seven)\b/i);
    assert.match(status,/catalogue/i);
    assert.doesNotMatch(status,/completed out of (7|seven) total steps remain/i);

    const profile=await ask(2,'what  is my profile  setup  status');
    assert.notEqual(profile,status);
    assert.match(profile,/profile|company details/i);
    assert.match(profile,/saved|complete|done|ready/i);

    const priority=await ask(3,'which one need  to  complete  first');
    assert.match(priority,/catalogue/i);
    assert.match(priority,/first|next|start|begin|prioriti[sz]/i);
    const order=await ask(4,'i mean  the profile  setup or  company setup');
    assert.match(order,/profile|company details/i);
    assert.match(order,/company setup|catalogue/i);
    assert.match(order,/first|before|already|saved|complete|next/i);

    // Read the rendered top level, including preview groups but excluding their nested links.
    const labels=await js(`const menu=[...document.querySelectorAll('.sidebar .vc-nav')].find(n=>n.getClientRects().length);
      return [...menu.querySelectorAll('.owner-section > .owner-trigger')]
        .filter(el=>el.getClientRects().length).map(el=>el.textContent.trim());`);
    assert.ok(labels.includes('My Solar Marketplace') && labels.includes('Autopilot'),JSON.stringify(labels));
    const tabs=await ask(5,'how many tabs  have  this  dashboard, and  list  its names');
    const countWord=['zero','one','two','three','four','five','six','seven','eight','nine','ten'][labels.length];
    assert.match(tabs,new RegExp('\\b('+labels.length+'|'+countWord+')\\b','i'));
    for(const label of labels) assert.ok(label && tabs.includes(label),'Missing '+label+' in '+tabs);
    assert.doesNotMatch(tabs,/coverage|communication settings|opening records/i);
    await shot('dashboard-tabs');
    const saved=await replies();
    await wd('POST','/refresh',{});
    await waitFor(async()=>(await replies()).length===5,'five saved answers after reload',35000);
    assert.deepEqual(await replies(),saved);
    assert.deepEqual(await guide(),before);
  }catch(error){
    t.diagnostic(await js("return document.querySelector('.vc-log')?.innerText.slice(-1500) || 'No chat log'"));
    throw error;
  }
});
