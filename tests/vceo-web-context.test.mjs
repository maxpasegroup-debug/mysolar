import assert from 'node:assert/strict';
import test from 'node:test';
import {visitorReply,customerReply} from '../client/components/ui/customer-assistant.js';
import {assistantTopic} from '../shared/vceo-scope.js';
import {deepSearchTerms,webIntent,webContext} from '../shared/web-search.js';
import {listingSpecs,presentWebAnswer} from '../shared/web-presentation.js';

const market='What is the current solar product rate in the market?';
const topic={kind:'web',deep:true,query:market};
const web={mode:'prices',deep:true,checkedAt:'2026-10-02T05:00:00Z',sources:[
  {kind:'panel',publisher:'Store A',title:'540 Watt 24 V Mono',pricePaise:1080000,watts:540,perWattPaise:2000},
  {kind:'panel',publisher:'Store B',title:'500Wp',pricePaise:1050000,watts:500,perWattPaise:2100},
  {kind:'inverter',publisher:'Store C',title:'3 kW Hybrid',pricePaise:3700000},
  {kind:'battery',publisher:'Store D',title:'150 Ah tubular',pricePaise:1850000}
].map((row,index)=>({...row,url:'https://example.test/'+index}))};
const last={topic,reply:{web}};
const next=(prompt,source=last)=>webIntent(prompt,{requested:true,last:source});

test('greetings, identity and chat instructions stay local with DeepSearch enabled',()=>{
  for(const prompt of ['Halo  who  are  you','hey, who am I speaking to?', 'Who am I chatting with?',
    'hello there who r u','Hello, what should I call you?', 'Who am I talking to?']){
    assert.equal(assistantTopic(prompt),'identity',prompt);
    assert.equal(next(prompt),null,prompt);
  }
  for(const prompt of ['hi!','are you there?','hi there ummu','yes go ahead','thanks','Hey, I need help',
    'Hello, tell me about your features','the table is wrong','is that true?','which one is best?']){
    assert.equal(next(prompt),null,prompt);
    assert.equal(deepSearchTerms(prompt),'',prompt);
  }
});

test('format requests reuse the checked sources and exact timestamp, even with typos or category names',()=>{
  for(const prompt of ['Give more details with table format','show it as a table with prices, watts and links',
    'Can I get the same data in tabular form?', 'give more deatils in tabel formate',
    'give me more details of solar products in table format','How about a table?', 'what are these prices for']){
    const plan=next(prompt);
    assert.equal(plan?.view,'details',prompt);
    assert.equal(plan.query,market);
    const answer=presentWebAnswer(web,plan.view,plan.kinds);
    assert.deepEqual(answer.web.sources,web.sources);
    assert.equal(answer.web.checkedAt,web.checkedAt);
    assert.match(answer.answer,/₹20\.00/);
  }
  assert.deepEqual(web.sources.map(listingSpecs),['540 W · 24 V','500 Wp','3 kW','150 Ah']);
  const subset=next('Compare the panels and batteries in a table');
  assert.deepEqual(subset.kinds,['panel','battery']);
  assert.deepEqual(presentWebAnswer(web,subset.view,subset.kinds).web.sources.map(item=>item.kind),['panel','panel','battery']);
});

test('unit rates and totals rank different panels without changing the saved order',()=>{
  const original=structuredClone(web);
  for(const [question,seller] of [
    ['which is the cheapest?','Store B'],['which has the lowest price per watt?','Store A'],
    ['sort by price high to low','Store A'],['which has the highest price per watt?','Store B']
  ]){
    const {view,kinds}=next(question);
    assert.ok(view,question);
    const result=presentWebAnswer(web,view,kinds);
    assert.equal(result.web.sources[0].publisher,seller,question);
    if(question.includes('per watt'))assert.ok(result.web.sources.every(row=>row.kind==='panel'));
  }
  assert.deepEqual(web,original);
  assert.match(presentWebAnswer(web,'summary').answer,/Price ranges/);
});

test('a new subject, a private operation or a new chat cannot inherit a price answer',()=>{
  for(const question of ['What is Halo Infinite?', 'how to play table tennis', 'What is the periodic table?',
    'show me solar panel prices in Kerala in table format','compare batteries in the UK','500 W solar panel rate today']){
    const intent=next(question);
    assert.ok(intent && !intent.view,question);
    assert.equal(intent.query,question);
  }
  assert.equal(deepSearchTerms('Give me a table of the planets'),'planets');
  assert.equal(deepSearchTerms('solar panel prices in a table'),'solar panel prices');
  assert.equal(deepSearchTerms('What is the periodic table?'),'periodic table');
  assert.equal(next('show my invoices in a table'),null);
  assert.equal(next('give more details as a table',null),null);
  const stale={topic:{kind:'web',query:'give me more details as a table'}};
  const ask='summarize the above';
  assert.equal(webContext(ask,[last,stale,stale]),last);
  for(const boundary of [{topic:{kind:'social'}},{topic:{kind:'record'}},{topic:{kind:'web',query:'Halo who are you'}}]){
    assert.equal(next(ask,webContext(ask,[last,boundary,stale])??null),null);
  }
});

test('customer and visitor chat reformat only their own in-memory public results without another API call',async()=>{
  for(const reply of [visitorReply,customerReply]){
    const previous={web,prompt:market};
    const api=()=>assert.fail('presentation must not search');
    const result=await reply({prompt:'More details with a table',previous,api});
    assert.deepEqual(result.web.sources,web.sources);
    const short=await reply({prompt:'summarise the above',previous:result,api});
    assert.equal(short.web.checkedAt,web.checkedAt);
    assert.equal(short.web.view,'summary');
  }
});
