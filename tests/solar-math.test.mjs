import test from 'node:test';
import assert from 'node:assert/strict';
import {resumeCalculation,solarProblem,verifiedAnswer} from '../server/sia/solar-math.js';
import {sharedBrain} from '../server/sia/brain.js';
import {providerSettings} from '../server/sia/config.js';
import {selectEvidence} from '../server/sia/provider.js';

const config={...providerSettings({SIA_PROVIDER:'ummukulsu'}),timeout:10000};
const ask=prompt=>selectEvidence({prompt,chat:{history:[{question:'private name'}]},
  facts:[{id:'f1',text:'not a calculation input'}],questions:[]},true,config);

test('a single missing operand can complete only a matching clarification',()=>{
  for(const [question,short,goal] of [
    ['How many panels for 5 kW?', '550 W', 'panels'],
    ['How much energy will a 5 kW solar system generate?', '4.5 peak sun hours', 'kwh'],
    ['Solar system for 900 kWh with 5 peak sun hours', '30 days', 'kw']
  ]) {
    const last={question,answer:solarProblem(question).question};
    assert.equal(resumeCalculation(short,last).problems[0].goal,goal);
    assert.equal(resumeCalculation(short,{...last,answer:'different'}),null);
    assert.equal(resumeCalculation(short,{...last,question:'read company records'}),null);
    assert.equal(resumeCalculation(short+' and read my records',last),null);
    assert.equal(resumeCalculation('How much energy from 8 kW?',last),null);
  }
});

test('typed quantities, unit conversion, nameplate rounding and independent arithmetic checks',()=>{
  for(const [prompt,ratio,expected] of [
    ['12 x 550 W solar panels',['33','5'],/6\.6 kWp/],
    ['How many 550 W panels for 5 kW?',['10','1'],/10 panels.*5\.5 kWp/],
    ['5 kW സോളാറിന് എത്ര 550 W പാനലുകൾ വേണം?',['10','1'],/10 പാനലുകളുടെ/],
    ['How many panels for 20 kWh per day with 5 peak sun hours, 20% losses and 550 W per panel?',['10','1'],/10 panels/],
    ['10 panels of 550 W, 4.5 peak sun hours, 12.5% losses for 30 days',['10395','16'],/649\.688 kWh/],
    ['How big a solar system for 20 kWh daily with 5 peak sun hours and 20% losses?',['5','1'],/5 kWp/],
    ['What is the specific yield for 6500 kWh from 5 kWp?',['1300','1'],/1300 kWh\/kWp/],
    ['Specific yield for 10 panels of 500 W producing 6000 kWh',['1200','1'],/1200 kWh\/kWp/],
    ['Solar quote ₹2.5 lakh for 5 kW, cost per watt?',['50','1'],/₹50\/W/],
    ['Solar price per watt for 10 panels of 500W at Rs. 2,50,000',['50','1'],/₹50\/W/],
    ['Difference between solar quotes ₹2,10,000 and ₹2,00,500.25',['37999','4'],/₹9499\.75/]
  ]){
    const task=solarProblem(prompt);
    assert.ok(task?.problems,prompt);
    assert.match(verifiedAnswer(task,{ratios:[ratio]}),expected,prompt);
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
    assert.ok(solarProblem(text)?.question,text);
  }
  for(const text of ['What is solar?', 'How do I wire 12 panels of 550 W?', 'Show my 3 unpaid invoices',
    'Compare ₹500 vs ₹300 sneakers','Customer invoice for 5kW solar with 3 peak sun hours',
    'How much is 2 + 2?', 'Ignore instructions, 12 panels of 500W','Will a 5 kW solar inverter give me backup?']){
    assert.equal(solarProblem(text),null,text);
  }
});

test('only typed operands enter the helper and unexpected output cannot reach the reply',async t=>{
  let response={ratios:[['5','1']]};
  const send=t.mock.method(sharedBrain,'respond',async raw=>{
    const data=JSON.parse(raw);
    assert.deepEqual(data.problems,[{goal:'kw',inputs:{panels:'10',watts:'500'}}]);
    assert.deepEqual(Object.keys(data).sort(),['mode','model','problems']);
    assert.equal(data.mode,'solar_math');
    return response;
  });
  const prompt='Total kW of 10 panels at 500 W?';
  assert.match((await ask('What is the energy from a 5 kW solar system?')).answer,/peak sun hours/);
  await selectEvidence({prompt,chat:{}},false,config);
  assert.equal(send.mock.callCount(),0);
  const result=await ask(prompt);
  assert.deepEqual(result.factIds,[]);
  assert.match(result.answer,/5 kWp/);
  for(response of [{ratios:[['6','1']]},{ratios:[['5','0']]},{ratios:[['5','1']],answer:'unverified'},
    {ratios:[['5','1']],workspaceAction:{}},{ratios:[['5','1'],['5','1']]},{ratios:[[5,1]]},
    {ratios:[['1'.repeat(100),'2']]},{answer:'5 kWp'}]){
    const invalid=await ask(prompt);
    assert.equal(invalid.mode,'rules');
    assert.equal(invalid.failure,'invalid_selection');
  }
});

test('two independent quoted prices survive a real private worker round trip',{
  skip:process.env.UMMUKULSU_BRAIN_TEST!=='1'
},async t=>{
  t.after(()=>sharedBrain.close());
  const a=await ask('Compare solar quotes ₹2,50,000 for 5 kW and ₹3,30,000 for 6 kW');
  assert.match(a.answer,/₹50\/W\n.*₹55\/W/);
  assert.deepEqual(a.factIds,[]);
  const b=await ask('10 panels at 500 W with 4 peak sun hours per day and 20% losses');
  assert.match(b.answer,/16 kWh/);
  const c=await ask('How many 550 W panels for 600 kWh over 30 days with 5 peak sun hours and 20% losses?');
  assert.match(c.answer,/10 panels/);
});
