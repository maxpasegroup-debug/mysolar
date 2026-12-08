import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedApp } from './helpers/isolated-app.mjs';
import { accessOptions } from '../server/team/access.js';

test('attendance and payroll in the active company workspace', {skip:!process.env.TEST_DATABASE_URL,timeout:120000}, async t=>{
  const app=await isolatedApp(t);
  const {db}=app;
  await app.applyMigrations(db);
  await app.start();
  const [owner,outsider,employee,delegate,other]=Array.from({length:5},()=>app.client());
  for(const [i,client] of [owner,outsider,employee,delegate,other].entries())await client.register('workforce-'+i);
  const company=await owner.createCompany('workforce-company');
  await outsider.createCompany('workforce-outside');
  const branch=randomUUID(),branchB=randomUUID();
  for(const [id,name] of [[branch,'South'],[branchB,'North']])
    await db.query('INSERT INTO company_branches(id,company_id,name) VALUES($1,$2,$3)',[id,company,name]);
  const person=randomUUID(),manager=randomUUID(),otherId=randomUUID();
  for(const [id,client,unit,role,permissions] of [[person,employee,branch,'sales',[]],[manager,delegate,branch,'supervisor',['hr.attendance.manage','hr.payroll.prepare']],[otherId,other,branchB,'accounts',[]]]){
    await db.query(`INSERT INTO company_memberships(id,company_id,user_id,role_id,branch_id,employee_scope,employee_permissions)
      VALUES($1,$2,$3,$4,$5,'branch',$6)`,[id,company,client.user.id,role,unit,permissions]);
    assert.equal((await client.request('/companies/select','POST',{companyId:company})).status,200);
    await client.session();
  }
  const base='/companies/current/team',month='2026-11';
  const read=(client,kind,id=person)=>client.request(base+'/'+kind+'?month='+month+'&employeeId='+id);
  const post=(client,path,fields)=>client.request(base+'/'+path,'POST',fields);
  const mark={employeeId:person,date:month+'-12',status:'present',minutes:450,revision:0,note:'Survey visit'};
  const draft={employeeId:person,month,revision:0,items:[
    {kind:'earning',label:'Contract wages',amount:'12000.25'},
    {kind:'deduction',label:'Agreed advance',amount:'100.10'}
  ],note:'Reviewed statement'};
  let statement;

  await t.test('explicit HR permissions and scoped employee choices on a company without a subscription',async()=>{
    const options=await accessOptions(db);
    assert.ok(options.roles.find(r=>r.id==='supervisor').permissions.includes('hr.attendance.manage'));
    assert.ok(!options.roles.find(r=>r.id==='auditor').permissions.includes('hr.payroll.prepare'));
    for(const kind of ['attendance','payroll']){
      assert.deepEqual((await employee.request(base+'/'+kind+'/people')).data.people.map(p=>p.id),[person]);
      const choices=(await delegate.request(base+'/'+kind+'/people')).data.people;
      assert.deepEqual(new Set(choices.map(p=>p.id)),new Set([person,manager]));
      assert.equal(choices.find(p=>p.id===manager).canManage,false);
      assert.equal((await read(delegate,kind,otherId)).status,404);
      assert.equal((await read(outsider,kind,person)).status,404);
    }
  });

  await t.test('owner records attendance, scoped corrections retain original history and stale edits are rejected',async()=>{
    assert.equal((await post(owner,'attendance',mark)).status,200);
    assert.equal((await post(owner,'attendance',mark)).status,409);
    assert.equal((await post(delegate,'attendance',{...mark,revision:1,minutes:420})).status,200);
    const {data}=await read(employee,'attendance');
    assert.equal(data.records.length,1);
    assert.equal(data.records[0].minutes,420);
    assert.deepEqual(data.history.map(r=>r.minutes),[420,450]);
    assert.equal(data.employee.canManage,false);
    assert.equal((await post(delegate,'attendance',{...mark,employeeId:manager})).status,403);
    assert.equal((await post(delegate,'attendance',{...mark,employeeId:otherId})).status,404);
    assert.equal((await post(employee,'attendance',{...mark,revision:2})).status,403);
    assert.equal((await post(outsider,'attendance',{...mark,revision:2})).status,404);
  });

  await t.test('invalid dates, minutes and item amounts leave existing history intact',async()=>{
    for(const change of [{date:'2026-02-30'},{minutes:-1},{minutes:1441},{status:'leave',minutes:5}]){
      assert.equal((await post(owner,'attendance',{...mark,...change,revision:2})).status,400);
    }
    for(const items of [[],[{kind:'earning',label:'Invalid',amount:'0.001'}],[{kind:'deduction',label:'Invalid',amount:'300'}]]){
      assert.equal((await post(owner,'payroll',{...draft,items})).status,400);
    }
    assert.equal((await read(owner,'attendance')).data.history.length,2);
    assert.equal((await read(owner,'payroll')).data.statement,null);
  });

  await t.test('delegated payroll drafts compute explicit earnings and deductions and are private until finalization',async()=>{
    const result=await post(delegate,'payroll',draft);
    assert.equal(result.status,200,JSON.stringify(result.data));
    statement=result.data.id;
    const saved=(await read(owner,'payroll')).data.statement;
    assert.equal(saved.netPaise,'1190015');
    assert.equal(saved.earningsPaise,'1200025');
    assert.equal(saved.deductionsPaise,'10010');
    assert.equal((await read(employee,'payroll')).data.statement,null);
    assert.deepEqual((await read(employee,'payroll')).data.history,[]);
    assert.equal((await post(delegate,'payroll',{...draft,employeeId:manager})).status,403);
    assert.equal((await post(delegate,'payroll',{...draft,employeeId:otherId})).status,404);
    assert.equal((await post(employee,'payroll',draft)).status,403);
    assert.equal((await post(delegate,'payroll/'+statement+'/finalize',{revision:1})).status,403);
    assert.equal((await post(outsider,'payroll/'+statement+'/finalize',{revision:1})).status,404);
  });

  await t.test('concurrent payroll edits produce a single new revision; only the latest can be finalized',async()=>{
    const concurrent=await Promise.all([owner,delegate].map(writer=>post(writer,'payroll',{...draft,revision:1})));
    assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
    assert.equal((await post(owner,'payroll/'+statement+'/finalize',{revision:1})).status,409);
    assert.equal((await post(owner,'payroll/'+statement+'/finalize',{revision:2})).status,200);
    assert.equal((await post(owner,'payroll/'+statement+'/finalize',{revision:3})).status,409);
    assert.equal((await post(owner,'payroll',{...draft,revision:3})).status,409);
    const result=(await read(employee,'payroll')).data;
    assert.equal(result.statement.status,'final');
    assert.equal(result.statement.netPaise,'1190015');
    assert.deepEqual(result.history.map(r=>r.status),['final']);
    assert.deepEqual((await read(owner,'payroll')).data.history.map(r=>r.status),['final','draft','draft']);
    assert.equal((await read(other,'payroll')).status,404);
  });

  await t.test('records share no sensitive values in general activity logs and persist across sessions',async()=>{
    const logs=(await db.query("SELECT action,metadata FROM audit_events WHERE company_id=$1 AND (action LIKE 'team.attendance.%' OR action LIKE 'team.payroll.%')",[company])).rows;
    assert.equal(logs.length,5);
    assert.ok(!JSON.stringify(logs).includes('Reviewed statement'));
    assert.ok(!JSON.stringify(logs).includes('1190015'));
    await employee.request('/auth/logout','POST',{});
    await employee.session();
    assert.equal((await read(employee,'payroll')).status,401);
    await employee.request('/auth/login','POST',{accountType:'business',email:'workforce-2@example.invalid',password:'Integration-only password 123!'});
    await employee.session();
    assert.equal((await read(employee,'payroll')).data.statement.status,'final');
    assert.equal((await read(employee,'attendance')).data.records[0].minutes,420);
    await assert.rejects(db.query('DELETE FROM employee_payroll_revisions WHERE id=$1',[statement]),/immutable/);
  });

  await t.test('transfer, grant removal and deactivation apply to live sessions',async()=>{
    await db.query('UPDATE company_memberships SET branch_id=$1 WHERE id=$2',[branchB,person]);
    assert.equal((await read(delegate,'payroll')).status,404);
    await db.query("UPDATE company_memberships SET employee_permissions='{}' WHERE id=$1",[manager]);
    assert.equal((await post(delegate,'attendance',{...mark,employeeId:manager})).status,403);
    const profile=await owner.request(base+'/employees/'+person);
    const deactivation=await post(owner,'employees/'+person+'/status',{revision:profile.data.employee.revision,status:'inactive'});
    assert.equal(deactivation.status,200,JSON.stringify(deactivation.data));
    await employee.session();
    assert.equal(employee.user,null);
    assert.equal((await read(employee,'payroll')).status,401);
    assert.equal((await read(owner,'payroll')).data.statement.id,statement);
  });
});
