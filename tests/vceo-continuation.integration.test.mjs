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
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'cohere',SIA_SETUP_CHAT_ENABLED:'true',
    SIA_MODEL:'fixture',COHERE_API_KEY:'offline-only',SIA_REQUESTS_PER_MINUTE:'30'});
  await app.start();
  const {protectReply}=await import('../server/sia/conversations.js');
  const local=globalThis.fetch, calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if (String(url).startsWith(app.base+'/api/')) return local(url,options);
    const {messages}=JSON.parse(options.body);
    calls.push(messages);
    const {prompt}=JSON.parse(messages.at(-1).content);
    const answer=prompt==='Please do it now' ? 'I added them to the roster.' : 'Let’s review the plan.';
    return Response.json({finish_reason:'COMPLETE',message:{content:[
      {type:'text',text:JSON.stringify({answer,factIds:[],questionIds:[]})}
    ]}});
  });
  const owner=app.client(), staff=app.client(), outside=app.client();
  await owner.register('conversation-owner');
  await staff.register('conversation-staff');
  await outside.register('conversation-other');
  const company=await owner.createCompany('conversation-company');
  const other=await outside.createCompany('conversation-other-company');
  const base='/companies/current/sia';
  let conversationId;
  async function ask(prompt, useProvider=true) {
    const requestId=randomUUID();
    conversationId??=requestId;
    const response=await owner.request(base+'/messages','POST',{
      requestId,conversationId,tool:'business',input:{},prompt,useProvider,...useProvider?{expectedProvider:'cohere'}:{}
    });
    assert.equal(response.status,200,JSON.stringify(response.data));
    return response.data.reply;
  }
  const detail='Mira Das, Manager, Day shift, 00000000, mira@example.invalid, test note';
  const otherMember=randomUUID();
  await db.query("INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_name) VALUES($1,$2,$3,'sales','Mira Das')",
    [otherMember,other,staff.user.id]);
  const draft = await ask(detail);
  assert.match(draft.text,/draft for Mira Das.*Manager.*Day shift/);
  assert.doesNotMatch(draft.text,/00000000|example.invalid|test note/);
  assert.equal(draft.actions[0].path,'/distributor/team?view=add');
  assert.match((await ask('how many  employees  available now')).text,/0 active employees/);
  assert.match((await ask('then who is mira das')).text,/You mentioned Mira Das.*no current employee/);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM company_memberships WHERE company_id=$1 AND role_id<>'owner'",[company])).rows[0].n,0);
  assert.equal(calls.length,0);
  // Simulate a saved reply from before the read-only guard.
  const scope=(await db.query('SELECT conversation_scope FROM sia_requests WHERE id=$1',[conversationId])).rows[0].conversation_scope;
  await db.query('UPDATE sia_requests SET reply_sealed=$1 WHERE id=$2',[protectReply(scope,conversationId,conversationId,
    {text:'Mira Das added to roster: Manager, Day shift.',provider:'cohere'}),conversationId]);
  const history=await owner.request(base+'/history/chats/'+conversationId);
  assert.match(history.data.turns[0].reply.notice,/Correction/);
  assert.match((await ask('What was her role?')).text,/Mira Das.*Manager.*wrong to say/);
  const member=randomUUID();
  await db.query("INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_name) VALUES($1,$2,$3,'sales','Mira Das')",
    [member,company,staff.user.id]);
  assert.match((await ask('Is Mira Das on the team?',false)).text,/One employee.*active/);
  assert.match((await ask('How many employees are available now?')).text,/1 active employee.*No attendance.*can’t confirm/);
  const revision=randomUUID();
  for(const [number,status] of [[1,'present'],[2,'half_day']]) {
    await db.query(`INSERT INTO employee_attendance_revisions(id,revision,company_id,employee_id,work_date,status,worked_minutes,note,recorded_by)
      VALUES ($1,$2,$3,$4,(now() AT TIME ZONE 'Asia/Kolkata')::date,$5,120,'private note',$6)`,
      [revision,number,company,member,status,owner.user.id]);
  }
  assert.match((await ask('staff availability',false)).text,/0 present, 1 on a half day, 0 absent or on leave and 0 unrecorded.*can’t confirm/);
  const contact=randomUUID();
  await db.query(`INSERT INTO company_contacts(id,company_id,kind,name) VALUES
    ($1,$2,'individual','Test customer'),($3,$4,'business','Other tenant')`,[contact,company,randomUUID(),other]);
  await db.query(`INSERT INTO crm_leads(id,company_id,contact_id,title,source,interest,location,priority,follow_up)
    VALUES($1,$2,$3,'Test lead','manual','solar','Kochi','normal',current_date-2)`,[randomUUID(),company,contact]);
  assert.match((await ask('what  is  current customer  status')).text,/1 customer contact.*1 open lead.*0 unread enquiries.*1 follow-up is overdue/);
  assert.equal(calls.length,0);
  await ask('Prepare a plan for next week');
  await ask('private company-only input',false);
  await ask('Continue that plan');
  const last=calls.at(-1);
  assert.equal(last[0].role,'system');
  assert.deepEqual(last.slice(-3).map(m=>m.role),['user','assistant','user']);
  assert.match(JSON.stringify(last),/current customer status/);
  assert.match(last.at(-3).content,/Prepare a plan/);
  assert.match(last.at(-2).content,/review the plan/);
  assert.doesNotMatch(JSON.stringify(last),/Mira Das|mira@example.invalid|00000000|private company-only input|private note|Other tenant/);
  assert.match((await ask('Please do it now')).text,/No action was taken/);
  assert.match((await ask('Who is Mira Das?')).text,/You mentioned Mira Das/);
  const previous=conversationId;
  conversationId=null;
  const fresh=await ask('Who is Mira Das?');
  assert.doesNotMatch(fresh.text,/mentioned|Manager|Day shift/);
  assert.equal((await outside.request(base+'/history/chats/'+previous)).status,404);
});
