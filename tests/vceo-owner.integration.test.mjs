import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {ownerForm} from '../client/components/ui/vceo-owner-forms.js';
import {ownerResources} from '../shared/vceo-owner.js';

test('owner chat checks current progress, scopes records and hands confirmed edits to domain APIs',{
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
  const send=async(client,prompt,setup=false,useProvider=true,voiceMode=false)=>{
    const requestId=randomUUID();
    const r=await client.request(setup?'/business/sia/messages':base,'POST',{
      prompt,requestId,conversationId:requestId,tool:setup?'setup':'business',input:{},useProvider,
      ...voiceMode && {voiceMode:true,voiceLanguage:'en'},...(useProvider && {expectedProvider:'cohere'})});
    assert.equal(r.status,200,prompt+JSON.stringify(r.data));
    return r.data.reply;
  };
  const question='hey ummukulsu  what  id  current  acount setup status';
  await db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  assert.match((await send(owner,question,true,false)).text,/no saved registration draft/i);
  const draft={flowVersion:3,step:2,fields:{name:'Maxpase',address:'Private living address'},products:[],team:[]};
  assert.equal((await owner.request('/auth/setup-draft','PUT',{revision:null,draft})).status,200);
  const progress=await send(owner,question,true);
  assert.match(progress.text,/Maxpase.*step 3 of 6/);
  assert.doesNotMatch(JSON.stringify(progress),/Private living/);
  const company=await owner.createCompany('live-company');
  await other.createCompany('other-company');
  const ask=prompt=>send(owner,prompt);
  for (const section of ['offers','quotations','enquiries']) {
    const reply=await send(other,'list '+section);
    assert.match(reply.text,/ · 0/);
  }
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
  const prepare=async(prompt,row={})=>ownerForm(read,(await ask(prompt)).review,row,owner.user.id,randomUUID());
  const status=await ask(question);
  const {guide}=await read('/companies/current/setup/guide');
  assert.match(status.text,/live-company · active/);
  assert.ok(status.text.includes(guide.completed+' of '+guide.total));
  assert.equal(status.review.companyId,company);
  const choices=await ownerForm(read,status.review,{},owner.user.id,randomUUID());
  await save(choices,{team:'solo',reason:'Only the owner works here.'});
  assert.ok((await ask(question)).text.includes((guide.completed+1)+' of '+guide.total));
  for (const [kind,[label]] of Object.entries(ownerResources)) {
    const answer=await ask('list '+label);
    assert.match(answer.text,/matching/i,kind);
  }
  const form=await prepare('add customer Anjali');
  assert.match((await ask('list customers')).text,/No matching/);
  const customer=await save(form);
  assert.equal((await save(form)).id,customer.id);
  assert.match((await ask('list customers')).text,/Anjali/);
  assert.doesNotMatch((await send(other,'list customers')).text,/Anjali/);
  const get=async(kind,id)=>(await read('/companies/current/operations/record/'+kind+'/'+id)).record;
  const details=await get('contacts',customer.id);
  const edit=await prepare('update customer Anjali',details);
  await save(edit,{name:'Changed'},other,404);
  await save(edit,{name:'Anjali Kumar'});
  await save(edit,{name:'Stale'},owner,409);
  assert.equal((await get('contacts',customer.id)).name,'Anjali Kumar');
  const {tomorrow}=(await db.query("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date+1)::text AS tomorrow")).rows[0];
  const task=await save(await prepare('create task Call Anjali'),{dueDate:tomorrow,priority:'high'});
  const taskList='/companies/current/operations/list/tasks?priority=high&view=';
  assert.deepEqual((await read(taskList+'tomorrow')).items.map(row=>row.id),[task.id]);
  assert.equal((await read(taskList+'today')).total,0);
  assert.match((await send(owner,'List high priority tasks due tomorrow',false,false,true)).text,/Call Anjali/);
  assert.doesNotMatch((await send(owner,'List high priority tasks due today',false,false,true)).text,/Call Anjali/);
  const cancel=await prepare('delete task Call Anjali',await get('tasks',task.id));
  assert.equal((await get('tasks',task.id)).status,'open');
  await save(cancel,{completionNotes:'Cancelled at customer request.'});
  assert.equal((await get('tasks',task.id)).status,'cancelled');
  const project=await save(await prepare('create project Garden'),{contactId:customer.id,reference:'P01',location:'Kochi',
    scope:'Rooftop installation',equipment:'Panels',reason:'Standalone site survey approved.'});
  const fileId=randomUUID();
  await db.query("INSERT INTO managed_files(id,company_id,record_kind,record_id,uploaded_by,filename,mime,size,sha256,payload,scan_status) VALUES($1,$2,'projects',$3,$4,'example.pdf','application/pdf',4,'hash','test','clean')",
    [fileId,company,project.id,owner.user.id]);
  const remove=await prepare('delete file from project Garden',await get('projects',project.id));
  await save(remove,{id:fileId});
  assert.equal((await db.query('SELECT payload FROM managed_files WHERE id=$1',[fileId])).rows[0].payload,null);
  const build=(resource,operation='create',row={})=>ownerForm(read,{resource,operation},row,owner.user.id,randomUUID());
  const supplier=await save(await build('suppliers'),{name:'Panels Inc'});
  const item=await save(await build('inventory'),{name:'Panel',sku:'P-1',warehouse:'Main'});
  await save(await build('inventory','update',await get('inventory',item.id)),{threshold:'2'});
  const spokenAction=async(prompt,row)=>ownerForm(read,(await send(owner,prompt,false,false,true)).review,row,owner.user.id,randomUUID());
  const movement=await spokenAction('increase stock Panel by 3',await get('inventory',item.id));
  const adjustment={quantity:'3',kind:'adjustment',direction:'add',reason:'Verified count of solar panels'};
  await save(movement,adjustment);
  await save(movement,adjustment);
  assert.equal((await read('/companies/current/operations/record/inventory/'+item.id)).stock.onHand,'3000');
  await save(await spokenAction('set customer Anjali Kumar credit limit to 2500',await get('contacts',customer.id)),
    {limit:'2500',status:'open',reason:'Approved retail credit terms'});
  assert.equal(String((await get('contacts',customer.id)).credit_limit_paise),'250000');
  const recordPrompt=async(client,pageRecord)=>{
    const requestId=randomUUID();
    return client.request(base,'POST',{requestId,conversationId:requestId,prompt:'Edit this customer',
      tool:'business',input:{},useProvider:false,pageRecord,voiceMode:true,voiceLanguage:'en'});
  };
  const page={resource:'contacts',id:customer.id};
  assert.equal((await recordPrompt(owner,page)).data.reply.review.target.id,customer.id);
  const hidden=await recordPrompt(other,page);
  assert.equal(hidden.data.reply.review,undefined);
  assert.doesNotMatch(JSON.stringify(hidden.data.reply),/Anjali/);
  assert.equal((await recordPrompt(owner,{...page,resource:'not-an-operation'})).status,400);
  const po=await save(await build('purchases'),{supplierId:supplier.id,itemId:item.id,reference:'PO01',taxMode:'exempt',quantity:'1',unitPrice:'100',taxRate:''});
  await save(await build('purchases','remove',await get('purchases',po.id)),{reason:'Cancelled by owner'});
  await save(await build('bills'),{supplierId:supplier.id,reference:'B001',taxMode:'unknown',amount:'100',dueDate:'2031-12-14',evidenceReference:'BILL01'});
  const lead=await save(await build('leads'),{contactId:customer.id,title:'Solar site',interest:'Panels',location:'Kochi'});
  await save(await build('leads','update',await get('leads',lead.id)),{priority:'high'});
  await save(await build('service'),{contactId:customer.id,reference:'SR01',issue:'Check panel.'});
  await save(await build('funding'),{contactId:customer.id,reference:'F01',institution:'Bank',programme:'Solar loan',requestedAmount:'100',kind:'loan'});
  const {templates}=await read('/companies/current/team/directory');
  const department=await owner.request('/companies/current/team/departments','POST',{templateCode:templates.find(d=>d.designations.some(j=>j.defaultRole==='sales')).code});
  assert.equal(department.status,201);
  const addEmployee=await build('employees');
  const job=addEmployee.fields.find(f=>f.name==='designationId').options.find(j=>j.defaultRole==='sales');
  const {employee}=await save(addEmployee,{name:'Sonia',email:'sonia@example.invalid',phone:'9876543210',designationId:job.id});
  await save(await build('employees','remove',employee));
  await save(await prepare('edit company profile'),{legalName:'Test co',contactPerson:'Example',phone:'9123456780',
    address:'Office',state:'Kerala',district:'Ernakulam',pin:'682001'});
  await save(await prepare('edit branding'),{description:'Business listing.'});
  await save(await prepare('edit service areas'),{services:['solar_panels'],areas:'Kochi'});
  const erase=await prepare('delete customer Anjali Kumar',await get('contacts',customer.id));
  await save(erase,{},owner,409);
  const unused=await save(await build('contacts'),{name:'Unused'});
  const deletion=await prepare('delete customer Unused',await get('contacts',unused.id));
  await save(deletion,{confirm:false},other,404);
  assert.equal((await owner.request(deletion.path,'DELETE',{...deletion.fixed,confirm:false})).status,400);
  await save(deletion);
  assert.equal((await owner.request('/companies/current/operations/record/contacts/'+unused.id)).status,404);
  assert.deepEqual(external,[]);
});
