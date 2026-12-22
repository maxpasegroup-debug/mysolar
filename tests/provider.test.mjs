import test from 'node:test';
import assert from 'node:assert/strict';
import {providerSettings} from '../server/sia/config.js';
import {sharedBrain} from '../server/sia/brain.js';
import {selectEvidence} from '../server/sia/provider.js';

const config=providerSettings({SIA_PROVIDER:'ummukulsu'});
const context={prompt:'Compare',facts:[{id:'f1',text:'Panel',href:'/private',label:'internal'}],
  questions:[{id:'q1',text:'Warranty?'}]};

test('evidence selection can only return scoped IDs, never links, record mutations or SQL',async t=>{
  let reply;
  const valid={factIds:['f1'],questionIds:['q1']};
  t.mock.method(sharedBrain,'respond',async body=>{
    const input=JSON.parse(body);
    assert.equal(input.mode,'select');
    assert.doesNotMatch(body,/private|internal/);
    return reply;
  });
  reply=valid;
  const result=await selectEvidence(context,true,config);
  assert.deepEqual(result.factIds,valid.factIds);
  assert.deepEqual(result.questionIds,valid.questionIds);
  for(const change of [{sql:'select'},{action:'delete'},{factIds:['unknown']},{questionIds:['q2']},
    {factIds:[]},{questionIds:['q1','q1']},{answer:'invented'}]){
    reply={...valid,...change};
    assert.equal((await selectEvidence(context,true,config)).mode,'rules');
  }
});

test('timeouts and oversized data fail closed without leaking private errors',async t=>{
  const send=t.mock.method(sharedBrain,'respond',async()=>{throw new DOMException('private marker','TimeoutError');});
  const timeout=await selectEvidence(context,true,config);
  assert.equal(timeout.event,'provider_timeout');
  assert.doesNotMatch(JSON.stringify(timeout),/private marker/);
  const result=await selectEvidence({...context,prompt:'a'.repeat(66000)},true,config);
  assert.equal(result.failure,'provider_input_limit');
  assert.equal(send.mock.callCount(),1);
});
