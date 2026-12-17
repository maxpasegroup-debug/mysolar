import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockSignupMail} from './helpers/identity.mjs';

test('verified accounts can preview roles with isolated sample data', {skip:!process.env.TEST_DATABASE_URL},async t=>{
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
    assert.equal((await other.request(url)).data.error.code,'VERIFY_EMAIL');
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
    assert.equal((await env.db.query('SELECT * FROM private_demo_sections')).rowCount,0);
  });
  await t.test('ordinary verified customer and business accounts preview roles without changing live access',async()=>{
    const customer=env.client();
    await customer.register('customer','customer');
    for (const client of [customer,other]) {
      await env.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[client.user.id]);
      const before=(await client.session()).data;
      const path='/auth/private-demo?view=admin&section=activity';
      const responses=await Promise.all([client.request(path),client.request(path)]);
      assert.equal(responses[0].status,200);
      assert.deepEqual(responses[0].data,responses[1].data);
      assert.equal(responses[0].data.items.length,108);
      assert.equal((await env.db.query('SELECT count(*)::int AS n FROM private_demo_sections WHERE user_id=$1',[client.user.id])).rows[0].n,6);
      assert.equal((await client.request('/platform/companies')).status,403);
      const after=(await client.session()).data;
      for (const key of ['user','permissions','customerPermissions','platformPermissions','privateDemo']) {
        assert.deepEqual(after[key],before[key],key);
      }
      const memberships=session => session.companies.map(({id,role,employeeScope})=>({id,role,employeeScope}));
      assert.deepEqual(memberships(after),memberships(before));
      assert.equal(after.activeCompany?.id,before.activeCompany?.id);
    }
    await env.db.query(`UPDATE private_demo_sections SET records=jsonb_set(records,'{0,title}','"Customer sample"')
      WHERE user_id=$1 AND view_name='admin' AND section='activity'`,[customer.user.id]);
    const foreignUser='/auth/private-demo?view=admin&section=activity&user_id='+customer.user.id;
    const result=await other.request('/graphql','POST',{query:'query Read($path:String!){read(path:$path)}',variables:{path:foreignUser}});
    assert.equal(result.status,200);
    assert.notEqual(result.data.data.read.items[0].title,'Customer sample');
    assert.equal((await customer.request('/auth/private-demo?view=admin&section=activity')).data.items[0].title,'Customer sample');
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
    const {rowCount}=await env.db.query('SELECT 1 FROM private_demo_sections WHERE user_id=$1',[demo.user.id]);
    assert.equal(rowCount,21);
  });
  await t.test('live workflows are unavailable and logout still works',async()=>{
    for(const path of ['/platform/companies','/companies/current','/customer/profile']){
      assert.equal((await demo.request(path)).status,403);
      assert.equal((await read(path)).status,403);
    }
    assert.equal((await demo.request('/graphql','POST',{query:'{companies{total}}'})).status,403);
    assert.equal((await demo.request('/companies','POST',{})).status,403);
    assert.equal((await demo.request('/auth/logout','POST',{})).status,200);
    assert.equal((await demo.session()).data.user,null);
    assert.equal((await demo.request(url)).status,401);
  });
});
