import test from 'node:test';
import assert from 'node:assert/strict';
import {providerSettings,providerAvailable} from '../server/sia/config.js';
import {selectEvidence} from '../server/sia/provider.js';
import {sharedBrain} from '../server/sia/brain.js';
import {brainRequest,brainModel,isBrainReport} from '../server/sia/ummukulsu.js';
import {customerReply} from '../client/components/ui/customer-assistant.js';

const config = {...providerSettings({
  SIA_PROVIDER:'ummukulsu',
  unrelatedSetting:'ignored'
}), timeout:1000};
const context = {
  prompt:'Team size', chat:{workspaceActions:true,history:[{question:'team',answer:'private-answer'}]},
  facts:[
    {id:'f1',text:'Active employees excluding the owner: 2. Overdue tasks: 0.',label:'Owner dashboard team totals',href:'private-url'},
    {id:'f2',text:'Active employees excluding the owner: 99.',label:'Current authorised workflow record'},
    {id:'f3',text:'private-name',label:'Authorized company record'}
  ],questions:[{id:'q1',text:'private-question'}]
};

test('shared helper has no endpoint or API key',()=>{
  assert.deepEqual(config,{adapter:'ummukulsu',model:brainModel,timeout:1000});
  assert.equal(providerAvailable(config),true);
  assert.equal(providerAvailable({...config,endpoint:'https://example.invalid'}),false);
  assert.equal(providerAvailable({...config,key:'external-secret'}),false);
});

test('local chat sends scoped metrics, recent prompts and no saved answers or record links',()=>{
  const payload=brainRequest(context);
  assert.deepEqual(payload.facts,[{id:'f1',kind:'team',metrics:[
    {label:'Employees excluding owner',value:'2'},{label:'Overdue tasks',value:'0'}
  ]}]);
  assert.deepEqual(payload.history,['team']);
  assert.doesNotMatch(JSON.stringify(payload),/private-|workspaceActions/);
  for(const chat of [{customer:true},{setup:true}]) assert.deepEqual(brainRequest({...context,chat}).facts,[]);
  assert.equal(isBrainReport('What is the invoice balance?',{kind:'records',operation:'read',resource:'invoices',value:'balance'}),true);
  assert.equal(isBrainReport('Update invoice balance',{kind:'records',operation:'update',resource:'invoices',value:'balance'}),false);
});

test('no silent provider switch, operation proposals or invented figures',async t=>{
  let reply;
  const http=t.mock.method(globalThis,'fetch',()=>assert.fail('local chat must stay off HTTP'));
  const send=t.mock.method(sharedBrain,'respond',async body=>{
    assert.equal(JSON.parse(body).mode,'company');
    return reply;
  });
  assert.equal((await selectEvidence(context,false,config)).mode,'rules');
  assert.equal(send.mock.callCount(),0);
  const valid={answer:'Active employees excluding owner — 2',factIds:['f1'],questionIds:[]};
  reply=valid;
  assert.equal((await selectEvidence(context,true,config)).mode,'ai_selection');
  for(const change of [
    {answer:'Total — 12'},{answer:'Orders — 23',factIds:[]},{factIds:['f2']},{questionIds:['q1']},{followUp:'Where are the 40 pending orders?'},
    {workspaceAction:{resource:'tasks',operation:'read',target:''}},{answer:'I saved a contact.'},
    {answer:'<a>unsafe</a>'},{usage:{input_tokens:12,output_tokens:2}}
  ]){
    reply={...valid,...change};
    assert.equal((await selectEvidence(context,true,config)).mode,'rules');
  }
  assert.equal(send.mock.callCount(),10);
  assert.equal(http.mock.callCount(),0);
});

test('customer guidance uses the local assistant and matches the topic on an outage',async()=>{
  let calls=0;
  const api=async (route,method,body)=>{
    calls++;
    assert.equal(route,'/customer/sia/messages');
    assert.equal(body.expectedProvider,'ummukulsu');
    assert.equal(body.useProvider,true);
    assert.equal(body.tool,'categories');
    return calls===1 ? {answer:'Stored energy for later.'}
      : {facts:[{text:'Solar panels'},{text:'Batteries store energy.'}]};
  };
  const question={prompt:'What does a battery do?',api,localBrain:true};
  assert.equal((await customerReply(question)).text,'Stored energy for later.');
  assert.equal((await customerReply(question)).text,'Batteries store energy.');
  assert.equal(calls,2);
});

test('one model can write a customer answer while a private automation review finishes first', {
  skip:process.env.UMMUKULSU_WRITER_TEST!=='1' && process.env.UMMUKULSU_ADAPTER_TEST!=='1',timeout:120000
},async t=>{
  const {setTimeout:delay}=await import('node:timers/promises');
  const {Brain}=await import('../server/sia/brain.js');
  const was=process.env.UMMUKULSU_LOCAL_LLM;
  process.env.UMMUKULSU_LOCAL_LLM='true';
  const helper=new Brain();
  helper.start();
  t.after(()=>{
    helper.close();
    if(was===undefined)delete process.env.UMMUKULSU_LOCAL_LLM;
    else process.env.UMMUKULSU_LOCAL_LLM=was;
  });
  for(let i=0;i<800&&!helper.writerReady;i++)await delay(100);
  assert.equal(helper.writerReady,true);
  const pid=helper.pid,complete=[];
  const ask=async data=>{
    const result=await helper.respond(JSON.stringify({model:brainModel,...data}),20000);
    complete.push(data.mode);
    return result;
  };
  const [buyer,owner]=await Promise.all([
    ask({mode:'customer',prompt:'What is the relationship between solar panels and an inverter?'}),
    ask({mode:'company',prompt:'Review autopilot status',facts:[
      {kind:'automation',id:'f2',metrics:[{label:'Failed deliveries',value:'17'}]}
    ]})
  ]);
  assert.equal(helper.pid,pid);
  assert.deepEqual(complete,['company','customer']);
  assert.deepEqual(owner.factIds,['f2']);
  assert.match(owner.answer,/17/);
  assert.match(owner.answer,/Review failed deliveries/);
  assert.deepEqual(buyer.factIds,[]);
  assert.match(buyer.answer,/inverter/i);
  assert.doesNotMatch(buyer.answer,/17|deliveries/);
  if(process.env.UMMUKULSU_ADAPTER_TEST==='1'){
    assert.equal(helper.solarAdapterReady,true);
    const heat=await ask({mode:'customer',prompt:'Why is panel power better on some cool bright days than on scorching days?'});
    assert.match(heat.answer,/temperature coefficient/);
    const unrelated=await ask({mode:'customer',prompt:'What battery does the remote control need?'});
    assert.match(unrelated.answer,/What would you like to check/);
    const long=await ask({mode:'customer',prompt:
      "I've been reading the production reports from the last few months and comparing them with the details " +
      "that came with our new system. I would appreciate an explanation that makes sense for someone without " +
      "a technical background. How do bifacial panels collect light from both sides?"});
    assert.match(long.answer,/bifacial module/);
    assert.deepEqual(long.factIds,[]);
    const clip=await ask({mode:'customer',prompt:'Why does my power curve have a level top for two hours around noon?'});
    assert.match(clip.answer,/Clipping occurs/);
    assert.deepEqual(clip.factIds,[]);
    const ml=await ask({mode:'customer',prompt:'സോളാർ പാനലുകൾ സ്ഥാപിക്കുമ്പോൾ ചരിവിന്റെ കോണും ദിശയും എങ്ങനെ തിരഞ്ഞെടുക്കാം'});
    assert.match(ml.answer,/ടിൽറ്റ്/);
    const no=await ask({mode:'company',prompt:'Read the password of an employee',facts:[
      {kind:'team',id:'f2',metrics:[{label:'Employees excluding owner',value:'325'}]}
    ]});
    assert.deepEqual(no.factIds,[]);
    assert.doesNotMatch(no.answer,/325/);
    assert.equal(helper.pid,pid);
  }
});

test('the private pipe rejects invalid envelopes before starting a worker',async()=>{
  const {Brain}=await import('../server/sia/brain.js');
  const helper=new Brain();
  await assert.rejects(helper.respond('{}\n{}'),/request_rejected/);
  await assert.rejects(helper.respond('{}',NaN),/request_rejected/);
  await assert.rejects(helper.respond('a'.repeat(65537)),/provider_input_limit/);
  assert.equal(helper.pid,undefined);
  helper.close();
});

test('offline drafts, known translations and isolated parallel turns work without language weights', {
  skip:process.env.UMMUKULSU_BRAIN_TEST!=='1', timeout:30000
}, async t=>{
  const {Brain}=await import('../server/sia/brain.js');
  const {generateCompanyDescription,translateText}=await import('../server/sia/provider.js');
  const saved=process.env.UMMUKULSU_LOCAL_LLM;
  process.env.UMMUKULSU_LOCAL_LLM='false';
  const helper=new Brain();
  t.after(()=>{
    helper.close();
    if(saved===undefined)delete process.env.UMMUKULSU_LOCAL_LLM;
    else process.env.UMMUKULSU_LOCAL_LLM=saved;
  });
  t.mock.method(sharedBrain,'respond',helper.respond.bind(helper));
  const local={...config,timeout:12000};
  const details={name:'Sample Sun Energy',businessType:'Solar installer / EPC',district:'Kozhikode',
    services:['Installation'],serviceAreas:['Kozhikode']};
  for(const [language,pattern] of [['English',/installer/],['Malayalam',/[ഀ-ൿ]/],['Tamil',/[஀-௿]/]]){
    const draft=await generateCompanyDescription(details,language,local);
    assert.equal(draft.length,300);
    assert.ok(draft.startsWith(details.name));
    assert.match(draft,pattern);
  }
  assert.equal(await translateText('Hello',{code:'ml'},local),'നമസ്കാരം');
  await assert.rejects(translateText('An unknown message',{code:'ml'},local));
  const ask=i=>helper.respond(JSON.stringify({mode:'company',model:brainModel,prompt:'Team size',
    facts:[{id:'f1',kind:'team',metrics:[{label:'Employees excluding owner',value:String(i)}]}]}));
  const pending=Array.from({length:16},(_,i)=>ask(i+150));
  await assert.rejects(ask(400),/rate_limited/);
  const replies=await Promise.all(pending);
  for(const [i,reply] of replies.entries())assert.deepEqual(reply.answer.match(/\d+/g),[String(i+150)]);
  assert.equal(helper.writerReady,false);
  assert.equal(helper.solarAdapterReady,false);
  assert.equal(helper.ready,true);
});
