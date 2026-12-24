import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';

test('owner can review a policy, pause scheduling and correct guidance on desktop and mobile',{
  skip:!process.env.TEST_DATABASE_URL||!process.env.VCEO_CHAT_BROWSER,timeout:160000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',UMMUKULSU_LOCAL_LLM:'true'});
  const real=process.env.UMMUKULSU_WRITER_TEST==='1';
  if(real){
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.writerReady,'local model',85000);
  }else{
    t.mock.getter(sharedBrain,'writerReady',()=>true);
    t.mock.method(sharedBrain,'respond',async()=>({picks:[0]}));
  }
  const {go,js,as,press,click,shot,type,wd}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/autopilot'});
  const a=app.client();await a.register('pilot-browser');const company=await a.createCompany('pilot-browser');
  await as(a);await go('/distributor/vceo?view=automation');
  try{
    const contains=text=>waitFor(()=>js("return document.querySelector('.pilot')?.textContent.includes(arguments[0])",text),text);
    await contains('Set up');
    await press('Set up','.pilot ');
    await contains('Prepare plans');
    await shot('policy');
    await click('.pilot-edit label:has(input[type=checkbox])');
    await press('Save policy','.pilot ');
    await contains('Review first');
    await press('Prepare plan','.pilot ');
    await contains('No eligible cases');
    await app.db.query(`WITH contact AS (
      INSERT INTO company_contacts(id,company_id,kind,name) VALUES(gen_random_uuid(),$1,'individual','Browser fixture')
      RETURNING id,company_id)
      INSERT INTO service_requests(id,company_id,contact_id,reference,issue,priority,follow_up)
      SELECT gen_random_uuid(),company_id,id,'SR-203','Follow-up needed','urgent',current_date-4 FROM contact`,[company]);
    await press('Prepare plan','.pilot ');
    await contains('Awaiting approval');
    await go('/distributor/vceo?view=approvals');
    await contains('SR-203');
    await js("document.querySelector('.pilot').scrollIntoView({behavior:'instant'})");
    await shot('approval');
    const tasks=async()=> (await app.db.query('SELECT assignee_id FROM business_tasks WHERE company_id=$1',[company])).rows;
    assert.deepEqual(await tasks(),[]);
    await press('Approve & execute','.pilot ');
    await contains('No plans waiting');
    assert.deepEqual(await tasks(),[{assignee_id:a.user.id}]);
    await go('/distributor/vceo?view=automation');
    await contains('Tasks created');
    await press('Pause','.pilot ');
    await contains('Paused');
    await press('Saved answers','.pilot ');
    await type('.pilot-edit input','Where is the site checklist?');
    await type('.pilot-edit textarea','Check the project folder.');
    await press('Save answer','.pilot ');
    await contains('Version 1');
    await wd('POST','/window/rect',{width:405,height:850});
    await js("document.querySelector('.pilot').scrollIntoView({behavior:'instant'})");
    await shot('mobile');
    assert.ok(await js("return document.documentElement.scrollWidth<=innerWidth+1"));
    await click('.pilot-edit button[aria-label^=Forget]');
    await waitFor(()=>js("return !document.querySelector('.pilot-edit .pilot-item')"),'entry cleared');
  }catch(error){
    await shot('failure').catch(()=>{});
    console.log(await js("return document.body.innerText.slice(0,650)"));
    throw error;
  }
});
