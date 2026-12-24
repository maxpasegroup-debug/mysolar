import test from 'node:test';
import assert from 'node:assert/strict';
import {customerReply,suggestions,visitorReply,visitorSuggestions,welcomeMessage} from '../client/components/ui/customer-assistant.js';

test('a welcome comes from the matching assistant and has no scripted fallback',async()=>{
  for(const landing of [true,false]){
    const api=async (endpoint,method,body)=>{
      assert.equal(endpoint,landing?'/public/assistant':'/customer/sia/welcome');
      assert.equal(method,'POST');
      assert.deepEqual(body,landing?{welcome:true,language:'ml'}:{language:'ml'});
      return {answer:'Generated welcome'};
    };
    assert.equal(await welcomeMessage(api,landing,'ml'),'Generated welcome');
    await assert.rejects(welcomeMessage(async()=>({facts:[]}),landing,'en'),/missing_answer/);
  }
});

test('all public and customer conversation goes to the model, including social turns and language switches',async()=>{
  for(const ask of [visitorReply,customerReply]){
    let previous;
    for(const [prompt,language] of [['How are you?','en'],['Can you speak in Chinese?','zh'],['Hello!','zh'],['Speak Malayalam','ml']]){
      const api=async (endpoint,method,body)=>{
        assert.equal(endpoint,ask===visitorReply?'/public/assistant':'/customer/sia/messages');
        assert.equal(method,'POST');
        assert.equal(body.prompt,prompt);
        assert.equal(body.previous,previous?.prompt);
        assert.equal(body.language,language);
        if(ask===customerReply){
          assert.equal(body.expectedProvider,'ummukulsu');
          assert.equal(body.useProvider,true);
          assert.equal(body.tool,'categories');
        }
        return {answer:'Model response to '+prompt};
      };
      previous=await ask({prompt,previous,locale:'en',api});
      assert.equal(previous.text,'Model response to '+prompt);
    }
    const api=async()=>({answer:' ',facts:[{text:'Fallback text'}]});
    await assert.rejects(ask({prompt:'Hi',api}),/missing_answer/);
    await assert.rejects(ask({prompt:'How do panels work?',api}),/missing_answer/);
    await assert.rejects(ask({prompt:'Thanks',api:async()=>{throw new Error('unavailable');}}),/unavailable/);
  }
});

test('landing searches only send a public category to the catalogue and retain follow-up choices',async()=>{
  const searches=[],prompts=[];
  const api=async (url,method,body)=>{
    if(url==='/public/assistant'){
      prompts.push(body.prompt);
      return {answer:'From the model'};
    }
    searches.push(url);
    return {items:[{id:'fixture',name:'Published panel'}]};
  };
  const previous=await visitorReply({prompt:'Explore solar products',option:visitorSuggestions[0],api});
  const response=await visitorReply({prompt:'1',previous,api});
  assert.deepEqual(response.options[0],{label:'Published panel',href:'/product?id=fixture'});
  const prompt='Show solar panels for my roof at 15 Example Road';
  await visitorReply({prompt,api});
  assert.deepEqual(prompts,['Explore solar products','Solar panels',prompt]);
  assert.deepEqual(searches,Array(2).fill('/public/products?kind=product&pageSize=3&search=panel'));
});

test('visitor support routes customers to help without querying private records', async()=>{
  const api=async url=>{
    assert.equal(url,'/public/assistant');
    return {answer:'Generated'};
  };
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
  const previous=await customerReply({prompt:'Solar Products',option:suggestions.find(s=>s.topic==='catalogue'),
    api:async()=>({answer:'Generated prompt'})});
  assert.ok(previous.search);
  const result=await customerReply({prompt:'solar panels',previous,api:async(url,method,payload)=>{
    assert.equal(url,'/customer/sia/messages');
    assert.equal(method,'POST');
    assert.equal(payload.useProvider,true);
    assert.equal(payload.expectedProvider,'ummukulsu');
    assert.equal(payload.tool,'catalogue');
    assert.deepEqual(payload.input,{search:'panel'});
    return {answer:'Catalogue response',facts:[{text:'Sample module; supplied brand: Test; model: Test.',href:'/product?id=sample'}]};
  }});
  assert.equal(result.text,'Catalogue response');
  assert.deepEqual(result.options[0],{label:'Sample module',href:'/product?id=sample'});
});

test('a customer can choose a private record without replaying its contents as a model response',async()=>{
  const previous=await customerReply({prompt:'Where is my order?',api:async url=>{
    assert.equal(url,'/customer/operations/list/orders');
    return {items:[{id:'owned-order',label:'Order 1'}]};
  }});
  assert.equal(previous.text,undefined);
  const result=await customerReply({prompt:'1',previous,api:async(url,method,payload)=>{
    assert.equal(url,'/customer/sia/messages');
    assert.equal(payload.tool,'tracking');
    assert.equal(payload.useProvider,true);
    assert.deepEqual(payload.input,{id:'owned-order',kind:'orders'});
    return {answer:'Summary from the model',facts:[{text:'Order 1 is confirmed.'}]};
  }});
  assert.equal(result.text,'Summary from the model');
  await customerReply({prompt:'Hi',previous:result,api:async(url,method,payload)=>{
    assert.equal(payload.previous,undefined);
    assert.doesNotMatch(JSON.stringify(payload),/owned-order|Order 1|Summary from/);
    return {answer:'Greeting'};
  }});
  await assert.rejects(customerReply({prompt:'1',previous,api:async()=>({facts:[{text:'Record'}]})}),/missing_answer/);
});

test('unsupported messages never run business tools',async()=>{
  const answer=await customerReply({prompt:'Add an employee',api:async (url,method,body)=>{
    assert.equal(url,'/customer/sia/messages');
    assert.equal(body.tool,'categories');
    assert.deepEqual(body.input,{});
    return {answer:'Model response'};
  }});
  assert.ok(answer.options.length);
  assert.ok(!answer.options.some(item=>item.href?.startsWith('/distributor')));
});
