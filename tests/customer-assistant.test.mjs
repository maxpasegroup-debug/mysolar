import test from 'node:test';
import assert from 'node:assert/strict';
import {customerReply,suggestions} from '../client/components/ui/customer-assistant.js';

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
