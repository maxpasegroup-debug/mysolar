import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {previewMenus} from '../shared/business-preview.js';
import {businessSamples} from '../server/auth/business-preview.js';
import {menuMetrics,menuSamples} from '../server/auth/business-menu.js';

test('six sample series and menu records use the same 180 dates and consistent metrics',()=>{
  const data=businessSamples('312d2771','2026-02-01');
  assert.equal(Object.keys(data).length,6);
  const dates=data.sales.map(row=>row.date);
  assert.equal(new Set(dates).size,180);
  assert.equal(dates.at(-1),'2026-02-01');
  for(const series of Object.values(data)) assert.deepEqual(series.map(row=>row.date),dates);
  data.sales.forEach(({leads,quotations},i)=>{
    assert.ok(leads>=quotations && leads>=data.booster[i].online);
    assert.ok(data.money[i].invoices>data.money[i].bills);
    assert.ok(data.work[i].installations<=data.stock[i].inverters);
  });
  for(const [menu,[,area]] of Object.entries(previewMenus)){
    const rows=menuSamples(menu,data[area]);
    assert.equal(new Set(rows.map(r=>r.ref)).size,180);
    assert.deepEqual(rows.map(r=>r.date),dates);
    assert.ok(rows.every(row=>row.title && row.detail && row.status && row.city));
  }
});

test('business preview is authenticated, account scoped, stable and isolated from operations',{
  skip:!process.env.TEST_DATABASE_URL
},async t=>{
  const app=await isolatedApp(t);
  await app.applyMigrations(app.db);
  await app.start();
  const owner=app.client(),other=app.client(),customer=app.client();
  const path='/auth/business-preview';
  assert.equal((await owner.request(path)).status,401);
  await owner.register('chart-owner');
  await other.register('chart-other');
  await customer.register('chart-customer','customer');
  assert.equal((await owner.request(path)).status,403);
  await app.db.query('UPDATE users SET email_verified_at=now()');
  assert.equal((await customer.request(path)).status,403);
  assert.equal((await owner.request(path+'?menu=__proto__')).status,400);
  assert.equal((await app.db.query('SELECT 1 FROM private_demo_sections')).rowCount,0);
  const [first,second]=await Promise.all([owner.request(path),owner.request(path)]);
  assert.equal(first.status,200);
  assert.match(first.headers.get('cache-control'),/no-store/);
  assert.deepEqual(first.data,second.data);
  assert.equal(first.data.series.stock.length,180);
  assert.equal(Object.keys(first.data.series).length,12);
  assert.equal(first.data.records,undefined);
  for(const key of Object.keys(menuMetrics)){
    const {data}=await owner.request(path+'?menu='+key);
    const points=first.data.series[key];
    assert.deepEqual(data.series[key],points);
    assert.equal(points.length,180);
    points.forEach(({date,...metrics},i)=>{
      const record=data.records[i];
      assert.equal(record.date,date);
      assert.ok(Object.values(metrics).every(Number.isFinite));
      if(key==='quotations'){
        assert.equal(metrics.quoted,record.amount);
        assert.equal(metrics.accepted,record.status==='Accepted' ? record.amount : 0);
      }else{
        assert.equal(Object.values(metrics).reduce((sum,n)=>sum+n,0),record.amount??1);
      }
    });
  }
  const graph=await owner.request('/graphql','POST',{
    query:'query Read($path:String!){read(path:$path)}',variables:{path:path+'?menu=customers'}
  });
  assert.equal(graph.status,200);
  const detail=graph.data.data.read;
  assert.deepEqual(detail.series.sales,first.data.series.sales);
  assert.equal(detail.records.length,180);
  assert.deepEqual((await owner.request(path+'?menu=customers')).data,detail);
  assert.equal((await app.db.query('SELECT 1 FROM private_demo_sections WHERE user_id=$1',[owner.user.id])).rowCount,12);
  const otherData=await other.request(path+'?user_id='+owner.user.id);
  assert.notDeepEqual(otherData.data.series.sales,first.data.series.sales);
  assert.equal((await other.request(path,'GET',undefined,{'X-Account-ID':owner.user.id})).status,409);
  assert.equal((await app.db.query('SELECT 1 FROM companies')).rowCount,0);
  const originalDemo=await owner.request('/auth/private-demo?view=owner&section=team');
  assert.equal(originalDemo.data.sections.length,8);
  assert.equal(originalDemo.data.items.length,108);
});
