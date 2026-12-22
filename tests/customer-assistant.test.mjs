import test from 'node:test';
import assert from 'node:assert/strict';
import {customerReply,suggestions,visitorReply,visitorSuggestions} from '../client/components/ui/customer-assistant.js';

test('landing product questions only send a public category and retain follow-up choices', async()=>{
  const previous=await visitorReply({prompt:'Explore solar products',option:visitorSuggestions[0]});
  const api=async url=>{
    assert.equal(url,'/public/products?kind=product&pageSize=3&search=panel');
    return {items:[{id:'fixture',name:'Published panel'}]};
  };
  const response=await visitorReply({prompt:'1',previous,api});
  assert.deepEqual(response.options[0],{label:'Published panel',href:'/product?id=fixture'});
  await visitorReply({prompt:'Show solar panels for my roof at 15 Example Road',api});
});

test('visitor support routes customers to help without querying private records', async()=>{
  const api=()=>assert.fail('No private API requests from landing chat');
  for(const prompt of ['My quotes','Track my order','my invoice','check my installation']){
    const reply=await visitorReply({prompt,api});
    assert.equal(reply.options[0].href,'/customer/login');
  }
  for(const [prompt,link] of [['contact support','/support'],['Find a distributor','/vendors'],['How do panels work?','/solar-basics']]){
    const reply=await visitorReply({prompt,api});
    assert.equal(reply.options[0].href,link);
  }
});

test('a product question follows the selected search prompt and uses only the customer catalogue',async()=>{
  const previous=await customerReply({prompt:'Solar Products',option:suggestions.find(s=>s.topic==='catalogue')});
  assert.ok(previous.search);
  const result=await customerReply({prompt:'solar panels',previous,api:async(url,method,payload)=>{
    assert.equal(url,'/customer/sia/messages');
    assert.equal(method,'POST');
    assert.equal(payload.useProvider,false);
    assert.equal(payload.tool,'catalogue');
    assert.deepEqual(payload.input,{search:'panel'});
    return {facts:[{text:'Sample module; supplied brand: Test; model: Test.',href:'/product?id=sample'}]};
  }});
  assert.deepEqual(result.options[0],{label:'Sample module',href:'/product?id=sample'});
});

test('a customer can choose an order by number without submitting a typed record ID',async()=>{
  const previous=await customerReply({prompt:'Where is my order?',api:async url=>{
    assert.equal(url,'/customer/operations/list/orders');
    return {items:[{id:'owned-order',label:'Order 1'}]};
  }});
  const result=await customerReply({prompt:'1',previous,api:async(url,method,payload)=>{
    assert.equal(url,'/customer/sia/messages');
    assert.equal(payload.tool,'tracking');
    assert.deepEqual(payload.input,{id:'owned-order',kind:'orders'});
    return {facts:[{text:'Order 1 is confirmed.'}]};
  }});
  assert.equal(result.text,'Order 1 is confirmed.');
});

test('unsupported messages do not run business commands or send prompts elsewhere',async()=>{
  const answer=await customerReply({prompt:'Add an employee',api:()=>assert.fail('Unexpected API request')});
  assert.ok(answer.options.length);
  assert.ok(!answer.options.some(item=>item.href?.startsWith('/distributor')));
});
