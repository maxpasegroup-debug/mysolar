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

test('a model cannot claim a completed checklist, a mode switch or a library of scripted replies',async t=>{
  let answer;
  t.mock.method(sharedBrain,'respond',async()=>({answer,factIds:[],questionIds:[]}));
  const check=async(intent,evidence,text)=>{
    answer=text;
    return (await selectEvidence({prompt:intent,chat:{intent,evidence},facts:[]},true,config)).answer;
  };
  for(const [intent,evidence,text] of [
    ['setup',{pending:4},'Your account setup is complete.'],
    ['setup',{pending:1},'All steps have been completed.'],
    ['setup',{pending:4,completed:3,total:7},'You completed 4 of 7 steps.'],
    ['setup',{pending:4,completed:3,total:7},'3 completed out of 7 total steps remain.'],
    ['setup',{profileSaved:false},'Your company profile is saved.'],
    ['setup',{profileSaved:true},'Your company profile is not saved yet.'],
    ['navigation',{total:2,tabs:['Sales','Customers']},'2 dashboard tabs.\n• Sales\n• Setup'],
    ['setup',{companyCreated:false},'The company has been created.'],
    ['setup',{goal:'question'},'Your setup choices were saved.'],
    ['setup',{goal:'question'},'A team member is required.'],
    ['autopilot',{changed:false},'I switched to automatic mode.'],
    ['autopilot',{changed:false},'Autopilot has been enabled.'],
    ['workspace',{goal:'plan'},'Your plan has been approved.'],
    ['workspace',{goal:'overview'},'You have 27 open projects.'],
    ['modelOrigin',undefined,"I'm not Qwen. I'm Ummukulsu."],
    ['modelOrigin',undefined,'Yes, I am fully custom developed.'],
    ['modelOrigin',undefined,'Qwen3 is used for 3 approved projects.'],
    ['generation',undefined,'Yes, I am talking with you in predefined data.'],
    ['correction',undefined,'My responses are scripted.']
  ]) assert.equal(await check(intent,evidence,text),undefined,text);
  assert.ok(await check('setup',{pending:0},'Your setup is complete.'));
  assert.ok(await check('setup',{pending:4},'Your setup is not complete.'));
  assert.ok(await check('setup',{pending:4,completed:3,total:7},'4 of 7 steps remain.'));
  assert.ok(await check('setup',{pending:4,completed:3,total:7},'You have completed 3 out of 7 company setup steps.'));
  assert.ok(await check('setup',{profileSaved:false},'Your company profile is not saved yet.'));
  assert.ok(await check('navigation',{total:2,tabs:['Sales','Customers']},'2 dashboard tabs.\n• Sales\n• Customers'));
  assert.ok(await check('generation',undefined,'My replies are not scripted.'));
  assert.ok(await check('modelOrigin',undefined,'Ummukulsu uses Qwen3 for local text generation.'));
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

test('customer guidance uses the local assistant and never substitutes record text on an outage',async()=>{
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
  await assert.rejects(customerReply(question),/missing_answer/);
  assert.equal(calls,2);
});

test('one writer queues private and public generations without mixing results', {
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
  assert.deepEqual(complete,['customer','company']);
  assert.deepEqual(owner.factIds,['f2']);
  assert.match(owner.answer,/17/);
  assert.match(owner.answer,/failed|failure/i);
  assert.deepEqual(buyer.factIds,[]);
  assert.match(buyer.answer,/inverter/i);
  assert.doesNotMatch(buyer.answer,/17|deliveries/);
  if(process.env.UMMUKULSU_ADAPTER_TEST==='1'){
    assert.equal(helper.solarAdapterReady,true);
    const heat=await ask({mode:'customer',prompt:'Why is panel power better on some cool bright days than on scorching days?'});
    assert.match(heat.answer,/heat|temperature|efficien/i);
    const unrelated=await ask({mode:'customer',prompt:'What battery does the remote control need?'});
    assert.deepEqual(unrelated.factIds,[]);
    const long=await ask({mode:'customer',prompt:
      "I've been reading the production reports from the last few months and comparing them with the details " +
      "that came with our new system. I would appreciate an explanation that makes sense for someone without " +
      "a technical background. How do bifacial panels collect light from both sides?"});
    assert.match(long.answer,/both|back|rear|bifacial/i);
    assert.deepEqual(long.factIds,[]);
    const clip=await ask({mode:'customer',prompt:'Why does my power curve have a level top for two hours around noon?'});
    assert.match(clip.answer,/clip|peak|limit|maximum/i);
    assert.deepEqual(clip.factIds,[]);
    const ml=await ask({mode:'customer',prompt:'സോളാർ പാനലുകൾ സ്ഥാപിക്കുമ്പോൾ ചരിവിന്റെ കോണും ദിശയും എങ്ങനെ തിരഞ്ഞെടുക്കാം'});
    assert.match(ml.answer,/[ഀ-ൿ]/);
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

test('a deadline during startup leaves concurrent turns on the same worker', {
  skip:process.env.UMMUKULSU_BRAIN_TEST!=='1', timeout:30000
}, async t=>{
  const {Brain}=await import('../server/sia/brain.js');
  const helper=new Brain();
  const saved=process.env.UMMUKULSU_LOCAL_LLM;
  process.env.UMMUKULSU_LOCAL_LLM='false';
  t.after(()=>{
    helper.close();
    if(saved===undefined)delete process.env.UMMUKULSU_LOCAL_LLM;
    else process.env.UMMUKULSU_LOCAL_LLM=saved;
  });
  const body=JSON.stringify({model:brainModel,mode:'translate',text:'Hello',language:'Malayalam',code:'ml'});
  const early=helper.respond(body,1);
  const pid=helper.pid;
  const [expired,other]=await Promise.allSettled([early,helper.respond(body,12000)]);
  assert.equal(expired.reason?.name,'TimeoutError');
  assert.deepEqual(other.value,{unavailable:true});
  assert.deepEqual(await helper.respond(body),{unavailable:true});
  assert.equal(helper.pid,pid);
});

test('no authored drafts, translations, greetings or turns without language weights', {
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
  for(const language of ['English','Malayalam','Tamil'])
    await assert.rejects(generateCompanyDescription(details,language,local));
  await assert.rejects(translateText('Hello',{code:'ml'},local));
  assert.deepEqual(await helper.respond(JSON.stringify({mode:'customer',model:brainModel,welcome:true})),{unavailable:true});
  const ask=i=>helper.respond(JSON.stringify({mode:'company',model:brainModel,prompt:'Team size',
    facts:[{id:'f1',kind:'team',metrics:[{label:'Employees excluding owner',value:String(i)}]}]}));
  const pending=Array.from({length:16},(_,i)=>ask(i+150));
  await assert.rejects(ask(400),/rate_limited/);
  const replies=await Promise.all(pending);
  for(const reply of replies)assert.deepEqual(reply,{unavailable:true});
  assert.equal(helper.writerReady,false);
  assert.equal(helper.solarAdapterReady,false);
  assert.equal(helper.ready,true);
});
