import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {seedIdentity} from './helpers/identity.mjs';
import {migrationManifest} from '../server/db/migrations.js';

test('employee workspace upgrades a populated 057 tenant and preserves its people, access and business records',{
  skip:!process.env.TEST_DATABASE_URL,timeout:90000
},async t=>{
  const {db,applyMigrations,client,start}=await isolatedApp(t);
  await applyMigrations(db,{through:'057_sales_booster_request_history.sql'});
  const password=randomBytes(28).toString('base64url');
  const owner=await seedIdentity(db,{email:'upgrade-owner@example.invalid',name:'[TEST] Owner',password});
  const employee=await seedIdentity(db,{email:'upgrade-staff@example.invalid',name:'[TEST] Sales',password});
  await seedIdentity(db,{email:'upgrade-customer@example.invalid',name:'[TEST] Customer',password,accountType:'customer'});
  const company=randomUUID(),ownerMember=randomUUID(),employeeMember=randomUUID(),profile=randomUUID(),contact=randomUUID();
  await db.query("INSERT INTO companies(id,name,city,business_email,created_by) VALUES($1,'[TEST] Company','Kochi','upgrade-owner@example.invalid',$2)",[company,owner]);
  await db.query("INSERT INTO company_memberships(id,company_id,user_id,role_id) VALUES($1,$2,$3,'owner')",[ownerMember,company,owner]);
  await db.query("INSERT INTO company_role_profiles(id,company_id,name,base_role,permissions) VALUES($1,$2,'Restricted sales','sales',ARRAY['crm.read'])",[profile,company]);
  await db.query("INSERT INTO company_memberships(id,company_id,user_id,role_id,role_profile_id,reporting_manager_id) VALUES($1,$2,$3,'sales',$4,$5)",[employeeMember,company,employee,profile,ownerMember]);
  await db.query("INSERT INTO company_service_areas(id,company_id,scope,label,state,state_key,district,district_key) VALUES($1,$2,'district','[TEST] Ernakulam','Kerala','kerala','Ernakulam','ernakulam')",[randomUUID(),company]);
  await db.query("INSERT INTO company_contacts(id,company_id,name,kind) VALUES($1,$2,'[TEST] Contact','individual')",[contact,company]);
  await db.query("INSERT INTO business_orders(id,company_id,contact_id,reference,terms,total_paise,billing_address,service_address,owner_id,acceptance_mode) VALUES($1,$2,$3,'HIST-057','{}',41600,'[TEST]','[TEST]',$4,'external')",[randomUUID(),company,contact,owner]);
  const snapshot=async()=>{
    const records={};
    const queries={
    people:'SELECT id,company_id,user_id,role_id,role_profile_id,reporting_manager_id,status,people_revision FROM company_memberships ORDER BY id',
    profiles:'SELECT * FROM company_role_profiles ORDER BY id', coverage:'SELECT * FROM company_service_areas ORDER BY id',
    companies:'SELECT id,created_by,status,lifecycle,storefront_published,marketplace_status FROM companies ORDER BY id',
    orders:'SELECT * FROM business_orders ORDER BY id',customers:'SELECT * FROM company_contacts ORDER BY id',
    identities:'SELECT id,email,account_type,password_hash FROM users ORDER BY id',
    grants:'SELECT * FROM platform_admin_grants ORDER BY user_id'
    };
    for(const [name,sql] of Object.entries(queries))records[name]=(await db.query(sql)).rows;
    return records;
  };
  const before=await snapshot(), applied=[];
  await applyMigrations(db,{onApplied:name=>applied.push(name)});
  const manifest=await migrationManifest();
  assert.deepEqual(applied,manifest.slice(manifest.findIndex(m=>m.name==='057_sales_booster_request_history.sql')+1).map(m=>m.name));
  assert.deepEqual(await snapshot(),before);
  const upgraded=(await db.query("SELECT employee_number,employee_scope,employee_permissions,employee_roles,department_id,designation_id FROM company_memberships WHERE id=$1",[employeeMember])).rows[0];
  assert.ok(Number(upgraded.employee_number)>0);
  assert.deepEqual({...upgraded,employee_number:null},{employee_number:null,employee_scope:null,employee_permissions:null,employee_roles:[],department_id:null,designation_id:null});
  assert.equal((await db.query('SELECT count(*)::int count FROM department_templates')).rows[0].count,12);
  assert.equal((await db.query('SELECT count(*)::int count FROM designation_templates')).rows[0].count,76);
  assert.equal((await db.query('SELECT count(*)::int count FROM company_departments')).rows[0].count,0);
  for(const table of ['employee_attendance_revisions','employee_payroll_revisions']){
    assert.equal((await db.query('SELECT count(*)::int count FROM '+table)).rows[0].count,0);
  }
  assert.equal((await db.query("SELECT count(*)::int count FROM managed_files WHERE record_kind='personnel'")).rows[0].count,0);
  const rerun=[];await applyMigrations(db,{onApplied:name=>rerun.push(name)});assert.deepEqual(rerun,[]);
  assert.deepEqual((await db.query('SELECT name,checksum FROM schema_migrations ORDER BY name')).rows,manifest);
  await start();
  for(const [identity,accountType] of [['owner','business'],['staff','business'],['customer','customer']]){
    const actor=client();
    const login=await actor.request('/auth/login','POST',{email:'upgrade-'+identity+'@example.invalid',password,accountType});
    assert.equal(login.status,200,JSON.stringify(login.data));const {data:session}=await actor.session();
    assert.ok(session.user.id);
    if(identity==='staff'){
      assert.deepEqual(session.permissions,['company.read','crm.read','workspace.read']);
      assert.equal((await actor.request('/companies/current/team/directory')).status,403);
    }
  }
});
