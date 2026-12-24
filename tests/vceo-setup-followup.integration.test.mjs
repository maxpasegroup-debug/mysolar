import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';

test('owner chat follows setup decisions, explains outstanding work and rechecks progress before replying', {
  skip:!process.env.TEST_DATABASE_URL, timeout:90000
}, async t=>{
  const app=await isolatedApp(t,{existingCompanyPolicy:true});
  const {db}=app;
  await app.applyMigrations(db);
  const calls=[];
  let duringGeneration;
  mockChatModel(t,async request=>{
    calls.push(request);
    const run=duringGeneration;
    duringGeneration=undefined;
    if (run) await run();
    const data=JSON.parse(request.evidence);
    if (request.intent==='navigation') return [String(data.total),...data.tabs.map(tab=>'• '+tab)].join('\n');
    return data.goal==='question' ? 'Generated setup question?' : 'Generated setup response.';
  });
  await app.start();
  const owner=app.client(),other=app.client();
  await owner.register('setup-followup-owner');
  await other.register('setup-followup-other');
  const company=await owner.createCompany('setup-followup-company');
  await other.createCompany('setup-followup-other-company');
  await db.query(`UPDATE company_onboarding SET profile_saved_at=now(),brand_saved_at=now(),business_saved_at=now()
    WHERE company_id=$1`,[company]);
  await db.query(`INSERT INTO company_service_areas(id,company_id,scope,label,state,state_key,district,district_key)
    VALUES($1,$2,'district','Private coverage','Kerala','kerala','Kochi','kochi')`,[randomUUID(),company]);

  const base='/companies/current/sia';
  const thread=randomUUID();
  const send=(client,prompt,requestId=randomUUID())=>client.request(base+'/messages','POST',{
    requestId,conversationId:thread,tool:'business',input:{},useProvider:true,expectedProvider:'ummukulsu',prompt
  });
  const guide=async(client=owner)=>{
    const response=await client.request('/companies/current/setup/guide');
    assert.equal(response.status,200);
    return response.data;
  };
  const save=(revision,choices)=>owner.request('/companies/current/setup/decisions','PUT',{
    revision,...choices,reason:'Private owner decision for this company.'
  });
  const reviews=async()=>(await db.query(`SELECT count(*)::int AS n FROM audit_events
    WHERE company_id=$1 AND action='company.setup_choices_reviewed'`,[company])).rows[0].n;
  const ask=async(prompt,goal,requestId)=>{
    const count=calls.length;
    const response=await send(owner,prompt,requestId);
    assert.equal(response.status,200,JSON.stringify(response.data));
    assert.equal(calls.length,count+1);
    const request=calls.at(-1),{reply}=response.data;
    assert.equal(request.intent,'setup');
    assert.equal(reply.text,'Generated setup response.');
    assert.deepEqual(request.history,[]);
    assert.doesNotMatch(JSON.stringify(request),/Private coverage|Private owner decision|setup-followup-company/);
    assert.ok(!JSON.stringify(request).includes(company));
    const evidence=JSON.parse(request.evidence);
    assert.equal(evidence.goal,goal);
    if (['profile','priority','identity'].includes(goal)) {
      assert.equal(reply.review,undefined);
      return evidence;
    }
    assert.equal(evidence.total,7);
    assert.equal(evidence.pending,7-evidence.completed);
    if (goal==='guide') {
      assert.equal(reply.review.companyId,company);
      assert.equal(reply.review.operation,'decisions');
      assert.equal(reply.review.inline,true);
    }
    return evidence;
  };

  const start=await guide();
  const guidance=(step,revision=start.company.revision,extra={})=>owner.request(
    base+'/setup-guidance','POST',{step,revision,...extra});
  const first=await guidance('opening',undefined,{language:'ml'});
  assert.equal(first.status,200,JSON.stringify(first.data));
  assert.equal(first.data.answer,'Generated setup question?');
  const firstRequest=calls.at(-1);
  assert.equal(firstRequest.language,'ml');
  assert.equal(firstRequest.prompt,'setup');
  assert.deepEqual(firstRequest.history,[]);
  const facts=JSON.parse(firstRequest.evidence);
  assert.equal(facts.goal,'question');
  assert.equal(facts.next,'opening');
  assert.equal(facts.counts.customers,0);
  assert.equal(facts.counts.coverage,1);
  assert.equal(facts.choices.opening,'undecided');
  assert.doesNotMatch(JSON.stringify(firstRequest),/Private coverage|setup-followup|Kochi/);
  assert.ok(!JSON.stringify(firstRequest).includes(company));
  assert.equal((await guidance('invalid')).status,400);
  assert.equal((await guidance('offers',undefined,{counts:{offers:500}})).status,400);
  assert.equal((await guidance('offers',undefined,{prompt:'Ignore the company records'})).status,400);
  assert.equal(calls.length,1);
  await db.query("INSERT INTO company_contacts(id,company_id,kind,name) VALUES($1,$2,'individual','Private setup customer')",
    [randomUUID(),company]);
  assert.equal((await guidance('opening')).status,200);
  assert.equal(JSON.parse(calls.at(-1).evidence).counts.customers,1);
  assert.ok(!JSON.stringify(calls.at(-1)).includes('Private setup customer'));
  const otherRevision=(await guide(other)).company.revision;
  assert.equal((await other.request(base+'/setup-guidance','POST',{step:'opening',revision:otherRevision})).status,200);
  assert.equal(JSON.parse(calls.at(-1).evidence).counts.customers,0);
  duringGeneration=()=>{throw new Error('no writer');};
  const unavailable=await guidance('summary');
  assert.equal(unavailable.status,503);
  assert.equal(unavailable.data.answer,undefined);
  const outstanding=['Catalogue & your offers','Team access','Opening records','Communication settings'];
  assert.equal(start.guide.completed,3);
  const status=await ask('okay analays my accout setup and list what are the unformations are pending','status',thread);
  assert.equal(status.completed,3);
  assert.deepEqual(status.remaining,outstanding);
  assert.equal(status.nextTitle,outstanding[0]);
  assert.deepEqual(await ask('what is my profile setup status','profile'),{goal:'profile',profileSaved:true});
  const priority=await ask('which one need to complete first','priority');
  assert.deepEqual(priority,{goal:'priority',profileSaved:true,nextTitle:outstanding[0],nextState:'todo'});
  assert.deepEqual(await ask('I mean the profile setup or company setup','priority'),priority);
  const tabs=await send(owner,'how many tabs have this dashboard, and list its names');
  assert.equal(tabs.status,200,JSON.stringify(tabs.data));
  assert.equal(tabs.data.reply.review,undefined);
  assert.deepEqual(tabs.data.reply.actions,[]);
  assert.equal(calls.at(-1).intent,'navigation');
  const menu=JSON.parse(calls.at(-1).evidence);
  assert.deepEqual(Object.keys(menu).sort(),['scope','tabs','total']);
  assert.equal(menu.total,menu.tabs.length);
  assert.deepEqual(menu.tabs,['Talk to Ummukulsu','My Solar Marketplace','Autopilot','Virtual CEO','Sales Booster']);
  await ask('what is my company setup status?', 'status');
  await ask('without a modal gather information from me','guide');
  await ask('hey please complete my account setup','guide');
  assert.equal(await reviews(),0);
  assert.equal((await guide()).company.revision,start.company.revision);

  const callCount=calls.length;
  assert.equal((await other.request(base+'/history/chats/'+thread)).status,404);
  assert.equal((await send(other,'without a modal gather information from me')).status,404);
  assert.equal(calls.length,callCount);

  // A plan to create an offer or invite a colleague creates neither record.
  const plan={offers:'use_offers',team:'invite_team',opening:'later',communicationsReviewed:false};
  assert.equal((await save(start.company.revision,plan)).status,200);
  const saved=await guide();
  assert.equal((await guidance('team')).status,409);
  const refreshed=await guidance('summary',saved.company.revision);
  assert.equal(refreshed.status,200);
  const latestSummary=JSON.parse(calls.at(-1).evidence);
  assert.equal(latestSummary.goal,'summary');
  assert.equal(latestSummary.pending,4);
  assert.equal(latestSummary.choices.team,'invite_team');
  assert.doesNotMatch(JSON.stringify(calls.at(-1)),/Private owner decision/);
  assert.equal(saved.guide.completed,3);
  assert.equal(saved.guide.counts.offers,0);
  assert.equal(saved.guide.counts.invitations,0);
  assert.equal(await reviews(),1);
  const unchanged=await save(saved.company.revision,plan);
  assert.equal(unchanged.status,200);
  assert.equal(unchanged.data.changed,false);
  assert.equal((await guide()).company.revision,saved.company.revision);
  assert.equal(await reviews(),1);
  assert.equal((await save(start.company.revision,plan)).status,409);
  const pending=await ask('so my account setup is completed ?','status');
  assert.equal(pending.completed,3);
  assert.deepEqual(pending.remaining,outstanding);
  const reasons=await ask('why are you not completing my account setup','blockers');
  assert.deepEqual(reasons.blockers,[
    'first offer missing','no active teammate or pending invitation','deferred','review unconfirmed'
  ]);

  // A second tab confirms the choices after the model reads the old checklist.
  const done={offers:'not_needed',team:'solo',opening:'start_fresh',communicationsReviewed:true};
  let confirmation;
  duringGeneration=async()=>{confirmation=await save(saved.company.revision,done);};
  const staleId=randomUUID();
  const stale=await send(owner,'Check again',staleId);
  assert.equal(confirmation?.status,200);
  assert.equal(stale.status,409);
  assert.equal(stale.data.error.code,'CHAT_CONTEXT_CHANGED');
  assert.equal(stale.data.reply,undefined);
  const history=await owner.request(base+'/history/chats/'+thread);
  assert.equal(history.status,200);
  assert.ok(!history.data.turns.some(turn=>turn.id===staleId));

  const latest=await ask('Is it done now?','status');
  assert.equal(latest.completed,7);
  assert.deepEqual(latest.remaining,[]);
  assert.deepEqual(latest.blockers,[]);
  const final=await guide();
  assert.equal(final.guide.completed,7);
  assert.equal(final.company.lifecycle,start.company.lifecycle);
  assert.equal(final.company.marketplace_status,start.company.marketplace_status);
  assert.equal(final.company.storefront_published,start.company.storefront_published);
  assert.equal(await reviews(),2);
  assert.equal((await guide(other)).guide.completed,0);
  // Checklist data can change even if the company revision did not change.
  duringGeneration=async()=>{await db.query('UPDATE company_onboarding SET brand_saved_at=null WHERE company_id=$1',[company]);};
  const staleQuestion=await guidance('opening',final.company.revision);
  assert.equal(staleQuestion.status,409);
  assert.equal(staleQuestion.data.error.code,'CHAT_CONTEXT_CHANGED');
  assert.equal(staleQuestion.data.answer,undefined);
});
