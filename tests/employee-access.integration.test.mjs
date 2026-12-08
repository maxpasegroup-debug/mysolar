import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connectedFixture } from './helpers/connected-fixture.mjs';
import { accessOptions, validateAccess } from '../server/team/access.js';

test('employee authorization through workspace APIs', {skip:!process.env.TEST_DATABASE_URL, timeout:120000}, async t => {
  const fixture = await connectedFixture(t);
  const {db,a:owner,b:outsider,stranger:worker,companyA:company,companyB:otherCompany,enquiryId} = fixture;
  const coworker=fixture.client();
  await coworker.register('team-coworker');
  const branch = randomUUID(), department = randomUUID(), team = randomUUID(), membership = randomUUID();
  await db.query('INSERT INTO company_branches(id,company_id,name) VALUES($1,$2,$3)', [branch,company,'North']);
  await db.query('INSERT INTO company_departments(id,company_id,code,name) VALUES($1,$2,$3,$4)',[department,company,'sales','Sales']);
  await db.query('INSERT INTO company_teams(id,company_id,name) VALUES($1,$2,$3)',[team,company,'Team 1']);
  const grants = ['crm.read','tasks.own','funding.assigned.create','funding.assigned.read','funding.assigned.update'];
  for (const [id, person] of [[membership,worker],[randomUUID(),coworker]]) {
    await db.query(`INSERT INTO company_memberships(id,user_id,company_id,role_id,employee_scope,employee_permissions,branch_id,department_id,team_id)
      VALUES($1,$2,$3,'sales','records',$4,$5,$6,$7)`,[id,person.user.id,company,grants,branch,department,team]);
  }
  await worker.request('/companies/select','POST',{companyId:company});
  await worker.session();
  const root='/companies/current/operations';
  const contact = async (id,name) => (await db.query("INSERT INTO company_contacts(id,company_id,kind,name) VALUES($1,$2,'individual',$3) RETURNING id",[randomUUID(),id,name])).rows[0].id;
  async function lead(c,contactId,user,title) {
    return (await db.query("INSERT INTO crm_leads(id,company_id,contact_id,assignee_id,title,source,interest,location,priority) VALUES($1,$2,$3,$4,$5,'Fixture','Solar','Site','normal') RETURNING id",[randomUUID(),c,contactId,user,title])).rows[0].id;
  }
  const mine = await contact(company,'Assigned contact'), theirs = await contact(company,'Colleague contact'), other = await contact(otherCompany,'Other business');
  const mineLead = await lead(company,mine,worker.user.id,'Mine'), groupLead = await lead(company,theirs,coworker.user.id,'Same group');
  await lead(company,theirs,owner.user.id,'Outside group');
  const otherLead = await lead(otherCompany,other,outsider.user.id,'Other company');
  const list = async () => {
    const r=await worker.request(root+'/list/leads');
    assert.equal(r.status,200,JSON.stringify(r.data));
    return r.data.items.map(x=>x.id).sort();
  };

  await t.test('templates and multiple roles are bounded by operational staff grants',async()=>{
    const catalogue = await accessOptions(db);
    assert.equal(catalogue.roles.some(r=>r.id==='owner'),false);
    assert.equal(catalogue.permissions.includes('members.manage'),false);
    assert.equal(catalogue.templates.find(x=>x.code==='loan_coordination_officer').scope,'records');
    for(const role of ['platform_admin','owner','customer']) await assert.rejects(validateAccess(db,{role:'sales',roles:[role],permissions:[],scope:'company'}),{code:'VALIDATION_ERROR'});
    await assert.rejects(validateAccess(db,{role:'sales',permissions:['finance.read'],scope:'records'}),{code:'VALIDATION_ERROR'});
    await assert.rejects(validateAccess(db,{role:'accounts',permissions:['finance.read'],scope:'department'}),{code:'VALIDATION_ERROR'});
    assert.ok((await validateAccess(db,{role:'sales',roles:['accounts'],permissions:['finance.read'],scope:'company'})).includes('finance.read'));
  });
  await t.test('record/dashboard/GraphQL/direct URLs all apply tenant, employee and permission boundaries',async()=>{
    assert.deepEqual(await list(),[mineLead]);
    assert.equal((await worker.request(root+'/record/leads/'+groupLead)).status,404);
    assert.equal((await worker.request(root+'/record/leads/'+otherLead)).status,404);
    assert.equal((await worker.request(root+'/list/leads','GET',undefined,{'X-Company-ID':otherCompany})).status,409);
    const gql=await worker.request('/graphql','POST',{query:'query($path:String!){read(path:$path)}',variables:{path:root+'/list/leads'}},{'X-Company-ID':company});
    assert.deepEqual(gql.data.data.read.items.map(x=>x.id),[mineLead]);
    assert.equal((await worker.request(root+'/dashboard')).data.cards.find(x=>x.kind==='leads').value,1);
    const report=await worker.request(root+'/reports?report=sales');
    assert.equal(report.status,200,JSON.stringify(report.data));
    assert.equal(report.data.summary.find(m=>m.label==='Leads created in period').value,'1');
    assert.equal((await worker.request(root+'/reports?report=expenses')).status,403);
    assert.equal((await worker.request('/companies/current/members')).status,403);
    assert.equal((await worker.request(root+'/list/invoices')).status,403);
  });
  await t.test('enquiries and quotations follow the linked lead on lists, dashboard and detail reads',async()=>{
    const quoteId=(await db.query('SELECT id FROM quotation_versions WHERE enquiry_id=$1 AND company_id=$2',[enquiryId,company])).rows[0].id;
    await db.query("UPDATE company_memberships SET employee_permissions=employee_permissions||ARRAY['leads.read','quotations.read'] WHERE id=$1",[membership]);
    await db.query('UPDATE crm_leads SET enquiry_id=$1 WHERE id=$2',[enquiryId,groupLead]);
    const enquiries='/companies/current/enquiries', quotes='/companies/current/quotations';
    assert.equal((await worker.request(enquiries)).data.total,0);
    assert.equal((await worker.request(enquiries+'/'+enquiryId)).status,404);
    assert.equal((await worker.request(quotes)).data.total,0);
    assert.equal((await worker.request(quotes+'/'+quoteId)).status,404);
    await db.query('UPDATE crm_leads SET enquiry_id=NULL WHERE id=$1',[groupLead]);
    await db.query('UPDATE crm_leads SET enquiry_id=$1 WHERE id=$2',[enquiryId,mineLead]);
    assert.equal((await worker.request(enquiries)).data.total,1);
    assert.equal((await worker.request(enquiries+'/'+enquiryId)).status,200);
    assert.equal((await worker.request(quotes)).data.total,1);
    assert.equal((await worker.request(quotes+'/'+quoteId)).status,200);
    assert.equal((await worker.request(root+'/dashboard')).data.gettingStarted.quotations,1);
    await db.query('UPDATE company_memberships SET employee_permissions=$2 WHERE id=$1',[membership,grants]);
  });
  await t.test('branch, department, team and tasks-only scopes update in the current session',async()=>{
    for(const scope of ['branch','department','team']) {
      await db.query('UPDATE company_memberships SET employee_scope=$1 WHERE id=$2',[scope,membership]);
      assert.deepEqual(await list(),[mineLead,groupLead].sort());
    }
    await db.query("UPDATE company_memberships SET employee_scope='tasks' WHERE id=$1",[membership]);
    assert.equal((await worker.request(root+'/list/leads')).status,403);
    await db.query("UPDATE company_memberships SET employee_scope='custom' WHERE id=$1",[membership]);
    assert.deepEqual(await list(),[mineLead]);
  });
  await t.test('field work, project surveys and service records enforce individual assignments',async()=>{
    await db.query("UPDATE company_memberships SET employee_roles=ARRAY['field_engineer'],employee_permissions=$2::text[]||ARRAY['projects.assigned.read','projects.progress','service.assigned'] WHERE id=$1",[membership,grants]);
    const install=[], tickets=[], tasks=[];
    for(const person of [worker,coworker]) {
      const project=randomUUID(), ticket=randomUUID(), task=randomUUID();
      install.push(project); tickets.push(ticket); tasks.push(task);
      await db.query("INSERT INTO installation_projects(id,company_id,contact_id,reference,name,location,scope,manager_id) VALUES($1,$2,$3,$4,'Installation','Kochi','Panel array',$5)",[project,company,mine,project,owner.user.id]);
      await db.query('INSERT INTO project_assignments(project_id,company_id,user_id) VALUES($1,$2,$3)',[project,company,person.user.id]);
      await db.query("INSERT INTO service_requests(id,company_id,contact_id,reference,issue,priority,assignee_id) VALUES($1,$2,$3,$4,'Service visit','normal',$5)",[ticket,company,mine,ticket,person.user.id]);
      await db.query("INSERT INTO business_tasks(id,company_id,title,contact_id,assignee_id,priority) VALUES($1,$2,'Site task',$3,$4,'normal')",[task,company,mine,person.user.id]);
    }
    const field=await worker.request(root+'/field');
    assert.equal(field.status,200);
    assert.deepEqual(field.data.items.map(x=>x.id),[tasks[0]]);
    for(const [kind,ids] of [['projects',install],['tasks',tasks],['service',tickets]]) {
      assert.deepEqual((await worker.request(root+'/list/'+kind)).data.items.map(x=>x.id),[ids[0]]);
      assert.equal((await worker.request(root+'/record/'+kind+'/'+ids[1])).status,404);
    }
    assert.equal((await worker.request('/companies/current/projects/'+install[0]+'/surveys')).status,200);
    assert.equal((await worker.request('/companies/current/projects/'+install[1]+'/surveys')).status,404);
    await db.query("UPDATE company_memberships SET employee_roles='{}', employee_permissions=$2 WHERE id=$1",[membership,grants]);
  });
  await t.test('LCO sees assigned customer options and can create private tracker only on their own portfolio',async()=>{
    const options = await worker.request(root+'/options?type=contacts');
    assert.equal(options.status,200,JSON.stringify(options.data));
    assert.deepEqual(options.data.items.map(x=>x.id),[mine]);
    const application={kind:'loan',contactId:mine,projectId:'',reference:'LN-001',institution:'Fixture Lender',programme:'',requestedAmount:'1000',assigneeId:worker.user.id,followUp:'',nextAction:'Call lender',notes:'',customerVisible:false};
    const create = overrides=>worker.request(root+'/funding','POST',{...application,...overrides,operationKey:randomUUID()});
    assert.equal((await create({contactId:theirs})).status,404);
    assert.equal((await create({contactId:other})).status,404);
    assert.equal((await create({assigneeId:coworker.user.id})).status,400);
    const saved=await create({});
    assert.equal(saved.status,201,JSON.stringify(saved.data));
    const id=saved.data.id;
    const decision={operationKey:randomUUID(),revision:1,outcome:'approved',approvedAmount:'500',recordedOn:'2025-01-01',reference:'',reason:'No signed decision',confirmRecord:true};
    assert.equal((await worker.request(root+'/funding/'+id+'/decision','POST',decision)).status,403);
    assert.equal((await worker.request('/companies/current/files?kind=funding&recordId='+id)).status,403);
    assert.equal((await worker.request(root+'/record/funding/'+id+'/documents','POST',{operationKey:randomUUID(),title:'file',reference:'ref',documentDate:'',notes:''})).status,403);
    await db.query("UPDATE company_memberships SET employee_permissions=employee_permissions||ARRAY['funding.assigned.decision','employee.files.read'] WHERE id=$1",[membership]);
    assert.equal((await worker.request('/companies/current/files?kind=funding&recordId='+id)).status,200);
    assert.equal((await worker.request(root+'/funding/'+id+'/decision','POST',decision)).status,409);
    assert.equal((await db.query('SELECT decision FROM funding_applications WHERE id=$1',[id])).rows[0].decision,'pending');
    await worker.request(root+'/funding/'+id+'/progress','POST',{operationKey:randomUUID(),revision:1,status:'submitted',applicationReference:'ACTUAL-TEST-REFERENCE',submittedOn:'2025-01-01',followUp:'',nextAction:'Call lender',notes:'',reason:'Fixture evidence submitted.'});
    const supported=await worker.request(root+'/funding/'+id+'/decision','POST',{...decision,revision:2,operationKey:randomUUID(),reference:'LENDER-SIGNED-TEST-2',reason:'Record the supplied lender decision.'});
    assert.equal(supported.status,200,JSON.stringify(supported.data));
    assert.equal((await db.query('SELECT decision FROM funding_applications WHERE id=$1',[id])).rows[0].decision,'approved');

  });
  await t.test('assigned customer profiles and lead creation reuse the visible portfolio',async()=>{
    await db.query("UPDATE company_memberships SET employee_permissions=employee_permissions||ARRAY['customers.read','crm.manage'] WHERE id=$1",[membership]);
    assert.equal((await worker.request(root+'/record/contacts/'+theirs)).status,404);
    const visible=await worker.request(root+'/record/contacts/'+mine);
    assert.equal(visible.status,200,JSON.stringify(visible.data));
    assert.deepEqual((await worker.request(root+'/list/contacts')).data.items.map(x=>x.id),[mine]);
    const form={contactId:mine,enquiryId:'',title:'Second system',source:'Referral',interest:'Battery',location:'Site',assigneeId:'',priority:'normal',nextAction:'Visit site',followUp:''};
    const create=overrides=>worker.request(root+'/leads','POST',{operationKey:randomUUID(),...form,...overrides});
    assert.equal((await create({contactId:theirs})).status,404);
    assert.equal((await create({assigneeId:coworker.user.id})).status,400);
    const saved=await create({});
    assert.equal(saved.status,201,JSON.stringify(saved.data));
    assert.equal((await worker.request(root+'/record/leads/'+saved.data.id)).data.record.assignee_id,worker.user.id);
  });
  await t.test('existing company role profiles restrict explicit and additional-role grants immediately',async()=>{
    const profile=randomUUID();
    await db.query("INSERT INTO company_role_profiles(id,company_id,name,base_role,permissions) VALUES($1,$2,'Service desk','sales',ARRAY['crm.read','quotations.read'])",[profile,company]);
    await db.query("UPDATE company_memberships SET employee_scope='company',role_profile_id=$2,employee_roles=ARRAY['accounts'],employee_permissions=ARRAY['crm.read','finance.read'] WHERE id=$1",[membership,profile]);
    assert.equal((await worker.request(root+'/list/leads')).status,200);
    assert.equal((await worker.request(root+'/list/invoices')).status,403);
    assert.equal((await worker.request('/companies/current/quotations')).status,403);
    await db.query("UPDATE company_role_profiles SET active=false WHERE id=$1",[profile]);
    assert.equal((await worker.request(root+'/list/leads')).status,403);
    assert.equal((await worker.request('/companies/current')).status,200);
    await db.query("UPDATE company_memberships SET role_profile_id=NULL WHERE id=$1",[membership]);
  });
  await t.test('extra-role removal and explicit monetary posting permission are enforced without re-login',async()=>{
    await db.query("UPDATE company_memberships SET employee_scope='company',employee_roles=ARRAY['accounts'],employee_permissions=ARRAY['finance.read','finance.manage'] WHERE id=$1",[membership]);
    assert.equal((await worker.request(root+'/list/invoices')).status,200);
    assert.equal((await worker.request(root+'/finance/bills/'+randomUUID()+'/payments','POST',{operationKey:randomUUID(),amount:'10',postedOn:'2025-01-01',externalReference:'ref',method:'cash',reason:'Fixture payment',confirmRecord:true})).status,403);
    await db.query("UPDATE company_memberships SET employee_roles='{}' WHERE id=$1",[membership]);
    assert.equal((await worker.request(root+'/list/invoices')).status,403);
  });
});
