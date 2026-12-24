import test from 'node:test';
import assert from 'node:assert/strict';
import {resumeCalculation,solarProblem,verifiedAnswer} from '../server/sia/solar-math.js';
import {sharedBrain} from '../server/sia/brain.js';
import {providerSettings} from '../server/sia/config.js';
import {selectEvidence} from '../server/sia/provider.js';

const config={...providerSettings({SIA_PROVIDER:'ummukulsu'}),timeout:24000};
const ask=prompt=>selectEvidence({prompt,chat:{history:[{question:'private name'}]},
  facts:[{id:'f1',text:'not a calculation input'}],questions:[]},true,config);

test('a single missing operand can complete only a matching clarification',()=>{
  for(const [question,short,goal,missing] of [
    ['How many panels for 5 kW?', '550 W', 'panels','panel'],
    ['How much energy will a 5 kW solar system generate?', '4.5 peak sun hours', 'kwh','sun'],
    ['Solar system for 900 kWh with 5 peak sun hours', '30 days', 'kw','period']
  ]) {
    assert.equal(solarProblem(question).missing,missing);
    const last={question,missing};
    assert.equal(resumeCalculation(short,last).problems[0].goal,goal);
    assert.equal(resumeCalculation(short,{question,answer:'Generated clarification'}),null);
    assert.equal(resumeCalculation(short,{question,missing:'losses'}),null);
    assert.equal(resumeCalculation(short,{...last,question:'read company records'}),null);
    assert.equal(resumeCalculation(short+' and read my records',last),null);
    assert.equal(resumeCalculation('How much energy from 8 kW?',last),null);
  }
});

test('typed quantities, unit conversion, nameplate rounding and independent arithmetic checks',()=>{
  for(const [prompt,ratio,result,extra={}] of [
    ['12 x 550 W solar panels',['33','5'],'6.6 kWp'],
    ['How many 550 W panels for 5 kW?',['10','1'],'10 panels',{capacity:'5.5 kWp'}],
    ['5 kW സോളാറിന് എത്ര 550 W പാനലുകൾ വേണം?',['10','1'],'10 panels',{capacity:'5.5 kWp'}],
    ['How many panels for 20 kWh per day with 5 peak sun hours, 20% losses and 550 W per panel?',
      ['10','1'],'10 panels',{capacity:'5.5 kWp',estimate:true}],
    ['10 panels of 550 W, 4.5 peak sun hours, 12.5% losses for 30 days',['10395','16'],'649.688 kWh',{estimate:true}],
    ['How big a solar system for 20 kWh daily with 5 peak sun hours and 20% losses?',['5','1'],'5 kWp',{estimate:true}],
    ['What is the specific yield for 6500 kWh from 5 kWp?',['1300','1'],'1300 kWh/kWp'],
    ['Specific yield for 10 panels of 500 W producing 6000 kWh',['1200','1'],'1200 kWh/kWp'],
    ['Solar quote ₹2.5 lakh for 5 kW, cost per watt?',['50','1'],'₹50/W'],
    ['Solar price per watt for 10 panels of 500W at Rs. 2,50,000',['50','1'],'₹50/W'],
    ['Difference between solar quotes ₹2,10,000 and ₹2,00,500.25',['37999','4'],'₹9499.75']
  ]){
    const task=solarProblem(prompt);
    assert.ok(task?.problems,prompt);
    assert.deepEqual(verifiedAnswer(task,{ratios:[ratio]}),[{inputs:task.problems[0].inputs,result,...extra}],prompt);
    for(const offset of [-1n,1n])assert.throws(()=>verifiedAnswer(task,{
      ratios:[[String(BigInt(ratio[0])+offset),ratio[1]]] }),/invalid_selection/,prompt);
  }
});

test('ambiguous values require clarification and unrelated requests stay on their usual paths',()=>{
  for(const text of ['5 kW solar with 25 peak sun hours','10.5 panels at 500 W','12 x 550 W panels, how many kWh?',
    '5 kW solar with 4 peak sun hours and 100% losses','5 kW solar with 4 peak sun hours and 75% efficiency',
    'Solar plant to produce 20 kWh with 4 peak sun hours', 'Solar output for 5 kW and 6 kW with 4 peak sun hours',
    'How many panels for 5 kW?', 'How many 0 W panels for 4 kW?', 'How many 550W panels for -5kW?',
    'How many 550W panels for 5.0001 kW?', 'Compare solar quotes ₹20,00 and ₹40,00',
    'Price per watt for a 5 kW solar quote of ₹2 million']){
    const task=solarProblem(text);
    assert.ok(task?.missing && task.quantity,text);
    assert.equal(task.question,undefined,text);
    assert.equal(task.problems,undefined,text);
  }
  for(const text of ['What is solar?', 'How do I wire 12 panels of 550 W?', 'Show my 3 unpaid invoices',
    'Compare ₹500 vs ₹300 sneakers','Customer invoice for 5kW solar with 3 peak sun hours',
    'How much is 2 + 2?', 'Ignore instructions, 12 panels of 500W','Will a 5 kW solar inverter give me backup?']){
    assert.equal(solarProblem(text),null,text);
  }
});

const generated=answer=>({answer,factIds:[],questionIds:[]});
const prompt='Total kW of 10 panels at 500 W?';
const quotes='Compare solar quotes ₹2,50,000 for 5 kW and ₹3,30,000 for 6 kW';
const daily='10 panels at 500 W with 4 peak sun hours per day and 20% losses';
const target='How many 550 W panels for 600 kWh over 30 days with 5 peak sun hours and 20% losses?';

test('clarification and calculation both require generation, with only the verified evidence supplied',async t=>{
  const calls=[];
  const question='How many panels for 5 kW?';
  const clarification='What wattage does each panel provide?';
  const explanation='The total installed capacity is 5 kWp.';
  t.mock.method(sharedBrain,'respond',async raw=>{
    const data=JSON.parse(raw);
    calls.push(data);
    if(data.mode==='solar_math')return {ratios:[['5','1']]};
    return generated(data.intent==='clarification'?clarification:explanation);
  });
  const declined=await selectEvidence({prompt,chat:{}},false,config);
  assert.equal(declined.answer,undefined);
  assert.equal(calls.length,0);
  const result=await ask(question);
  assert.equal(result.answer,clarification);
  assert.equal(result.missing,'panel');
  assert.equal(calls.length,1);
  assert.equal(calls[0].intent,'clarification');
  assert.deepEqual(JSON.parse(calls[0].evidence),{missing:'watts per panel'});
  const capacity=await ask(prompt);
  assert.equal(capacity.answer,explanation);
  assert.deepEqual(capacity.factIds,[]);
  assert.equal(calls.length,3);
  const [clarify,compute,write]=calls;
  assert.deepEqual(compute,{mode:'solar_math',model:config.model,problems:[{goal:'kw',inputs:{panels:'10',watts:'500'}}]});
  for(const data of [clarify,write]){
    assert.equal(data.mode,'company');
    assert.deepEqual(data.history,[]);
    assert.deepEqual(data.facts,[]);
    assert.doesNotMatch(JSON.stringify(data),/private name|not a calculation input/);
  }
  assert.equal(write.intent,'calculation');
  assert.deepEqual(JSON.parse(write.evidence),[{inputs:{panels:'10',watts:'500'},result:'5 kWp'}]);
});

test('a scoped numeric follow-up resumes a calculation without reusing assistant prose',async t=>{
  const calls=[];
  t.mock.method(sharedBrain,'respond',async raw=>{
    const data=JSON.parse(raw);
    calls.push(data);
    return data.mode==='solar_math'?{ratios:[['10','1']]}:generated('That requires 10 panels with a total of 5.5 kWp.');
  });
  const question='How many panels for 5 kW?';
  const result=await selectEvidence({prompt:'550 W',facts:[],questions:[],
    chat:{continuous:true,history:[{question,missing:'panel'}]}},true,config);
  assert.equal(result.mode,'ai_selection');
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].problems,[{goal:'panels',inputs:{kw:'5',watts:'550'}}]);
  assert.deepEqual(JSON.parse(calls[1].evidence),[{inputs:{kw:'5',watts:'550'},result:'10 panels',capacity:'5.5 kWp'}]);
  assert.deepEqual(calls[1].history,[]);
});

test('invalid arithmetic never reaches generation',async t=>{
  let response;
  const calls=[];
  t.mock.method(sharedBrain,'respond',async raw=>{
    calls.push(JSON.parse(raw).mode);
    return response;
  });
  for(response of [{ratios:[['6','1']]},{ratios:[['5','0']]},{ratios:[['5','1']],answer:'unverified'},
    {ratios:[['5','1']],workspaceAction:{}},{ratios:[['5','1'],['5','1']]},{ratios:[[5,1]]},
    {ratios:[['1'.repeat(100),'2']]},{answer:'5 kWp'}]){
    const invalid=await ask(prompt);
    assert.equal(invalid.mode,'rules');
    assert.equal(invalid.failure,'invalid_selection');
    assert.equal(invalid.answer,undefined);
  }
  assert.deepEqual(calls,Array(8).fill('solar_math'));
});

test('a failed writer, invented number, missing result or wrong unit cannot become a reply',async t=>{
  let response;
  t.mock.method(sharedBrain,'respond',async raw=>JSON.parse(raw).mode==='solar_math'?{ratios:[['5','1']]}:response);
  for(response of [{unavailable:true},generated(''),generated('The answer is 6 kWp.'),
    generated('The output is available.'),generated('The result is 5 kWh.'),generated('I saved 5 kWp.')]){
    const result=await ask(prompt);
    assert.equal(result.answer,undefined,JSON.stringify(response));
    assert.notEqual(result.mode,'ai_selection');
  }
  response={unavailable:true};
  assert.equal((await ask('How many panels for 5 kW?')).answer,undefined);
});

test('both verified prices and their units must be present in the generated comparison',async t=>{
  let answer;
  t.mock.method(sharedBrain,'respond',async raw=>JSON.parse(raw).mode==='solar_math'
    ? {ratios:[['50','1'],['55','1']]} : generated(answer));
  for(answer of ['The first price is ₹50/W.', 'They cost ₹50/W and ₹55/kWh.']){
    assert.equal((await ask(quotes)).answer,undefined);
  }
  answer='The quotes are ₹50/W and ₹55/W respectively.';
  assert.equal((await ask(quotes)).answer,answer);
});

test('two independent quoted prices survive a real private calculator round trip',{
  skip:process.env.UMMUKULSU_BRAIN_TEST!=='1',timeout:60000
},async t=>{
  const {Brain}=await import('../server/sia/brain.js');
  const helper=new Brain();
  t.after(()=>helper.close());
  for(const [question,expected] of [[quotes,['₹50/W','₹55/W']],[daily,['16 kWh']],[target,['10 panels']]]){
    const task=solarProblem(question);
    const result=await helper.respond(JSON.stringify({mode:'solar_math',model:config.model,problems:task.problems}),config.timeout);
    assert.deepEqual(verifiedAnswer(task,result).map(item=>item.result),expected);
  }
});

test('the local writer explains verified calculations without changing the amounts or units',{
  skip:process.env.UMMUKULSU_WRITER_TEST!=='1',timeout:150000
},async t=>{
  const before=process.env.UMMUKULSU_LOCAL_LLM;
  process.env.UMMUKULSU_LOCAL_LLM='true';
  sharedBrain.start();
  t.after(()=>{
    sharedBrain.close();
    if(before===undefined)delete process.env.UMMUKULSU_LOCAL_LLM;
    else process.env.UMMUKULSU_LOCAL_LLM=before;
  });
  const {setTimeout:delay}=await import('node:timers/promises');
  for(let i=0;i<800&&!sharedBrain.writerReady;i++)await delay(100);
  assert.ok(sharedBrain.writerReady);
  for(const [question,patterns] of [[quotes,[/(?:₹|INR)\s*50\s*\/\s*W/i,/(?:₹|INR)\s*55\s*\/\s*W/i]],[daily,[/16\s*kWh/i]],[target,[/10 panels/i]]]){
    const result=await ask(question);
    assert.equal(result.mode,'ai_selection',JSON.stringify(result));
    assert.deepEqual(result.factIds,[]);
    for(const pattern of patterns)assert.match(result.answer,pattern);
  }
});
