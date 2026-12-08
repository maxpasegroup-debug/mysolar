import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {connectedFixture} from './helpers/connected-fixture.mjs';
test('branded publication, immutable saved versions, consultation records and private actual costs',{skip:!process.env.TEST_DATABASE_URL,timeout:120000},async t=>{
 const {db,a,b,customer,stranger,companyA,companyB,base}=await connectedFixture(t);
 const request={operationKey:randomUUID(),message:'[TEST] review a company branded page and domain',contactPreference:'email'};
 const recorded=await a.request('/companies/current/white-label-requests','POST',request);assert.equal(recorded.status,201,JSON.stringify(recorded.data));assert.equal((await a.request('/companies/current/white-label-requests','POST',request)).data.id,recorded.data.id);
 assert.equal((await a.request('/platform/white-label-requests')).status,403);
 const draft={revision:0,template:'warm',title:'[TEST] Solar for your home',introduction:'[TEST] Genuine company information',about:'[TEST] Description <script>alert(1)</script>'};
 const saved=await a.request('/companies/current/website/draft','POST',draft);assert.equal(saved.status,201,JSON.stringify(saved.data));
 assert.equal((await b.request('/companies/current/website/preview')).status,404);
 assert.equal((await fetch(base+'/sites/'+companyA)).status,404);
 assert.equal((await a.request('/companies/current/website/publish','POST',{revision:1,publish:true,confirm:false})).status,400);
 const published=await a.request('/companies/current/website/publish','POST',{revision:1,publish:true,confirm:true});assert.equal(published.status,200,JSON.stringify(published.data));
 let page=await fetch(base+'/sites/'+companyA);assert.equal(page.status,200);let html=await page.text();assert.match(html,/Solar for your home/);assert.doesNotMatch(html,/<script>alert/);assert.match(html,/\[TEST\] Description<\/p>/);assert.doesNotMatch(html,/alert\(1\)/);await db.query("UPDATE company_branding SET public_name='PRIVATE UNSAVED BRAND CHANGE' WHERE company_id=$1",[companyA]);assert.doesNotMatch(await (await fetch(base+'/sites/'+companyA)).text(),/PRIVATE UNSAVED BRAND CHANGE/);
 const next=await a.request('/companies/current/website/draft','POST',{...draft,revision:2,title:'[TEST] Private next headline'});assert.equal(next.status,201);assert.doesNotMatch(await (await fetch(base+'/sites/'+companyA)).text(),/Private next headline/);
 assert.equal((await a.request('/companies/current/website/publish','POST',{revision:3,publish:false,confirm:true})).status,200);assert.equal((await fetch(base+'/sites/'+companyA)).status,404);assert.equal((await db.query('SELECT count(*)::int AS n FROM website_versions WHERE company_id=$1',[companyA])).rows[0].n,2);
 await db.query("INSERT INTO platform_admin_grants(user_id,reason) VALUES($1,'[TEST] isolated operator')",[b.user.id]);
 assert.equal((await b.request('/platform/white-label-requests')).data.items.length,1);
 const cost={periodStart:'2026-01-01',periodEnd:'2026-01-31',category:'[TEST] hosting',amountPaise:'12345',currency:'INR',evidenceReference:'[TEST] invoice 1'};
 assert.equal((await a.request('/platform/costs','POST',cost)).status,403);assert.equal((await b.request('/platform/costs','POST',{...cost,periodStart:'2026-02-30'})).status,400);assert.equal((await b.request('/platform/costs','POST',cost)).status,201);assert.equal((await b.request('/platform/costs')).data.totals[0].amount_paise,'12345');assert.equal((await customer.request('/platform/costs')).status,403);
 await t.test('company owners read only their Sales Booster requests and see the latest review status',async()=>{
  const path='/companies/current/sales-booster-requests';
  const read=(who,id,page=1)=>who.request('/graphql','POST',{
   query:'query History($path:String!){read(path:$path)}',variables:{path:path+'?page='+page}
  },{'X-Company-ID':id});
  const details='Connect our website enquiries to the sales team.';
  const input={operationKey:randomUUID(),message:details,contactPreference:'phone'};
  const saved=await a.request(path,'POST',input);
  assert.equal(saved.status,201,JSON.stringify(saved.data));
  assert.equal((await a.request(path,'POST',input)).data.id,saved.data.id);
  // A branding request can legitimately mention the same product by name.
  const branding='Sales Booster request: '+details;
  assert.equal((await a.request('/companies/current/white-label-requests','POST',{...input,message:branding})).status,409);
  assert.equal((await a.request('/companies/current/white-label-requests','POST',{...input,operationKey:randomUUID(),message:branding})).status,201);
  const before=await read(a,companyA);
  assert.equal(before.status,200,JSON.stringify(before.data));
  const [row]=before.data.data.read.items;
  assert.deepEqual(row,{id:saved.data.id,message:details,contact_preference:'phone',status:'new',created_at:row.created_at});
  assert.equal(before.data.data.read.total,1);
  assert.match(row.created_at,/^\d{4}-\d\d-\d\dT/);
  assert.deepEqual((await read(b,companyB)).data.data.read.items,[]);
  assert.equal((await read(a,companyB)).status,409);
  assert.equal((await a.request('/companies/current/members','POST',{email:stranger.user.email,role:'sales'})).status,201);
  assert.equal((await stranger.request('/companies/select','POST',{companyId:companyA})).status,200);
  await stranger.session();
  assert.equal((await read(stranger,companyA)).status,403);
  for(const status of ['reviewing','closed']){
   const review=await b.request('/platform/white-label-requests/'+saved.data.id,'POST',{status,reason:'Sample platform follow-up recorded.'});
   assert.equal(review.status,200,JSON.stringify(review.data));
   assert.equal((await read(a,companyA)).data.data.read.items[0].status,status);
  }
 });

});

test('Sales Booster migration preserves existing requests and separates branded consultations',
 {skip:!process.env.TEST_DATABASE_URL},async t=>{
 const {isolatedApp}=await import('./helpers/isolated-app.mjs');
 const {db,applyMigrations}=await isolatedApp(t);
 await applyMigrations(db,{through:'056_public_company_map_pin.sql'});
 const user=randomUUID(),company=randomUUID(),brand=randomUUID(),booster=randomUUID(),demo=randomUUID();
 await db.query("INSERT INTO users(id,email,display_name,password_hash,account_type) VALUES ($1,'history@seed.invalid','Fixture owner','disabled','business')",[user]);
 await db.query("INSERT INTO companies(id,name,city,business_email,created_by) VALUES ($1,'History (Demo)','Kochi','history@seed.invalid',$2)",[company,user]);
 for(const id of [brand,booster,demo]){
  await db.query(`INSERT INTO white_label_requests(id,company_id,user_id,operation_key,fingerprint,message,contact_preference,status)
   VALUES ($1,$2,$3,$4,'sample','Sales Booster request: Sample website enquiries.','email','reviewing')`,[id,company,user,randomUUID()]);
 }
 for(const [id,action] of [[brand,'white_label.request_recorded'],[booster,'sales_booster.request_recorded']]){
  await db.query('INSERT INTO audit_events(actor_user_id,company_id,action,target_id) VALUES ($1,$2,$3,$4)',[user,company,action,id]);
 }
 await applyMigrations(db,{through:'057_sales_booster_request_history.sql'});
 const {rows}=await db.query('SELECT id,request_kind,status FROM white_label_requests WHERE company_id=$1',[company]);
 assert.equal(rows.length,3);
 for(const row of rows){
  assert.equal(row.request_kind,row.id===brand?'branding':'sales_booster');
  assert.equal(row.status,'reviewing');
 }
});
