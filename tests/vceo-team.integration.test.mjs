import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {ownerForm} from '../client/components/ui/vceo-owner-forms.js';

test('chat prepares a private team member and hands the name to the owner for a separate employee review',{
  skip:!process.env.TEST_DATABASE_URL,timeout:90000
},async t=>{
  const app=await isolatedApp(t,{existingCompanyPolicy:true});
  const {db}=app;
  await app.applyMigrations(db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_PROVIDER:'cohere',
    SIA_MODEL:'fixture',COHERE_API_KEY:'offline-only',SIA_REQUESTS_PER_MINUTE:'30'});
  await app.start();
  const original=globalThis.fetch,external=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(String(url).startsWith(app.base+'/api/'))return original(url,options);
    external.push(String(url));throw new Error('Unexpected provider request');
  });
  const owner=app.client(),other=app.client();
  await owner.register('owner-commands');
  await other.register('other-commands');
  const base='/companies/current/sia/messages';
  let setupChat;
  const send=async(client,prompt,setup=false,useProvider=true,voiceMode=false)=>{
    const requestId=randomUUID();
    const r=await client.request(setup?'/business/sia/messages':base,'POST',{
      prompt,requestId,conversationId:setup?(setupChat??=requestId):requestId,tool:setup?'setup':'business',input:{},useProvider,
      ...voiceMode && {voiceMode:true,voiceLanguage:'en'},...(useProvider && {expectedProvider:'cohere'})});
    assert.equal(r.status,200,prompt+JSON.stringify(r.data));
    return r.data.reply;
  };
  const question='hey ummukulsu  what  id  current  acount setup status';
  await db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  assert.match((await send(owner,question,true,false)).text,/no saved registration draft/i);
  const draft={flowVersion:3,step:1,fields:{name:'Maxpase',address:'Private living address',operationKey:randomUUID()},
    products:['inverters'],listingServices:['maintenance'],team:[{role:'sales_executive',count:1}]};
  assert.equal((await owner.request('/auth/setup-draft','PUT',{revision:null,draft})).status,200);
  const progress=await send(owner,question,true);
  assert.match(progress.text,/Maxpase.*step 2 of 6/);
  assert.doesNotMatch(JSON.stringify(progress),/Private living/);
  const read=async path=>{
    const r=await owner.request(path);
    assert.equal(r.status,200,path+JSON.stringify(r.data));return r.data;
  };
  const save=async(form,input={},client=owner,expected=null)=>{
    const fields=Object.fromEntries(form.fields.map(f=>[f.name,f.value]));
    const values={...fields,...input};
    const path=typeof form.path==='function'?form.path(values):form.path;
    const r=await client.request(path,form.method||'POST',{...(form.transform?form.transform(values):values),...form.fixed});
    assert.ok(expected?r.status===expected:r.status>=200&&r.status<300,path+' '+r.status+' '+JSON.stringify(r.data));
    return r.data;
  };
  const typo='okay now  add the team memeber';
  const team=await send(owner,typo,true);
  assert.match(team.text,/Maxpase.*private team plan/);
  assert.doesNotMatch(JSON.stringify(team),/Private living/);
  assert.equal(team.review.section,'team');
  const spoken=await send(owner,'Add team member',true,false,true);
  assert.deepEqual(spoken.review,team.review);
  const plan=await ownerForm(read,team.review,{},owner.user.id,randomUUID());
  assert.deepEqual((await read('/auth/setup-draft')).draft,draft);
  const member={name:'Sonia',role:'sales_executive'};
  const {revision}=await save(plan,member);
  await save(plan,member,owner,409);
  const planned={...draft,team:[{role:member.role,count:2,names:[member.name]}]};
  assert.deepEqual((await read('/auth/setup-draft')).draft,planned);
  const summary=await send(owner,'How many team members do I have?',true);
  assert.match(summary.text,/2 planned positions/);
  assert.doesNotMatch(JSON.stringify(summary),/Sonia|Private living/);
  assert.equal((await other.request('/auth/setup-draft')).data.draft,null);
  assert.equal((await owner.request('/auth/setup-draft','PUT',{revision,draft:{...draft,team:[{role:member.role,count:1,names:['One','Two']}]}})).status,400);
  assert.equal((await db.query('SELECT id FROM company_memberships WHERE user_id=$1',[owner.user.id])).rowCount,0);
  const workspacePlan={otherProducts:'',products:draft.products,website:'',emergencyContact:'9123456789',
    whatsapp:'9123456789',team:[{role:member.role,count:2}]};
  const created=await owner.request('/companies','POST',{name:'live-company',city:'Kochi',email:'live@example.invalid',
    phone:'',operationKey:draft.fields.operationKey,workspacePlan});
  assert.equal(created.status,201,JSON.stringify(created.data));
  const company=created.data.company.id;
  await db.query("UPDATE companies SET lifecycle='active' WHERE id=$1",[company]);
  await db.query('DELETE FROM company_os_enrolment WHERE company_id=$1',[company]);
  await owner.session();
  assert.equal((await read('/auth/setup-draft')).draft,null);
  const rows=await db.query("SELECT metadata FROM audit_events WHERE action='onboarding.private_draft'");
  assert.doesNotMatch(JSON.stringify(rows.rows),/Sonia/);
  assert.deepEqual((await db.query('SELECT plan FROM company_workspace_plans WHERE company_id=$1',[company])).rows[0].plan,workspacePlan);
  const directory=await read('/companies/current/team/directory?planned=1');
  assert.deepEqual(directory.plannedMembers,[member]);
  assert.deepEqual(directory.employees,[]);
  assert.deepEqual(directory.invitations,[]);
  await other.createCompany('other-company');
  assert.deepEqual((await other.request('/companies/current/team/directory?planned=1')).data.plannedMembers,[]);
  const ask=prompt=>send(owner,prompt);
  const review=(await ask(typo)).review;
  assert.equal(review.resource,'employees');
  const department=await ownerForm(read,review,{},owner.user.id,randomUUID());
  assert.ok(department.continueReview);
  await save(department,{templateCode:directory.templates.find(d=>d.designations.some(j=>j.defaultRole==='sales')).code});
  const addEmployee=await ownerForm(read,review,{},owner.user.id,randomUUID());
  assert.deepEqual(addEmployee.fields[0].suggestions,[member]);
  const job=addEmployee.fields.find(f=>f.name==='designationId').options.find(j=>j.defaultRole==='sales');
  const {employee}=await save(addEmployee,{name:'Sonia',email:'sonia@example.invalid',phone:'9876543210',designationId:job.id});
  assert.equal(employee.status,'pending');
  assert.deepEqual((await read('/companies/current/team/directory')).invitations,[]);
  const saved=await read('/companies/current/team/directory?planned=1');
  assert.deepEqual(saved.employees.map(person=>person.name),[member.name]);
  assert.deepEqual(external,[]);
});
