import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockSignupMail} from './helpers/identity.mjs';

test('one verified business login opens isolated sample dashboards', {skip:!process.env.TEST_DATABASE_URL},async t=>{
  const env=await isolatedApp(t);
  await env.applyMigrations(env.db);
  process.env.PRIVATE_DEMO_EMAIL=' Preview@Example.invalid ';
  const messages=mockSignupMail(t,nodemailer);
  await env.start();
  const demo=env.client(), other=env.client();
  const read=path=>demo.request('/graphql','POST',{query:'query Read($path:String!){read(path:$path)}',variables:{path}});
  const url='/auth/private-demo?view=customer';
  await demo.register('preview');
  await other.register('normal');
  await t.test('unverified login has no sample data and other accounts retain normal access',async()=>{
    assert.equal((await demo.session()).data.privateDemo,true);
    assert.equal((await demo.request(url)).status,403);
    assert.equal((await env.db.query('SELECT * FROM private_demo_sections')).rowCount,0);
    assert.equal((await other.request(url)).status,404);
    await other.createCompany('ordinary');
    assert.ok(other.company.id);
  });
  await t.test('existing email verification unlocks sample data without granting memberships',async()=>{
    assert.equal((await demo.request('/auth/verification/request','POST',{})).status,202);
    const {mailTick}=await import('../server/mail-queue.js');
    await mailTick();
    const token=messages.find(m=>m.text.includes('verification='))?.text.match(/verification=([\w-]+)/)?.[1];
    assert.ok(token);
    assert.equal((await demo.request('/auth/verification/confirm','POST',{token})).status,200);
    const {data}=await demo.session();
    assert.equal(data.user.emailVerified,true);
    assert.deepEqual(data.companies,[]);
    assert.deepEqual(data.platformPermissions,[]);
    assert.deepEqual(data.customerPermissions,[]);
    assert.deepEqual(data.permissions,[]);
  });
  await t.test('all 21 sections have 108 records each and persist after refreshing',async()=>{
    for(const view of ['customer','owner','admin']){
      const response=await read('/auth/private-demo?view='+view);
      assert.equal(response.status,200,JSON.stringify(response.data.errors));
      const {sections}=response.data.data.read;
      for(const {id,count} of sections){
        assert.equal(count,108);
        const {data}=await read('/auth/private-demo?view='+view+'&section='+id);
        const items=data.data.read.items;
        assert.equal(new Set(items.map(item=>item.ref)).size,108);
      }
    }
    const before=await demo.request(url);
    await demo.session();
    assert.deepEqual((await demo.request(url)).data,before.data);
    const {rows}=await env.db.query('SELECT user_id FROM private_demo_sections');
    assert.equal(rows.length,21);
    assert.ok(rows.every(r=>r.user_id===demo.user.id));
  });
  await t.test('live workflows are unavailable and logout still works',async()=>{
    for(const path of ['/platform/companies','/companies/current','/customer/profile']){
      assert.equal((await demo.request(path)).status,403);
      assert.equal((await read(path)).status,403);
    }
    assert.equal((await demo.request('/graphql','POST',{query:'{companies{total}}'})).status,403);
    assert.equal((await demo.request('/companies','POST',{})).status,403);
    assert.equal((await other.request(url)).status,404);
    assert.equal((await demo.request('/auth/logout','POST',{})).status,200);
    assert.equal((await demo.session()).data.user,null);
    assert.equal((await demo.request(url)).status,401);
  });
});
