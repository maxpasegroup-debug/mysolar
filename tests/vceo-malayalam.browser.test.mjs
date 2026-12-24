import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {sharedBrain} from '../server/sia/brain.js';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('the local model translates a saved setup reply into Malayalam without losing figures or citations',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1' || process.env.UMMUKULSU_WRITER_TEST!=='1',
  timeout:150000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_VOICE_ENABLED:'false',
    SIA_PROVIDER:'ummukulsu',UMMUKULSU_LOCAL_LLM:'true'});
  sharedBrain.start();
  t.after(()=>sharedBrain.close());
  await waitFor(()=>sharedBrain.writerReady,'local writer',80000);
  const api=await app.start();
  const owner=app.client();
  await owner.register('malayalam-owner');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  const company=await owner.createCompany('malayalam-company');
  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[company]);
  await app.db.query(`UPDATE company_onboarding SET profile_saved_at=now(),brand_saved_at=now(),
    business_saved_at=now() WHERE company_id=$1`,[company]);
  await app.db.query(`INSERT INTO company_service_areas(id,company_id,scope,label,state,state_key,district,district_key)
    VALUES($1,$2,'district','Test coverage','Kerala','kerala','Kochi','kochi')`,[randomUUID(),company]);

  // Fix only the original English turn. All browser requests use the real worker.
  const original='You have completed 3 out of 7 company setup steps. [1]';
  const requestId=randomUUID();
  const seed=t.mock.method(sharedBrain,'respond',async()=>({answer:original,factIds:[],questionIds:[]}));
  const saved=await owner.request('/companies/current/setup/sia/messages','POST',{
    requestId,conversationId:requestId,prompt:'What is my current account setup status?',
    tool:'setup',input:{},useProvider:true,expectedProvider:'ummukulsu'
  });
  seed.mock.restore();
  assert.equal(saved.status,200,JSON.stringify(saved.data));
  assert.equal(saved.data.reply.text,original);

  const {as,go,click,type,js,shot,wd}=await workspaceBrowser(t,{
    webPort,api,artifactDirectory:'.verification/malayalam'
  });
  await as(owner);
  await go('/distributor/dashboard');
  const text=()=>js('return document.querySelector(".vc-message.vceo > p")?.textContent');
  await waitFor(async()=>await text()===original,'saved English reply');
  await click('.vc-message.vceo .vc-translate-button');
  await type('.vc-translate-modal input','malayalam');
  await waitFor(()=>js('return document.querySelector(".vc-language-option strong")?.lang==="ml"'),'Malayalam option');
  await click('.vc-language-option');
  await waitFor(()=>js('return !!document.querySelector(".vc-message.vceo > p[lang=ml],.vc-translate-error")'),
    'translation response',32000);
  await shot('translation');
  assert.equal(await js('return document.querySelector(".vc-translate-error")?.textContent || ""'),'');
  const translated=await text();
  assert.match(translated,/\p{Script=Malayalam}{3,}/u);
  assert.match(translated,/3\/7/);
  assert.deepEqual(translated.match(/\d+/g),['3','7','1']);
  assert.match(translated,/\[1\]/);
  await click('.vc-translation-note button');
  assert.equal(await text(),original);
  await click('.vc-translation-note button');
  assert.equal(await text(),translated);
  await wd('POST','/refresh',{});
  await waitFor(async()=>await text()===original,'saved English reply remains unchanged');
});
