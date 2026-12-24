import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {connectedFixture} from './helpers/connected-fixture.mjs';

const base='/companies/current/operations/growth';
const links=base+'/links',pipeline=base+'/pipeline';
const lead='/companies/current/operations/leads';
const ok=(response,code=200)=>{
  assert.equal(response.status,code,JSON.stringify(response.data).slice(0,500));
  return response.data;
};

test('lead acquisition shares existing enquiry, CRM and commercial boundaries',{
  skip:!process.env.TEST_DATABASE_URL,timeout:75000
},async t=>{
  const {a,b,db,customer,companyA,companyB,enquiryId,product}=await connectedFixture(t);
  const details={title:'Website request',requestedItem:'Solar installation',categoryId:'10000000-0000-4000-8000-000000000001',
    productId:product,offerId:null,quantity:'1',unit:'unit',projectType:'rooftop_home',state:'Kerala',district:'Ernakulam',
    pin:'682001',locality:'',address:'Test site',requirements:'',contactMethod:'in_app',timeframe:'',mode:'direct',
    service:'',companyIds:[companyA],submissionKey:randomUUID()};
  const bot={operationKey:randomUUID(),label:'Rooftop questions',kind:'chatbot',channel:'website',
    answers:[{question:'Where are you based?',answer:'Our main office is in Kochi.'}]};
  const record={operationKey:randomUUID(),contactId:null,title:'',source:'',interest:'',location:'',
    assigneeId:null,priority:'normal',nextAction:'Call to arrange a survey',followUp:null};
  const submit=(extras={})=>customer.request('/customer/enquiries','POST',{...details,...extras});
  const metrics='/companies/current/os/listing-performance';
  const created=ok(await a.request(links,'POST',bot),201);
  const url='/customer/enquiry-options?ref='+created.id+'&companyId=';
  details.growthLinkId=created.id;

  await t.test('campaign, FAQ and channel writes are validated, idempotent and isolated',async()=>{
    assert.deepEqual(ok(await a.request(links,'POST',bot),201),created);
    assert.equal((await a.request(links,'POST',{...bot,operationKey:randomUUID()})).status,409);
    assert.equal((await a.request(links,'POST',{...bot,answers:[]})).status,400);
    assert.equal((await a.request(links,'POST',{...bot,answers:[{question:'hello',answer:'<script>unsafe</script>'}]})).status,400);
    for(const kind of ['campaign','channel']){
      const body={...bot,kind,operationKey:randomUUID(),answers:[]};
      const item=ok(await a.request(links,'POST',body),201);
      const list=ok(await a.request(links+'?kind='+kind));
      assert.equal(list.items[0].id,item.id);
      assert.equal(list.items[0].enquiries,0);
      assert.equal(list.published,true);
    }
    assert.equal(ok(await b.request(links+'?kind=chatbot')).total,0);
    assert.equal((await b.request(links+'/'+created.id,'PATCH',{revision:1,active:false})).status,404);
    assert.equal((await customer.request(url+companyB)).status,409);
    assert.equal((await submit({companyIds:[companyB]})).status,409);
    assert.equal((await submit({mode:'multiple',companyIds:[companyA,companyB]})).status,400);
  });
  await t.test('only published eligible destinations receive enquiries, pause and revision checks survive refresh',async()=>{
    const data=ok(await customer.request(url+companyA));
    assert.deepEqual(data.sourceLink,{id:created.id,kind:'chatbot',answers:bot.answers});
    assert.equal(ok(await a.request(links+'/'+created.id,'PATCH',{revision:1,active:false})).revision,2);
    assert.equal((await submit()).status,409);
    assert.equal((await customer.request(url+companyA)).status,409);
    assert.equal((await a.request(links+'/'+created.id,'PATCH',{revision:1,active:true})).status,409);
    ok(await a.request(links+'/'+created.id,'PATCH',{revision:2,active:true,answers:[{question:'When?',answer:'On weekdays.'}]}));
    assert.equal(ok(await customer.request(url+companyA)).sourceLink.answers[0].answer,'On weekdays.');
    assert.equal(ok(await a.request(metrics)).enquiries,1);
  });
  const sent=ok(await submit(),201);
  record.enquiryId=sent.id;
  await t.test('a digital enquiry appears once in the shared pipeline before and after lead conversion',async()=>{
    assert.equal(ok(await submit(),201).id,sent.id);
    assert.equal(ok(await a.request(metrics)).enquiries,2);
    assert.equal(ok(await b.request(metrics)).enquiries,1);
    assert.equal(ok(await b.request(pipeline+'?origin=digital')).total,0);
    const list=ok(await a.request(pipeline+'?origin=digital&status=incoming'));
    assert.equal(list.total,1);
    assert.equal(list.items[0].id,null);
    assert.equal(list.items[0].enquiry_id,sent.id);
    assert.equal((await b.request(lead,'POST',record)).status,404);
    const saved=ok(await a.request(lead,'POST',record),201);
    assert.equal(ok(await a.request(lead,'POST',record),201).id,saved.id);
    assert.equal((await a.request(lead,'POST',{...record,operationKey:randomUUID()})).status,409);
    assert.equal(ok(await a.request(pipeline+'?status=incoming&origin=digital')).total,0);
    const digital=ok(await a.request(pipeline+'?origin=digital'));
    assert.equal(digital.total,1);
    assert.equal(digital.items[0].id,saved.id);
    assert.equal(digital.items[0].source,bot.label);
    assert.equal(ok(await a.request(links+'?kind=chatbot')).items[0].enquiries,1);
    const contact=(await db.query('SELECT contact_id FROM crm_leads WHERE id=$1',[saved.id])).rows[0];
    ok(await a.request(lead,'POST',{...record,operationKey:randomUUID(),enquiryId:null,contactId:contact.contact_id,
      title:'Referral',interest:'Solar panel',source:'Direct',location:'Kochi'}),201);
    const unified=ok(await a.request(pipeline));
    assert.equal(unified.total,3);
    assert.deepEqual(unified.items.map(row=>row.origin).sort(),['digital','direct','marketplace']);
    assert.equal(ok(await a.request(pipeline+'?origin=direct&search=referral')).total,1);
    assert.equal(ok(await a.request(pipeline+'?status=unassigned')).total,2);
    assert.equal((await a.request(pipeline+'?origin=unknown')).status,400);
    assert.equal((await a.request(pipeline+'?page=0')).status,400);
    const reply={kind:'response',body:'We can arrange a site survey.'};
    ok(await a.request('/companies/current/enquiries/'+sent.id+'/messages','POST',reply));
    assert.equal(ok(await a.request(pipeline+'?origin=digital')).items[0].last_sender,'distributor');
    assert.equal(ok(await a.request(metrics)).replied,1);
  });
  await t.test('free marketplace inbox permits the owner to reply, without CRM or campaign writes',async()=>{
    await db.query('INSERT INTO company_os_enrolment(company_id) VALUES($1)',[companyB]);
    const inbox='/companies/current/enquiries/'+enquiryId;
    ok(await b.request(inbox));
    ok(await b.request(inbox+'/view','POST',{}));
    ok(await b.request(inbox+'/messages','POST',{kind:'response',body:'Thank you for the enquiry.'}));
    assert.equal((await b.request(links,'POST',bot)).status,403);
    assert.equal((await b.request(lead,'POST',{...record,enquiryId})).status,403);
    assert.equal((await b.request(pipeline)).status,403);
    assert.equal(ok(await b.request(metrics)).replied,1);
  });
});
