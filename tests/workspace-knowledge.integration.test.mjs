import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';

const real=process.env.UMMUKULSU_WRITER_TEST==='1';
test('scoped app evidence and owner assignment review from chat with '+(real?'local Qwen':'a test writer'),{
  skip:!process.env.TEST_DATABASE_URL,timeout:245000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  const {db}=app;
  await app.applyMigrations(db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_WEB_SEARCH_ENABLED:'true',
    SIA_GOOGLE_SEARCH_ENABLED:'false',SIA_VOICE_ENABLED:'false',SIA_TIMEOUT_MS:'25000',
    UMMUKULSU_LOCAL_LLM:'true',SIA_REQUESTS_PER_MINUTE:'30'});
  if(real){
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.solarKnowledgeReady,'local model',85000);
  }else t.mock.getter(sharedBrain,'writerReady',()=>true);
  const api=await app.start();
  const owner=app.client(),other=app.client(),staff=app.client();
  await owner.register('knowledge-owner');
  await other.register('knowledge-other');
  await staff.register('knowledge-sales');
  const company=await owner.createCompany('knowledge-a'),second=await other.createCompany('knowledge-b');
  await db.query("INSERT INTO company_memberships(id,user_id,company_id,role_id) VALUES($1,$2,$3,'sales')",
    [randomUUID(),staff.user.id,company]);
  await db.query(`WITH contacts AS (
    INSERT INTO company_contacts(id,company_id,kind,name)
    SELECT gen_random_uuid(),tenant,'individual','Private contact' FROM unnest($1::uuid[]) AS tenant
    RETURNING id,company_id)
    INSERT INTO crm_leads(id,company_id,contact_id,title,source,interest,location,priority)
    SELECT gen_random_uuid(),company_id,id,'Private lead','Walk-in','','Private address','high' FROM contacts`,
    [[company,second,second]]);
  const external=[],requests=[];
  const local=globalThis.fetch,respond=sharedBrain.respond.bind(sharedBrain);
  t.mock.method(globalThis,'fetch',(url,options)=>{
    if(String(url).startsWith('https://')){
      external.push(new URL(url).hostname);
      throw new Error('Unexpected external request');
    }
    return local(url,options);
  });
  let duringGeneration;
  t.mock.method(sharedBrain,'respond',async(body,deadline)=>{
    const request=JSON.parse(body);
    requests.push(request);
    if(real)return respond(body,deadline);
    if(request.mode==='autopilot')return {picks:[0]};
    if(duringGeneration)await duringGeneration();
    const evidence=request.evidence?JSON.parse(request.evidence):{};
    return {factIds:[],questionIds:[],answer:evidence.screen||evidence.workspace||'Test writer'};
  });
  const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
  const threads=new Set();
  const send=async(prompt,who=owner,thread=randomUUID(),webSearch=true)=>{
    const requestId=threads.has(thread)?randomUUID():thread;
    threads.add(thread);
    const result=await who.request('/companies/current/sia/messages','POST',{
      requestId,conversationId:thread,tool:'business',input:{},prompt,useProvider:true,expectedProvider:'ummukulsu',webSearch});
    const reply=ok(result).reply;
    if(real)t.diagnostic(prompt+' → '+reply.text);
    assert.ok(reply.text);
    assert.equal(reply.web,undefined);
    return reply;
  };
  const thread=randomUUID();
  const help=await send('so you cant able to handle this dashboard',owner,thread);
  assert.ok(help.actions.some(a=>a.path.includes('automation')));
  const analyse=await send('analyse it',owner,thread);
  const active=reply=>reply.facts.find(f=>f.label==='Active opportunities').text;
  assert.equal(active(analyse),'1');
  const secondOverview=await send('Analyze my dashboard',other);
  assert.equal(active(secondOverview),'2');
  for(const answer of [analyse,secondOverview]){
    assert.equal(answer.summary,true);
    assert.doesNotMatch(answer.text,/\b(?:zero|no active|no open)\b/i);
  }
  const guide=await send('Where do I record an invoice payment?');
  assert.equal(guide.actions[0].path,'/distributor/accounts');
  assert.equal(guide.text,'Autopilot → Accounts & finance\nRecord invoice collection');
  const setup=await send('run autopilot now');
  assert.equal(setup.pilot,true);
  assert.match(setup.text,/Paused.*Set up/);
  ok(await owner.request('/companies/current/automation/autopilot/policy','PUT',{
    revision:0,staff:[staff.user.id],mode:'review',goal:'leads',loadLimit:8,dailyLimit:4,confirm:true}));
  const plan=await send('prepare an assignment plan');
  assert.equal(plan.pilot,true);
  assert.match(plan.text,/Review first.*Prepare plan/);
  assert.equal((await db.query('SELECT count(*)::int n FROM executive_runs WHERE company_id=$1',[company])).rows[0].n,0);
  const tasks=async tenant=>(await db.query('SELECT assignee_id FROM business_tasks WHERE company_id=$1',[tenant])).rows;
  assert.deepEqual(await tasks(company),[]);
  assert.doesNotMatch(JSON.stringify(requests),/Private|knowledge-owner|[a-f0-9]{8}-[a-f0-9]{4}-/);
  const menu=await send('How do I create a quotation?');
  assert.equal(menu.actions[0].path,'/distributor/quotation/new');
  assert.equal(menu.text,'Autopilot → Customers & sales → Create quotation');
  const name=await send('what is my company name');
  assert.equal(name.companyName,'[ISOLATED TEST] knowledge-a');
  assert.doesNotMatch(name.text,/\[|insert|placeholder/i);
  assert.doesNotMatch(JSON.stringify(requests),/ISOLATED TEST|knowledge-[ab]/);
  if(!real){
    const id=randomUUID();
    duringGeneration=()=>db.query("UPDATE crm_leads SET stage='lost' WHERE company_id=$1",[second]);
    const changed=await other.request('/companies/current/sia/messages','POST',{
      requestId:id,conversationId:id,tool:'business',input:{},prompt:'analyse my dashboard',useProvider:true,
      expectedProvider:'ummukulsu',webSearch:true});
    duringGeneration=null;
    assert.equal(changed.status,409,JSON.stringify(changed.data));
    assert.equal(active(await send('analyse my dashboard',other)),'0');
  }else{
    const about=randomUUID();
    for(const prompt of ['what is your model name','i thing you are qwen','so what is qwen',
      'are you using the support of qwen','so you are fully custom developed ai']){
      const answer=(await send(prompt,owner,about)).text;
      assert.match(answer,/qwen/i);
      assert.doesNotMatch(answer,/not (?:using )?qwen|fully custom developed/i);
    }
    assert.match((await send('where from you learned solar thinks',owner,about)).text,/solar|photovoltaic/i);
    assert.match((await send('what is this dash baord name',owner,about)).text,/MY SOLAR.*Business Owner|Business Owner.*MY SOLAR/i);
    for(const question of ['what is heart','what is hacking']){
      assert.match((await send(question,owner,about)).text,/solar|workspace/i);
    }
  }
  if(process.env.VCEO_CHAT_BROWSER==='1'){
    const {go,as,js,type,click,press,wd,shot}=await workspaceBrowser(t,{
      webPort,api,artifactDirectory:'.verification/workspace-knowledge'});
    await as(owner);
    await go('/distributor/dashboard');
    const contains=(selector,text)=>waitFor(()=>js('return document.querySelector(arguments[0])?.innerText.includes(arguments[1])',selector,text),text,30000);
    try{
      await waitFor(()=>js('return !!document.querySelector(".vc-compose textarea:enabled")'),'chat ready',30000);
      await type('.vc-compose textarea','analyse my dashboard');
      await click('.vc-send[data-ready=true] button');
      await contains('.vc-log .vc-count','Active opportunities');
      await contains('.vc-log .vc-count','1');
      await waitFor(()=>js('return !document.querySelector(".vc-log article:last-of-type").getAnimations().some(a=>a.playState==="running")'),'dashboard reply settled');
      await shot('overview');
      await type('.vc-compose textarea','run autopilot now');
      await click('.vc-send[data-ready=true] button');
      await contains('.vc-log','Open Autopilot');
      await press('Open Autopilot','.vc-log ');
      const panel='.vc-plan-drawer .pilot';
      await contains(panel,'Prepare plan');
      // The panel can load before the HeroUI drawer has finished sliding in.
      await waitFor(()=>js(`const dialog=document.querySelector('.vc-plan-drawer');
        const button=[...dialog.querySelectorAll('button')].find(b=>b.textContent.trim()==='Prepare plan');
        if(!button || button.disabled)return false;
        const rect=button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)) &&
          !dialog.getAnimations().some(animation=>animation.playState==='running');`),'Autopilot controls ready');
      await press('Prepare plan',panel+' ');
      await contains(panel,'Awaiting approval');
      assert.deepEqual(await tasks(company),[]);
      await shot('review');
      await wd('POST','/window/rect',{width:405,height:850});
      await js('document.querySelector(".vc-plan-drawer .pilot").scrollIntoView({behavior:"instant"})');
      await shot('mobile');
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1'));
      await press('Approve & execute',panel+' ');
      await waitFor(async()=> (await tasks(company)).length===1,'approved assignment');
      assert.deepEqual(await tasks(company),[{assignee_id:staff.user.id}]);
      assert.deepEqual(await tasks(second),[]);
    }catch(error){
      await shot('failure').catch(()=>{});
      t.diagnostic(await js('return document.body.innerText.slice(-850)'));
      throw error;
    }
  }
  assert.deepEqual(external,[]);
});
