import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes} from 'node:crypto';
import nodemailer from 'nodemailer';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockSignupMail, verifiedRegister} from './helpers/identity.mjs';

const root='/companies/current/team';
const examples = [
  ['sales','Sales Executive','sales'],['sales','Telecaller','sales'],
  ['installation','Site Engineer','field_engineer'],['installation','Site Supervisor','supervisor'],
  ['service','Service Technician','field_engineer'],['financing','Loan Coordination Officer (LCO)','sales'],
  ['finance','Accountant','accounts']
];
const expectedCounts = {management:4,sales:9,engineering:6,installation:12,service:9,inventory:7,logistics:5,finance:4,hr:5,support:4,documentation:6,financing:5};
const accept = (result, ...codes) => {
  assert.ok((codes.length?codes:[200]).includes(result.status),JSON.stringify({status:result.status,error:result.data?.error||result.data?.errors}));
  return result.data;
};
const tokenFrom=url=>new URLSearchParams(new URL(url).hash.split('?')[1]).get('token');

test('employee directory and authentication lifecycle in two isolated companies', {skip:!process.env.TEST_DATABASE_URL,timeout:120000},async t=>{
  const env=await isolatedApp(t,{existingCompanyPolicy:true});
  const {db}=env;
  await env.applyMigrations(db);
  const mail=mockSignupMail(t,nodemailer);
  await env.start();
  const owner=env.client(), other=env.client(), staff=env.client(), outsider=env.client();
  await owner.register('employee-test-owner');
  await other.register('employee-test-other');
  const company=await owner.createCompany('employee-test-solar'),companyB=await other.createCompany('employee-test-other-solar');
  const graph=async(client,path)=>client.request('/graphql','POST',{query:'query Team($path:String!){read(path:$path)}',variables:{path}},{'X-Company-ID':client.company?.id||''});
  const directory=async(client=owner)=>accept(await graph(client,root+'/directory')).data.read;
  const snapshot=async()=> (await db.query('SELECT id,name,created_by,marketplace_status,storefront_published FROM companies WHERE id=ANY($1::uuid[]) ORDER BY id',[[company,companyB]])).rows;
  const initial=await snapshot();
  let employees=[],sales,telecaller,branch,otherBranch,customDepartment,customDesignation,link;
  const inputs=[];
  const post=(client,path,data)=>client.request(root+path,'POST',data);
  const patch=(client,path,data)=>client.request(root+path,'PATCH',data);
  const profile=async(id)=>(accept(await graph(owner,root+'/employees/'+id))).data.read;
  await t.test('owner reads all 12 master departments and 76 unique titles without creating any employees or company departments',async()=>{
    const d=await directory();
    assert.deepEqual(Object.fromEntries(d.templates.map(row=>[row.code,row.designations.length])),expectedCounts);
    const names=d.templates.flatMap(row=>row.designations.map(r=>r.name));
    assert.equal(new Set(names).size,76);
    for(const title of ['Operations Analyst','Marketing Manager','Loan Follow-up Executive',...examples.map(r=>r[1])])assert.ok(names.includes(title),title);
    assert.equal(d.employees.length,0);assert.equal(d.departments.length,0);
    await env.applyMigrations(db);
    assert.equal((await directory()).templates.length,12);
  });
  await t.test('activation, customized departments, branches and a custom designation stay in their company',async()=>{
    for(const code of new Set(examples.map(r=>r[0])))accept(await post(owner,'/departments',{templateCode:code}),200,201);
    customDepartment=accept(await post(owner,'/departments',{code:'local_training',name:'Local training'}),200,201).id;
    customDesignation=accept(await post(owner,'/designations',{departmentId:customDepartment,name:'Trainer',level:4}),200,201).id;
    branch=accept(await post(owner,'/branches',{name:'Harbour'}),200,201).id;
    otherBranch=accept(await post(owner,'/branches',{name:'Hill'}),200,201).id;
    assert.equal((await directory(other)).departments.length,0);
    const d=await directory(); const salesDept=d.departments.find(x=>x.templateCode==='sales');
    assert.ok(salesDept);assert.equal(d.designations.filter(x=>x.departmentId===salesDept.id).length,9);
  });
  const d=await directory();
  for(const [index,[code,title,role]] of examples.entries()){
    await t.test('create '+title+' with a generated employee ID and durable membership',async()=>{
      const designation=d.designations.find(x=>x.name===title),department=d.departments.find(x=>x.templateCode===code);
      assert.ok(designation && department,title);
      const body={name:'Test '+title,email:'employee-directory-'+index+'@example.invalid',phone:'+120255501'+String(index).padStart(2,'0'),employmentType:'full_time',role,roles:index===0?['supervisor']:[],permissions:index===0?['crm.read','tasks.own']:['tasks.own'],scope:'records',departmentId:department.id,designationId:designation.id,branchId:branch};
      if(index===0)body.delivery='share';
      inputs.push(body);
      const result=accept(await post(owner,'/employees',body),201);
      const employee=result.employee;
      assert.match(employee.employeeId,/^EMP-\d+$/);assert.equal(employee.name,body.name);
      assert.equal(employee.departmentId,department.id);assert.equal(employee.designationId,designation.id);assert.equal(employee.status,'pending');
      employees.push(employee);if(index===0){sales=employee;link=result.shareUrl;}if(index===1)telecaller=employee;
    });
  }
  await t.test('multi-role employee has one reservation, one valid invitation and no fabricated login identity',async()=>{
    assert.equal(new Set(employees.map(e=>e.employeeId)).size,7);assert.deepEqual(sales.roles,['supervisor']);
    assert.ok(tokenFrom(link));assert.equal(sales.userId,null);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM users WHERE email=$1',[sales.email])).rows[0].n,0);
    assert.equal((await profile(sales.id)).employee.email,sales.email);
  });
  await t.test('duplicate, mismatched designation, foreign branch and protected owner permission all roll back',async()=>{
    const total=(await directory()).employees.length;
    accept(await post(owner,'/employees',inputs[0]),409);
    const foreign=accept(await post(other,'/branches',{name:'Other tenant branch'}),200,201).id;
    const base={...inputs[0],email:'rollback@example.invalid',phone:'+12025550239'};
    for(const extra of [{designationId:customDesignation},{branchId:foreign},{role:'owner'},{permissions:['members.manage']},{permissions:['platform.audit.read']}]){
      accept(await post(owner,'/employees',{...base,...extra}),400,403,404,409,422);
    }
    assert.equal((await directory()).employees.length,total);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM company_invitations WHERE email=$1',[base.email])).rows[0].n,0);
  });
  await t.test('parallel create requests reserve exactly one employee and the failed command leaves no invitation',async()=>{
    const input={...inputs[0],email:'race@example.invalid',phone:'+12025550240'};
    const results=await Promise.all([post(owner,'/employees',input),post(owner,'/employees',input)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM company_invitations WHERE email=$1',[input.email])).rows[0].n,1);
  });
  const password=randomBytes(24).toString('hex')+'A1!';
  await t.test('only the invited and verified business identity can activate; consumed links cannot be replayed',async()=>{
    const token=tokenFrom(link);
    await outsider.register('employee-uninvited');
    accept(await outsider.request('/invitations/accept','POST',{token}),400,403);
    await staff.session();
    accept(await verifiedRegister(staff,{name:sales.name,email:sales.email,password,accountType:'business',invitationToken:token},db,mail),201);
    await staff.session();
    if(!staff.user){accept(await staff.request('/auth/login','POST',{email:sales.email,password,accountType:'business'}));await staff.session();}
    accept(await staff.request('/invitations/accept','POST',{token}));
    const session=accept(await staff.session());assert.equal(session.activeCompany.id,company);
    assert.ok(session.permissions.includes('crm.read'));assert.ok(!session.permissions.includes('finance.read'));
    assert.deepEqual(session.platformPermissions,[]);
    accept(await staff.request('/invitations/accept','POST',{token}),400,409);
  });
  await t.test('authorization holds for direct APIs, GraphQL, stale tenant contexts and attempts to assign own permissions',async()=>{
    accept(await staff.request(root+'/directory'),403);
    accept(await graph(staff,root+'/directory'),403);
    accept(await staff.request('/companies/current/operations/list/leads'));
    accept(await staff.request('/companies/current/operations/list/invoices'),403);
    accept(await patch(staff,'/employees/'+sales.id,{revision:1,permissions:['members.manage']}),403);
    accept(await other.request(root+'/employees/'+sales.id),404);
    accept(await staff.request('/companies/current/operations/list/leads','GET',undefined,{'X-Company-ID':companyB}),403,409);
    accept(await owner.request(root+'/branches','POST',{name:'Missing CSRF'},{'X-CSRF-Token':''}),403);
  });
  await t.test('reporting manager, transfers, branch restrictions, cycles and stale revisions are enforced',async()=>{
    let person=(await profile(telecaller.id)).employee;
    accept(await patch(owner,'/employees/'+person.id,{revision:person.revision,managerId:sales.id}));
    person=(await profile(person.id)).employee;assert.equal(person.managerId,sales.id);
    accept(await patch(owner,'/employees/'+person.id,{revision:person.revision,managerId:person.id}),400,409,422);
    const manager=(await profile(sales.id)).employee;
    accept(await patch(owner,'/employees/'+sales.id,{revision:manager.revision,managerId:person.id}),400,409,422);
    accept(await patch(owner,'/employees/'+sales.id,{revision:manager.revision,scope:'branch',branchId:branch}));
    accept(await patch(owner,'/employees/'+person.id,{revision:person.revision,scope:'branch',branchId:otherBranch,managerId:sales.id}),400,409,422);
    accept(await patch(owner,'/employees/'+person.id,{revision:person.revision,departmentId:customDepartment,designationId:customDesignation}));
    accept(await patch(owner,'/employees/'+person.id,{revision:person.revision,name:'Stale write'}),409);
    const moved=(await directory()).employees.find(e=>e.id===person.id);
    assert.equal(moved.departmentId,customDepartment);assert.equal(moved.designationId,customDesignation);assert.equal(moved.managerId,sales.id);
    accept(await patch(owner,'/departments/'+customDepartment,{status:'archived'}),409);
  });
  await t.test('new login restores the same membership and permissions change in an existing employee session',async()=>{
    accept(await staff.request('/auth/logout','POST',{}));await staff.session();
    accept(await staff.request('/auth/login','POST',{email:sales.email,password,accountType:'business'}));await staff.session();
    const before=(await profile(sales.id)).employee;
    assert.equal(staff.company.id,company);assert.equal(before.employeeId,sales.employeeId);assert.equal(before.userId,staff.user.id);
    accept(await patch(owner,'/employees/'+sales.id,{revision:before.revision,permissions:['tasks.own']}));
    accept(await staff.request('/companies/current/operations/list/leads'),401,403);
  });
  await t.test('deactivation cuts off the existing employee session; activation, revocation and archive preserve history',async()=>{
    for(const status of ['inactive','active','revoked','archived']){
      const person=(await profile(sales.id)).employee;
      accept(await post(owner,'/employees/'+person.id+'/status',{revision:person.revision,status}));
      assert.equal((await profile(sales.id)).employee.status,status);
      if(status==='inactive'){
        accept(await staff.request('/companies/current/operations/list/tasks'),401,403,409);
        assert.equal((await profile(telecaller.id)).employee.managerId,null);
      }
    }
    assert.ok((await profile(sales.id)).activity.length);assert.deepEqual(await snapshot(),initial);
  });
  await t.test('resend rotates the private link, expiry and revocation prevent activation',async()=>{
    const person=employees[2];
    const first=accept(await post(owner,'/employees/'+person.id+'/invite',{delivery:'share'}),200,201);
    const second=accept(await post(owner,'/employees/'+person.id+'/invite',{delivery:'share'}),200,201);
    assert.notEqual(tokenFrom(first.shareUrl),tokenFrom(second.shareUrl));
    const who=env.client();await who.register('employee-directory-2');
    accept(await who.request('/invitations/accept','POST',{token:tokenFrom(first.shareUrl)}),400,403,409);
    await db.query("UPDATE company_invitations SET expires_at=now()-interval '1 second' WHERE membership_id=$1 AND status='pending'",[person.id]);
    accept(await who.request('/invitations/accept','POST',{token:tokenFrom(second.shareUrl)}),400,403,409);
    const latest=accept(await post(owner,'/employees/'+person.id+'/invite',{delivery:'share'}),200,201);
    const invitation=(await db.query("SELECT id FROM company_invitations WHERE membership_id=$1 AND status='pending'",[person.id])).rows[0];
    accept(await post(owner,'/invitations/'+invitation.id+'/revoke',{}));
    accept(await who.request('/invitations/accept','POST',{token:tokenFrom(latest.shareUrl)}),400,403,409);
  });
});
