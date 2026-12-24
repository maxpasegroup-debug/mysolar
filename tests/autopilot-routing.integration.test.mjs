import {sharedBrain} from '../server/sia/brain.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('two territories, a duplicate contact and a corrected allocation under a daily cap',{
  skip:!process.env.TEST_DATABASE_URL, timeout:90000
},async t=>{
  const app=await isolatedApp(t,{existingCompanyPolicy:true});
  const {db}=app;
  await app.applyMigrations(db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',UMMUKULSU_LOCAL_LLM:'true',SIA_TIMEOUT_MS:'15000'});
  await app.start();
  if(process.env.UMMUKULSU_WRITER_TEST==='1'){
    sharedBrain.start();
    for(let i=0;i<500&&!sharedBrain.writerReady;i++)await wait(100);
    assert.equal(sharedBrain.writerReady,true);
  }else{
    t.mock.getter(sharedBrain,'writerReady',()=>true);
    t.mock.method(sharedBrain,'respond',async body=>{
      const {limit,options}=JSON.parse(body);
      return {picks:options.slice(0,limit).map((_,i)=>i)};
    });
  }
  t.after(()=>sharedBrain.close());
  const owner=app.client();await owner.register('territories');
  const company=await owner.createCompany('territories');
  const staff=[];
  for(const territory of ['North','South','West']){
    const employee=app.client();
    await employee.register('sales-'+territory.toLowerCase());
    staff.push(employee.user.id);
    await db.query("INSERT INTO company_memberships(id,user_id,company_id,role_id,staff_details) VALUES($1,$2,$3,'sales',$4)",
      [randomUUID(),employee.user.id,company,{territory}]);
  }
  // The policy narrows only the planner's roster. The owner's directory stays complete.
  const {roster}=await import('../server/automation/intelligence.js');
  const directory=await roster(db,company);
  assert.equal(directory.length,3);
  assert.deepEqual(await roster(db,company,[staff[1]]),directory.filter(row=>row.id===staff[1]));
  assert.deepEqual(await roster(db,company,[]),[]);
  for(const area of ['North','South','East']){
    const contact=randomUUID();
    await db.query("INSERT INTO company_contacts(id,company_id,kind,name) VALUES($1,$2,'individual','Private customer')",[contact,company]);
    for(let i=0;i<(area==='North'?2:1);i++){
      await db.query(`INSERT INTO crm_leads(id,company_id,contact_id,title,source,interest,location,priority)
        VALUES($1,$2,$3,'Survey','Walk-in','',$4,'urgent')`,[randomUUID(),company,contact,area]);
    }
  }
  const base='/companies/current/automation/autopilot';
  const request=async(path='',body,method=body?'POST':'GET')=>{
    const r=await owner.request(base+path,method,body);
    assert.equal(r.status,200,JSON.stringify(r.data));
    return r.data;
  };
  await request('/policy',{mode:'review',revision:0,confirm:true,staff,goal:'leads',dailyLimit:2,loadLimit:6},'PUT');
  const plan=()=>request('/runs',{requestId:randomUUID()});
  const initial=await plan();
  assert.equal(initial.state,'pending');
  const proposed=(await request()).runs[0].plan;
  assert.equal(proposed.length,2);
  assert.deepEqual(new Set(proposed.map(i=>i.assignee)),new Set(staff.slice(0,2)));
  await request('/runs/'+initial.id+'/decision',{decision:'reject'});
  const north=proposed.find(i=>i.assignee===staff[0]);
  await request('/runs/'+initial.id+'/feedback',{recordId:north.id,helpful:false});
  await db.query("UPDATE company_memberships SET staff_details=$2 WHERE user_id=$1",[staff[2],{territory:'North'}]);
  const updated=await plan();
  const improved=(await request()).runs[0].plan;
  assert.equal(improved.find(i=>i.id===north.id).assignee,staff[2]);
  await request('/runs/'+updated.id+'/decision',{decision:'approve'});
  assert.equal((await request()).metrics.used,2);
  assert.equal((await plan()).state,'idle');
  assert.equal((await request()).runs[0].error_code,'DAILY_LIMIT');
  assert.equal((await db.query('SELECT 1 FROM business_tasks WHERE company_id=$1',[company])).rowCount,2);
});
