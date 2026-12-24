import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {connectedFixture} from './helpers/connected-fixture.mjs';

test('owner marketplace filters respect company boundaries, current visibility and dates',{
  skip:!process.env.TEST_DATABASE_URL,timeout:60000
},async t=>{
  const {a,b,db,product,companyA,companyB,enquiryId,customer}=await connectedFixture(t);
  const offers='/companies/current/offers';
  const metrics='/companies/current/os/listing-performance';
  const get=async(client,path)=>{
    const result=await client.request(path);
    assert.equal(result.status,200,JSON.stringify(result.data).slice(0,280));
    return result.data;
  };
  await t.test('catalogue lookup returns only this company’s matching offers',async()=>{
    const path=offers+'?productIds='+[product,randomUUID()].join(',');
    const first=(await get(a,path)).items;
    const other=(await get(b,path)).items;
    assert.equal(first.length,1);
    assert.equal(first[0].product_id,product);
    assert.notEqual(first[0].id,other[0].id);
    assert.equal(first[0].live,true);
    assert.equal('private_notes' in first[0],false);
    assert.equal((await get(a,offers+'?productIds='+randomUUID())).total,0);
    assert.equal((await b.request(offers+'/'+first[0].id)).status,404);
    assert.notEqual((await customer.request(path)).status,200);
  });
  await t.test('only visible offers count as live, while drafts and reviews stay separate',async()=>{
    assert.equal((await get(a,offers+'?status=live')).total,1);
    assert.equal((await get(a,offers+'?status=draft')).total,0);
    await db.query("UPDATE companies SET storefront_published=false WHERE id=$1",[companyA]);
    assert.equal((await get(a,offers+'?status=live')).total,0);
    assert.equal((await get(a,offers+'?status=approved')).items[0].live,false);
    assert.equal((await get(a,metrics)).offers,0);
    assert.equal((await get(b,offers+'?status=live')).total,1);
  });
  await t.test('reporting periods use recipient dates and preserve all-time metrics',async()=>{
    await db.query("UPDATE enquiry_recipients SET created_at=now()-interval '15 days' WHERE company_id=$1 AND enquiry_id=$2",[companyB,enquiryId]);
    assert.equal((await get(a,metrics+'?days=7')).enquiries,1);
    assert.equal((await get(b,metrics+'?days=7')).enquiries,0);
    for(const period of ['','?days=30','?days=90'])assert.equal((await get(b,metrics+period)).enquiries,1);
    assert.equal((await get(b,metrics+'?days=7')).offers,1);
  });
  await t.test('unsupported filters and oversized ID lists fail validation',async()=>{
    for(const path of [offers+'?status=any',offers+'?productIds=unrecognized',
      offers+'?productIds='+Array(21).fill(product).join(','),metrics+'?days=200',metrics+'?days=0'])
      assert.equal((await a.request(path)).status,400);
  });
});
