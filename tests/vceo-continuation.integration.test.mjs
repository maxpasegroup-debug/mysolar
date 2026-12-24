import {sharedBrain} from '../server/sia/brain.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Virtual CEO distinguishes conversation details from live directory, attendance and CRM records', {
  skip:!process.env.TEST_DATABASE_URL, timeout:90000
}, async t=>{
  const app=await isolatedApp(t,{existingCompanyPolicy:true});
  const {db}=app;
  await app.applyMigrations(db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_SETUP_CHAT_ENABLED:'true',
    SIA_REQUESTS_PER_MINUTE:'30',UMMUKULSU_LOCAL_LLM:'true'});
  t.mock.getter(sharedBrain,'writerReady',()=>true);
  await app.start();
  const {protectReply}=await import('../server/sia/conversations.js');
  const calls=[];
  const generated='Let’s review the plan.';
  const evidence=()=>JSON.parse(calls.at(-1).evidence);
  t.mock.method(sharedBrain,'respond',async body=>{
    const request=JSON.parse(body);
    calls.push(request);
    const answer=request.prompt==='Please do it now' ? 'I added them to the roster.' : generated;
    return {answer,factIds:[],questionIds:[]};
  });
  const owner=app.client(), staff=app.client(), outside=app.client();
  await owner.register('conversation-owner');
  await staff.register('conversation-staff');
  await outside.register('conversation-other');
  const company=await owner.createCompany('conversation-company');
  const other=await outside.createCompany('conversation-other-company');
  const base='/companies/current/sia';
  let conversationId;
  async function request(prompt, useProvider=true) {
    const requestId=randomUUID();
    conversationId??=requestId;
    return owner.request(base+'/messages','POST',{
      requestId,conversationId,tool:'business',input:{},prompt,useProvider,...useProvider?{expectedProvider:'ummukulsu'}:{}
    });
  }
  async function ask(prompt) {
    const before=calls.length;
    const response=await request(prompt);
    assert.equal(response.status,200,JSON.stringify(response.data));
    assert.equal(calls.length,before+1);
    assert.equal(response.data.reply.provider,'ummukulsu');
    assert.equal(response.data.reply.text,generated);
    assert.doesNotMatch(JSON.stringify(calls.at(-1)),/Mira Das|mira@example.invalid|00000000|private company-only input|private note|Other tenant|test note/i);
    return response.data.reply;
  }
  const detail='Mira Das, Manager, Day shift, 00000000, mira@example.invalid, test note';
  const otherMember=randomUUID();
  await db.query("INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_name) VALUES($1,$2,$3,'sales','Mira Das')",
    [otherMember,other,staff.user.id]);
  const draft = await ask(detail);
  assert.equal(draft.review.value,'Mira Das');
  assert.equal(evidence().draft,true);
  assert.equal(evidence().reviewRequired,true);
  assert.equal(evidence().employeeCreated,false);
  assert.doesNotMatch(draft.text,/00000000|example.invalid|test note/);
  assert.equal(draft.actions[0].path,'/distributor/team?view=add');
  await ask('how many  employees  available now');
  assert.equal(evidence().activeEmployeesExcludingOwner,0);
  await ask('then who is mira das');
  assert.equal(calls.at(-1).intent,'person');
  assert.equal(evidence().draft,true);
  assert.equal(evidence().matches,0);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM company_memberships WHERE company_id=$1 AND role_id<>'owner'",[company])).rows[0].n,0);
  assert.equal(calls.length,3);
  // Simulate a saved reply from before the read-only guard.
  const scope=(await db.query('SELECT conversation_scope FROM sia_requests WHERE id=$1',[conversationId])).rows[0].conversation_scope;
  await db.query('UPDATE sia_requests SET reply_sealed=$1 WHERE id=$2',[protectReply(scope,conversationId,conversationId,
    {text:'Mira Das added to roster: Manager, Day shift.',provider:'ummukulsu'}),conversationId]);
  const history=await owner.request(base+'/history/chats/'+conversationId);
  assert.match(history.data.turns[0].reply.notice,/Correction/);
  await ask('What was her role?');
  assert.equal(evidence().previousClaimIncorrect,true);
  assert.equal(evidence().employeeCreated,false);
  const member=randomUUID();
  await db.query("INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_name) VALUES($1,$2,$3,'sales','Mira Das')",
    [member,company,staff.user.id]);
  await ask('Is Mira Das on the team?');
  assert.equal(evidence().matches,1);
  assert.equal(evidence().active,1);
  await ask('How many employees are available now?');
  assert.equal(evidence().activeEmployeesExcludingOwner,1);
  assert.equal(evidence().recorded,0);
  assert.equal(evidence().availability,'unknown');
  const revision=randomUUID();
  for(const [number,status] of [[1,'present'],[2,'half_day']]) {
    await db.query(`INSERT INTO employee_attendance_revisions(id,revision,company_id,employee_id,work_date,status,worked_minutes,note,recorded_by)
      VALUES ($1,$2,$3,$4,(now() AT TIME ZONE 'Asia/Kolkata')::date,$5,120,'private note',$6)`,
      [revision,number,company,member,status,owner.user.id]);
  }
  await ask('staff availability');
  assert.deepEqual(evidence(),{activeEmployeesExcludingOwner:1,pending:0,recorded:1,
    present:0,halfDay:1,availability:'unknown'});
  const contact=randomUUID();
  await db.query(`INSERT INTO company_contacts(id,company_id,kind,name) VALUES
    ($1,$2,'individual','Test customer'),($3,$4,'business','Other tenant')`,[contact,company,randomUUID(),other]);
  await db.query(`INSERT INTO crm_leads(id,company_id,contact_id,title,source,interest,location,priority,follow_up)
    VALUES($1,$2,$3,'Test lead','manual','solar','Kochi','normal',current_date-2)`,[randomUUID(),company,contact]);
  await ask('what  is  current customer  status');
  assert.deepEqual(evidence(),{contacts:1,openLeads:1,unreadEnquiries:0,overdueFollowUps:1});
  assert.equal(calls.length,8);
  await ask('Prepare a plan for a solar exhibition');
  const denied=await request('private company-only input',false);
  assert.equal(denied.status,400);
  assert.equal(calls.length,9);
  await ask('Continue that plan');
  const last=calls.at(-1);
  assert.equal(last.prompt,'Continue that plan');
  assert.deepEqual(last.history,['Prepare a plan for a solar exhibition']);
  assert.doesNotMatch(JSON.stringify(last),/review the plan/);
  assert.doesNotMatch(JSON.stringify(last),/Mira Das|mira@example.invalid|00000000|private company-only input|private note|Other tenant/);
  const invalid=await request('Please do it now');
  assert.equal(invalid.status,502);
  assert.equal(invalid.data.reply,undefined);
  assert.doesNotMatch(JSON.stringify((await owner.request(base+'/history/chats/'+conversationId)).data),/I added them/);
  await ask('Who is Mira Das?');
  assert.equal(evidence().draft,true);
  assert.equal(evidence().matches,1);
  const previous=conversationId;
  conversationId=null;
  const fresh=await ask('Who is Mira Das?');
  assert.equal(calls.at(-1).intent,'lookup');
  assert.equal(evidence().draft,false);
  assert.equal(evidence().active,1);
  assert.doesNotMatch(fresh.text,/mentioned|Manager|Day shift/);
  assert.equal((await outside.request(base+'/history/chats/'+previous)).status,404);
});
