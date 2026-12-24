import {sharedBrain} from '../server/sia/brain.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {providerSettings} from '../server/sia/config.js';
import {generateCompanyDescription, selectEvidence} from '../server/sia/provider.js';
const config=providerSettings({SIA_PROVIDER:'ummukulsu'});
const context={prompt:'Current overview',facts:[
  {id:'f1',label:'Owner dashboard team totals',text:'Active employees excluding the owner: 2.',href:'/private'}
],questions:[],chat:{history:[],workspaceActions:true}};

test('only approved listing fields are formatted as one local, editable paragraph',async t=>{
  const details={name:'Sun Energy',businessType:'Solar dealer',district:'Ernakulam',services:[],serviceAreas:[]};
  let reply;
  t.mock.method(sharedBrain,'respond',async body=>{
    assert.deepEqual(JSON.parse(body),{mode:'description',model:config.model,details,language:'English'});
    return reply;
  });
  reply={description:'Sun Energy is a solar dealer in Ernakulam.'};
  assert.equal(await generateCompanyDescription(details,'English',config),reply.description);
  for(reply of [null,{description:'Another company'},{description:'Sun Energy <script>'},
    {description:'Sun Energy'},{description:'Sun EnergyPlus installs panels.'},{description:'Sun Energy supplies equipment.',action:'publish'}])
    await assert.rejects(()=>generateCompanyDescription(details,'English',config));
});

test('listing drafts send only public fields and a sample of the validated service areas',async t=>{
  const areas=Array.from({length:140},(_,i)=>'Town '+i);
  const details={name:'Sun Energy',businessType:'Solar dealer',district:'Ernakulam',services:['Solar panels']};
  t.mock.method(sharedBrain,'respond',async body=>{
    assert.deepEqual(JSON.parse(body).details,{...details,serviceAreas:areas.slice(0,3)});
    return {description:'Sun Energy (Ernakulam) sells solar equipment.'};
  });
  await generateCompanyDescription({...details,serviceAreas:areas,address:'Private street'},'English',config);
  assert.equal(areas.length,140);
});

test('private record bodies, prior answers and operation proposals stay out of generation',async t=>{
  const turns=Array.from({length:20},(_,i)=>({question:'Topic '+i,answer:'private answer'}));
  let reply;
  t.mock.method(sharedBrain,'respond',async body=>{
    assert.doesNotMatch(body,/private|workspaceActions/);
    assert.deepEqual(JSON.parse(body).history,turns.slice(-6).map(x=>x.question));
    return reply;
  });
  const ask=()=>selectEvidence({...context,chat:{history:turns}},true,config);
  const valid={answer:'Team size 2',factIds:['f1'],questionIds:[]};
  reply=valid;
  assert.equal((await ask()).mode,'ai_selection');
  for (const extra of [{workspaceAction:{resource:'tasks',operation:'read',target:'Call'}},{answer:'I sent a message.'},
    {answer:'Team size 3'},{answer:'<a>bad</a>'},{answer:'https://invalid.invalid'}, {answer:'a'.repeat(4001)},
    {answer:' '},{answer:'```python\nprint(23)\n```'},{factIds:['f1','f1']},{usage:{input_tokens:10}}]){
    reply={...valid,...extra};
    assert.equal((await ask()).mode,'rules');
  }
});

test('unknown adapters, endpoints and missing consent cannot activate inference',async t=>{
  const send=t.mock.method(sharedBrain,'respond',()=>assert.fail('Unexpected model call'));
  for (const selection of [providerSettings({}),providerSettings({SIA_PROVIDER:'other'}),{...config,endpoint:'https://invalid.invalid'}])
    assert.equal((await selectEvidence(context,true,selection)).mode,'rules');
  assert.equal((await selectEvidence(context,false,config)).mode,'rules');
  assert.equal(send.mock.callCount(),0);
});
