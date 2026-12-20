import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {previewMenus} from '../shared/business-preview.js';

test('owners can manage their records without affecting other accounts or the chart calendar',{
  skip:!process.env.TEST_DATABASE_URL
},async t=>{
  const app=await isolatedApp(t,{existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  await app.start();
  const owner=app.client(),other=app.client(),customer=app.client();
  await owner.register('edit-owner');
  await other.register('edit-other');
  await customer.register('edit-customer','customer');
  const base='/auth/business-preview';
  const path=base+'?menu=quotations';
  const edit={ref:'QTN-1180',revision:0,changes:{status:'Accepted',amount:95000,title:'Updated quotation'}};
  assert.equal((await owner.request(path,'PATCH',edit)).status,403);
  await app.db.query('UPDATE users SET email_verified_at=now()');
  assert.equal((await customer.request(path,'PATCH',edit)).status,403);
  assert.equal((await owner.request(path,'PATCH',edit,{'X-CSRF-Token':'wrong'})).status,403);
  assert.equal((await owner.request(base+'?menu=constructor','PATCH',edit)).status,400);
  for(const menu of Object.keys(previewMenus)){
    const url=base+'?menu='+menu;
    const {data}=await owner.request(url);
    assert.equal(data.canManage,true);
    const row=data.records[0];
    const status=data.statuses.find(value=>value!==row.status);
    const changed=await owner.request(url,'PATCH',{ref:row.ref,revision:0,changes:{status}});
    assert.equal(changed.status,200,menu);
    assert.equal(changed.data.records[0].status,status);
  }
  const before=(await other.request(path)).data;
  for(const changes of [{status:'Paid'},{amount:-1},{title:'  '},{date:'2026-01-01'},{ref:'other'},{}]){
    assert.equal((await owner.request(path,'PATCH',{...edit,changes})).status,400);
  }
  const saved=await owner.request(path,'PATCH',edit);
  assert.equal(saved.status,200);
  assert.equal(saved.data.records.at(-1).title,edit.changes.title);
  assert.equal(saved.data.series.quotations.at(-1).accepted,95000);
  assert.deepEqual((await owner.request(path)).data,saved.data);
  assert.equal((await owner.request(path,'PATCH',edit)).status,409);
  assert.equal((await owner.request(path,'DELETE',{ref:edit.ref,revision:0})).status,409);
  const removed=await owner.request(path,'DELETE',{ref:edit.ref,revision:1});
  assert.equal(removed.status,200);
  assert.equal(removed.data.records.length,179);
  const daily=(await owner.request(base)).data.series.quotations;
  assert.equal(daily.length,180);
  assert.deepEqual(daily.at(-1),{date:saved.data.records.at(-1).date,quoted:0,accepted:0});
  assert.deepEqual((await other.request(path)).data,before);
  const rolePath='/auth/private-demo?view=owner&section=quotations';
  const roleEdit={...edit,ref:'QTN-1001'};
  assert.equal((await owner.request(rolePath)).data.canManage,true);
  assert.equal((await owner.request(rolePath,'PATCH',roleEdit)).data.items[0].amount,95000);
  assert.equal((await owner.request(rolePath.replace('owner','customer'),'PATCH',roleEdit)).status,400);
  assert.equal((await customer.request(rolePath)).data.canManage,false);
  assert.equal((await customer.request(rolePath,'PATCH',roleEdit)).status,403);
  assert.equal((await app.db.query('SELECT 1 FROM companies')).rowCount,0);
  const company=await owner.createCompany('preview-permissions');
  await app.db.query(`INSERT INTO company_memberships(id,company_id,user_id,role_id,status)
    VALUES(gen_random_uuid(),$1,$2,'sales','active')`,[company,other.user.id]);
  assert.equal((await other.request(path)).data.canManage,false);
  assert.equal((await other.request(path,'PATCH',edit)).status,403);
  assert.equal((await other.request(rolePath,'DELETE',{ref:'QTN-1001',revision:0})).status,403);
});
