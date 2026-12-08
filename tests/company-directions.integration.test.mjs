import test from 'node:test';
import assert from 'node:assert/strict';
import {connectedFixture} from './helpers/connected-fixture.mjs';

const kochi={latitude:9.93988,longitude:76.26022};

test('company directions use an explicitly published pin across directory, nearby and detail reads',{skip:!process.env.TEST_DATABASE_URL,timeout:120000},async t=>{
  const {db,client,a,companyA,companyB}=await connectedFixture(t);
  const visitor=client();
  const listing=async()=> (await visitor.request('/public/vendors')).data.items;
  const nearby=async()=> (await visitor.request('/public/vendors/nearby','POST',kochi)).data.items;
  const detail=()=>visitor.request('/public/vendors/'+companyA);
  const setup=async()=> (await a.request('/companies/current/setup')).data;
  const save=async pin=>{
    const {brand,company}=await setup();
    return a.request('/companies/current/branding','PUT',{
      revision:company.revision,publicName:brand.public_name,logoUrl:'',primary:'#601c2b',secondary:'#292b29',
      accent:'#d8ab55',welcome:'Visit our showroom',email:a.user.email,phone:'',description:'[TEST] Solar company',
      appearance:'warm',requestedDomain:'',...pin
    });
  };
  await db.query("UPDATE company_profiles SET address='[TEST] Private registered address' WHERE company_id=$1",[companyA]);
  for(const company of await listing()) {
    assert.equal(company.public_latitude,null);
    assert.equal(company.public_longitude,null);
    assert.ok(!Object.hasOwn(company,'address'));
  }
  for(const invalid of [
    {publicLatitude:9.93},{publicLatitude:null,publicLongitude:76.2},
    {publicLatitude:91,publicLongitude:76.2},{publicLatitude:9.93,publicLongitude:'76.2'}
  ]) assert.equal((await save(invalid)).status,400);

  const pin={publicLatitude:9.931235,publicLongitude:76.280714};
  assert.equal((await save(pin)).status,200);
  assert.ok(!(await listing()).some(row=>row.id===companyA));
  assert.ok(!(await nearby()).some(row=>row.id===companyA));
  assert.equal((await detail()).status,404);
  // An older branding client leaves an existing map pin intact on its next save.
  assert.equal((await save({})).status,200);
  const saved=(await setup()).brand;
  assert.equal(saved.public_latitude,pin.publicLatitude);
  assert.equal(saved.public_longitude,pin.publicLongitude);
  await db.query("UPDATE companies SET marketplace_status='approved',storefront_published=true WHERE id=$1",[companyA]);
  const graph=await visitor.request('/graphql','POST',{query:'{ companies { items { id public_latitude public_longitude } } }'});
  assert.equal(graph.status,200);
  for(const companies of [await listing(),await nearby(),graph.data.data.companies.items,[(await detail()).data.vendor]]) {
    const company=companies.find(row=>row.id===companyA);
    assert.equal(company.public_latitude,pin.publicLatitude);
    assert.equal(company.public_longitude,pin.publicLongitude);
    const other=companies.find(row=>row.id===companyB);
    if(other) assert.equal(other.public_latitude,null);
  }
  assert.equal((await save({publicLatitude:null,publicLongitude:null})).status,200);
  const cleared=(await setup()).brand;
  assert.equal(cleared.public_latitude,null);
  assert.equal(cleared.public_longitude,null);
});
