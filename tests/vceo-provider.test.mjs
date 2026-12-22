import {sharedBrain} from '../server/sia/brain.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {providerSettings} from '../server/sia/config.js';
import {generateCompanyDescription, selectEvidence} from '../server/sia/provider.js';
import {fitDescription} from '../server/sia/description-length.js';

test('company descriptions fit 300 characters without cutting a sentence or padding with spaces',()=>{
  const opening='MAXPASE is a solar distributor located in Kozhikode.';
  const example=fitDescription(opening,'English');
  assert.equal(example.length,300);
  assert.ok(example.startsWith(opening+' '));
  assert.equal(fitDescription(example,'English'),example);
  assert.equal(fitDescription(example+' Extra sentence.','English'),example);
  for(const language of ['English','Malayalam','Tamil']){
    for(let length=20;length<=210;length++){
      const start='A'.repeat(length-1)+'.';
      const result=fitDescription(start,language);
      assert.equal(result.length,300);
      assert.ok(result.startsWith(start+' '));
      assert.doesNotMatch(result,/\s{2,}|\s$/u);
      assert.match(result,/\.$/u);
    }
  }
});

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
  assert.equal((await generateCompanyDescription(details,'English',config)).length,300);
  for(reply of [null,{description:'Another company'},{description:'Sun Energy <script>'},{description:'Sun Energy',action:'publish'}])
    await assert.rejects(()=>generateCompanyDescription(details,'English',config));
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
