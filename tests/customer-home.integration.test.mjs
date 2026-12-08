import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {connectedFixture} from './helpers/connected-fixture.mjs';

test('customer home uses owned history, issued quotations and current permissions',{skip:!process.env.TEST_DATABASE_URL,timeout:120000},async t=>{
 const f=await connectedFixture(t,{strangerAccountType:'customer'}),{db,a,b,customer,stranger,enquiryId,quote}=f;
 const home=async client=>{const r=await client.request('/customer/experience/overview');assert.equal(r.status,200,JSON.stringify(r.data));return r.data;};
 await t.test('unfamiliar customer sees a new state without another customer’s records',async()=>{
  const data=await home(stranger);assert.equal(data.home.state,'new');assert.equal(data.home.enquiry,null);assert.equal(data.sections.length,0);assert.equal(data.unreadCount,0);assert.doesNotMatch(JSON.stringify(data),new RegExp(enquiryId));
  assert.equal((await stranger.request('/customer/experience/overview?userId='+customer.user.id)).status,400);
 });
 await t.test('issued quotations are counted for the selected owned enquiry; drafts are excluded',async()=>{
  let data=await home(customer);assert.equal(data.home.state,'existing');assert.equal(data.home.enquiry.id,enquiryId);assert.equal(data.home.enquiry.quotation_count,1);assert.ok(Date.parse(data.home.asOf));assert.equal(data.home.enquiry.recipient_count,2);assert.ok(Date.parse(data.home.enquiry.created_at));assert.ok(Date.parse(data.home.enquiry.received_at));assert.equal(data.home.enquiry.has_viewed,false);assert.ok(Number.isInteger(data.unreadCount)&&data.unreadCount>=0);assert.equal(data.support.phone,'+918136906653');
  const draft=await b.request('/companies/current/enquiries/'+enquiryId+'/quotations','POST',{...quote(1),reference:'TEST-HOME-SECOND'});assert.equal(draft.status,201);
  assert.equal((await home(customer)).home.enquiry.quotation_count,1);
  assert.equal((await b.request('/companies/current/quotations/'+draft.data.id+'/actions','POST',{revision:1,action:'send'})).status,200);
  const updated=await home(customer);assert.equal(updated.home.enquiry.quotation_count,2);const unread=(await db.query('SELECT count(*)::int AS count FROM workflow_notifications WHERE user_id=$1 AND company_id IS NULL AND read_at IS NULL',[customer.user.id])).rows[0].count;assert.equal(updated.unreadCount,unread);
 });
 await t.test('closed history never turns an existing customer into a first-time visitor',async()=>{
  await db.query("UPDATE customer_enquiries SET status='closed' WHERE id=$1",[enquiryId]);
  const data=await home(customer);assert.equal(data.home.state,'existing');assert.equal(data.home.enquiry.status,'closed');assert.ok(!data.sections.some(s=>s.key==='enquiries'));
 });
 await t.test('guided advice can be saved through the existing enquiry service without invented equipment',async()=>{
  const r=await stranger.request('/customer/enquiries','POST',{submissionKey:randomUUID(),title:'Help understanding solar options',requestedItem:'Help understanding solar options',categoryId:'',productId:'',offerId:'',quantity:'',unit:'',projectType:'advice',state:'Kerala',district:'Ernakulam',pin:'682001',locality:'',address:'[TEST] advice site',requirements:'',contactMethod:'in_app',timeframe:'',mode:'matching',service:'energy_consultation',companyIds:[]});
  assert.equal(r.status,201,JSON.stringify(r.data));
  const data=await home(stranger);assert.equal(data.home.state,'existing');assert.equal(data.home.enquiry.id,r.data.id);assert.equal(data.home.enquiry.quotation_count,0);
  const detail=await stranger.request('/customer/enquiries/'+r.data.id);assert.equal(detail.status,200);assert.equal(detail.data.enquiry.requested_service,'energy_consultation');assert.equal(detail.data.recipients.length,0);
 });
 await t.test('active records can scroll through every owned row in stable order', async () => {
  const expected = Array.from({length: 32}, () => randomUUID()).sort();
  await db.query(`INSERT INTO customer_enquiries
    (id, customer_id, submission_key, title, requested_item, project_type, state, district, pin, address,
     contact_method, contact_snapshot, distribution_mode, status)
    SELECT id, $1, id, 'Preview fixture', 'Solar', 'advice', 'Kerala', 'Ernakulam', '682001', 'Test site',
           'in_app', '{}', 'matching', 'submitted' FROM unnest($2::uuid[]) AS u(id)`, [customer.user.id, expected]);
  const preview = (await home(customer)).sections.find(s => s.key === 'enquiries');
  assert.equal(preview.total, expected.length);
  assert.deepEqual(preview.items.map(record => record.id), expected.slice(0, 6));
  const page = (client, offset) => client.request('/customer/experience/overview?section=enquiries&offset='+offset);
  const first = await page(customer, 6);
  assert.equal(first.status, 200);
  assert.ok(first.data.hasMore);
  const last = await page(customer, 6 + first.data.items.length);
  assert.equal(last.status, 200);
  assert.equal(last.data.hasMore, false);
  assert.deepEqual([...preview.items, ...first.data.items, ...last.data.items].map(record => record.id), expected);
  assert.deepEqual((await page(stranger, 6)).data, {items: [], hasMore: false});
  assert.equal((await page(customer, -1)).status, 400);
 });
 await t.test('revoked quotation permission removes quotation metadata from home',async()=>{
  await db.query("DELETE FROM role_permissions WHERE role_id='customer' AND permission_id='customer.quotations.own'");
  const data=await home(customer);assert.equal(data.home.enquiry.quotation_count,undefined);assert.equal(data.home.enquiry.received_at,undefined);assert.equal(data.home.enquiry.has_viewed,undefined);assert.ok(!data.sections.some(s=>['review','preferred'].includes(s.key)));
  assert.equal((await customer.request('/customer/comparison?enquiryId='+enquiryId)).status,403);
  assert.equal((await customer.request('/customer/experience/overview?section=review&offset=6')).status,403);
  await db.query("DELETE FROM role_permissions WHERE role_id='customer' AND permission_id='customer.enquiries.own'");
  assert.equal((await home(customer)).home.enquiry,null);
 });
});
