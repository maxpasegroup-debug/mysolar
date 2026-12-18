import test from 'node:test';
import assert from 'node:assert/strict';
import {providerSettings} from '../server/sia/config.js';
import {selectEvidence} from '../server/sia/provider.js';

const context = {prompt:'Company summary', facts:[{id:'f1',text:'Two open tasks',label:'Tasks',href:'/private-link'}], questions:[]};
const ids = {factIds:['f1'], questionIds:[]};
const vendors = {
  cohere: {url:'https://api.cohere.com/v2/chat', envelope:text => ({
    finish_reason:'COMPLETE', message:{content:[{type:'text',text}]}, usage:{tokens:{input_tokens:12,output_tokens:6}}
  })},
  openai: {url:'https://api.openai.com/v1/chat/completions', envelope:text => ({
    choices:[{finish_reason:'stop',message:{content:text}}], usage:{prompt_tokens:12,completion_tokens:6}
  })}
};
for (const [adapter,vendor] of Object.entries(vendors)) {
  const config = {...providerSettings({SIA_PROVIDER:adapter, SIA_PROVIDER_URL:'https://wrong.invalid', SIA_MODEL:'fixture',
    COHERE_API_KEY:'fixture-cohere', OPENAI_API_KEY:'fixture-openai'}),timeout:1000};
  test(adapter+' translates the evidence contract without exposing source links', async t => {
    const mock = t.mock.method(globalThis,'fetch',async (url,options) => {
      assert.equal(url,vendor.url);
      assert.equal(options.redirect,'error');
      assert.equal(options.headers.Authorization,'Bearer fixture-'+adapter);
      const body = JSON.parse(options.body);
      assert.equal(body.model,'fixture');
      assert.equal(body.response_format.type,'json_object');
      assert.equal(body.messages[0].role,'system');
      assert.equal(JSON.parse(body.messages[1].content).facts[0].href,undefined);
      assert.equal(body.max_tokens ?? body.max_completion_tokens,600);
      return Response.json(vendor.envelope(JSON.stringify(ids)));
    });
    assert.equal((await selectEvidence(context,false,config)).mode,'rules');
    assert.equal(mock.mock.callCount(),0);
    const result = await selectEvidence(context,true,config);
    assert.equal(result.mode,'ai_selection');
    assert.deepEqual(result.factIds,['f1']);
    assert.deepEqual(result.usage,{input_tokens:12,output_tokens:6});
    assert.equal(mock.mock.callCount(),1);
  });
  test(adapter+' safely handles invalid selection, incomplete result and service failure',async t => {
    const partial = vendor.envelope(JSON.stringify(ids));
    if (adapter === 'cohere') partial.finish_reason = 'MAX_TOKENS';
    else partial.choices[0].finish_reason = 'length';
    const responses = [
      Response.json(vendor.envelope(JSON.stringify({...ids,factIds:['unknown']}))),
      Response.json(vendor.envelope(JSON.stringify({...ids,usage:{input_tokens:1,output_tokens:1}}))),
      Response.json(partial), new Response(null,{status:429})
    ];
    const mock = t.mock.method(globalThis,'fetch',async () => responses.shift());
    for (let i=0;i<4;i++) assert.equal((await selectEvidence(context,true,config)).event,'provider_failed');
    assert.equal(mock.mock.callCount(),4);
  });

  test(adapter+' keeps complete recent turns and the current request within the byte limit',async t=>{
    const history=Array.from({length:12},(_,i)=>({question:i+' മലയാളം'.repeat(100),answer:'മലയാളം'.repeat(200)}));
    let sent;
    t.mock.method(globalThis,'fetch',async (_url,options)=>{
      sent=options.body;
      return Response.json(vendor.envelope(JSON.stringify({...ids,answer:'Let’s continue.'})));
    });
    const result=await selectEvidence({...context,chat:{setup:false,history}},true,config);
    assert.equal(result.answer,'Let’s continue.');
    assert.ok(Buffer.byteLength(sent)<=65536);
    const {messages}=JSON.parse(sent);
    assert.equal(messages[0].role,'system');
    assert.equal(JSON.parse(messages.at(-1).content).prompt,context.prompt);
    const earlier=messages.slice(1,-1);
    assert.ok(earlier.length>0 && earlier.length<24);
    assert.equal(earlier.length%2,0);
    for (const [i,message] of earlier.entries()) assert.equal(message.role,i%2?'assistant':'user');
    assert.equal(JSON.parse(earlier.at(-2).content).prompt,history.at(-1).question);
    assert.equal(JSON.parse(earlier.at(-1).content).answer,history.at(-1).answer);
  });

  test(adapter+' chat permits natural replies and checks quoted numbers against cited records',async t=>{
    const conversation = {...context,chat:{setup:false,history:[]},facts:[
      {id:'f1',text:'Outstanding: INR 120000.00',label:'Invoices'},
      {id:'f2',text:'Collected: INR 2500.20',label:'Collections'}
    ]};
    const answers = [
      {...ids,answer:'You have ₹1,20,000 outstanding.',followUp:'Show invoices'},
      {...ids,answer:'You have ₹2,500.20 outstanding.'},
      {...ids,answer:'You have ₹120,000.01 outstanding.'},
      {...ids,answer:'I made a transfer.',actions:[{kind:'transfer'}]},
      {...ids,answer:'See https://example.invalid'},
      {...ids,answer:'Hello! How can I help?',factIds:[]}
    ];
    t.mock.method(globalThis,'fetch',async()=>Response.json(vendor.envelope(JSON.stringify(answers.shift()))));
    const ask=()=>selectEvidence(conversation,true,config);
    assert.equal((await ask()).followUp,'Show invoices');
    for(let i=0;i<2;i++){
      const result=await ask();
      assert.equal(result.event,'unverified_figure');
      assert.equal(result.answer,undefined);
    }
    assert.equal((await ask()).event,'provider_failed');
    assert.equal((await ask()).event,'provider_failed');
    assert.equal((await ask()).answer,'Hello! How can I help?');
  });
}
test('provider selection requires its own credential and explicit model', async t => {
  const mock = t.mock.method(globalThis,'fetch',() => { throw new Error('Unexpected call'); });
  for (const env of [{COHERE_API_KEY:'fixture'}, {SIA_PROVIDER:'cohere',SIA_MODEL:'fixture',OPENAI_API_KEY:'fixture'},
    {SIA_PROVIDER:'openai',OPENAI_API_KEY:'fixture'}]) {
    assert.equal((await selectEvidence(context,true,providerSettings(env))).event,'provider_unavailable');
  }
  assert.equal(mock.mock.callCount(),0);
});
