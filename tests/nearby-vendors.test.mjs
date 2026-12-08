import test from 'node:test';
import assert from 'node:assert/strict';
import {cityDistanceKm} from '../server/marketplace/city-distance.js';
import {connectedFixture} from './helpers/connected-fixture.mjs';

const kochi={latitude:9.93988,longitude:76.26022};

test('city distance uses unambiguous city references and preserves a genuine zero',()=>{
  const distance=(city,state='',district='')=>cityDistanceKm({city,state,district},kochi.latitude,kochi.longitude);
  assert.equal(distance('Kochi','Kerala','Ernakulam'),0);
  assert.equal(distance('Cochin','Kerala','Ernakulam'),0);
  assert.equal(distance('Kochi','','Kochi'),0);
  assert.ok(distance('Chennai','Tamil Nadu')>500);
  assert.equal(distance('Kochi','Punjab'),null);
  assert.equal(distance('Rampur'),null);
  assert.equal(distance('unmapped test settlement'),null);
});

test('public nearby directory ranks all published cities and distinguishes declared coverage',{skip:!process.env.TEST_DATABASE_URL,timeout:120000},async t=>{
  const {db,client,companyA,companyB}=await connectedFixture(t);
  const guest=client(),query=(options={})=>guest.request('/public/vendors/nearby','POST',{...kochi,...options});
  await db.query("UPDATE companies SET city='Chennai' WHERE id=$1",[companyB]);
  await db.query("UPDATE company_business_profiles SET services=ARRAY['maintenance'] WHERE company_id=$1",[companyB]);
  let response=await query();
  assert.equal(response.status,200,JSON.stringify(response.data));
  assert.equal(response.data.location.state,'Kerala');
  assert.equal(response.data.location.district,'Ernakulam');
  assert.deepEqual(response.data.items.map(v=>v.id),[companyA,companyB]);
  assert.deepEqual(response.data.items.map(v=>v.matchType),['city','city']);
  assert.equal(response.data.items[0].distanceKm,0);
  assert.ok(response.data.items[1].distanceKm>500);
  assert.equal(response.data.items[1].city,'Chennai');
  assert.ok(response.data.items.every(v=>!('state' in v)&&!('latitude' in v)&&!('longitude' in v)));
  response=await query({service:'maintenance',search:'journey-company-b'});
  assert.deepEqual(response.data.items.map(v=>v.id),[companyB]);
  response=await query({page:2});
  assert.equal(response.data.total,2);
  assert.deepEqual(response.data.items,[]);
  await db.query("UPDATE companies SET city='[TEST] Unmapped town' WHERE id=$1",[companyB]);
  response=await query();
  assert.equal(response.data.items[1].matchType,'coverage');
  assert.equal(response.data.items[1].distanceKm,null);
  await db.query("UPDATE companies SET storefront_published=false WHERE id=$1",[companyA]);
  assert.deepEqual((await query()).data.items.map(v=>v.id),[companyB]);
  await db.query("UPDATE company_service_areas SET scope='state',district='',district_key='' WHERE company_id=$1",[companyB]);
  assert.equal((await query()).data.items[0].matchType,'coverage');
  await db.query("UPDATE company_service_areas SET scope='pin',district='Ernakulam',district_key='ernakulam',pin='682001' WHERE company_id=$1",[companyB]);
  assert.equal((await query()).data.total,0);
  assert.equal((await query({latitude:51.51,longitude:-.12})).data.total,0);
  assert.equal((await query({latitude:91})).status,400);
  assert.equal((await query({longitude:null})).status,400);
});
