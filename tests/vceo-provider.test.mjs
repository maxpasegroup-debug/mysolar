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
  test(adapter+' writes one bounded, editable listing paragraph',async t=>{
    const facts={name:'Example Energy',businessType:'Solar installer',district:'Ernakulam',services:[],serviceAreas:[]};
    let output={description:'Example Energy\ninstalls solar panels.'};
    t.mock.method(globalThis,'fetch',async(url,options)=>{
      const {messages}=JSON.parse(options.body);
      assert.equal(url,vendor.url);
      assert.equal(messages.length,2);
      assert.deepEqual(JSON.parse(messages[1].content),facts);
      assert.match(messages[0].content,/English/);
      return Response.json(vendor.envelope(JSON.stringify(output)));
    });
    const generate=()=>generateCompanyDescription(facts,'English',config);
    const description=await generate();
    assert.equal(description.length,300);
    assert.ok(description.startsWith('Example Energy installs solar panels. '));
    for(output of [{description:''},{description:'A'.repeat(501)},{description:'<script>bad</script>'},
      {description:'www.example.invalid'},{description:'Example',action:'send'},{translation:'Wrong field'}]){
      await assert.rejects(generate(),/invalid_completion/);
    }
  });
  test(adapter+' can suggest a review but cannot supply a target outside the prompt, a route or a confirmation',async t=>{
    const request={...context,prompt:'Please put Call Mira on my plate',chat:{workspaceActions:true}};
    const valid={resource:'tasks',operation:'create',target:'Call Mira'};
    let workspaceAction=valid;
    t.mock.method(globalThis,'fetch',async()=>Response.json(vendor.envelope(JSON.stringify({
      answer:'I saved it.',factIds:[],questionIds:[],workspaceAction
    }))));
    const reply=await selectEvidence(request,true,config);
    assert.equal(reply.suggestion.value,'Call Mira');
    assert.equal(reply.answer,undefined);
    for(const invalid of [{target:'Somebody else'},{operation:'adjustment'},{resource:'../auth'},
      {operation:'send'},{path:'/anything'},{confirm:true},{target:5}]){
      workspaceAction={...valid,...invalid};
      assert.equal((await selectEvidence(request,true,config)).failure,'invalid_selection');
    }
    workspaceAction=valid;
    assert.equal((await selectEvidence({...request,chat:{setup:true}},true,config)).failure,'invalid_selection');
  });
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

  test(adapter+' requests conversational answers only for voice turns',async t=>{
    const systems=[];
    t.mock.method(globalThis,'fetch',async (url,options)=>{
      const request=JSON.parse(options.body);
      systems.push(request.messages[0].content);
      return Response.json(vendor.envelope(JSON.stringify({...ids,answer:'Your tasks are ready.'})));
    });
    for (const voiceMode of [false,true])
      await selectEvidence({...context,chat:{setup:false,history:[],voiceMode}},true,config);
    assert.doesNotMatch(systems[0],/live voice conversation/);
    assert.match(systems[0],/Stay within MY SOLAR/);
    assert.match(systems[0],/decline unrelated requests/);
    assert.match(systems[0],/language of the latest question/);
    assert.ok(systems[1].startsWith(systems[0]));
    assert.match(systems[1],/one or two short sentences/);
  });

  test(adapter+' discards programming output even for an apparently ordinary follow-up',async t=>{
    const replies = [
      {answer:'Here is an example.\n```python\nprint(5 + 7)\n```'},
      {answer:'def add_numbers(a,b):\n    return a+b'},
      {answer:'Your quotes are ready.',followUp:'console.log(42)'}
    ];
    t.mock.method(globalThis,'fetch',async()=>Response.json(vendor.envelope(JSON.stringify({...ids,...replies.shift()}))));
    while (replies.length) {
      const result=await selectEvidence({...context,chat:{setup:false,history:[]}},true,config);
      assert.equal(result.mode,'rules');
      assert.equal(result.coding,true);
      assert.equal(result.answer,undefined);
      assert.equal(result.followUp,undefined);
    }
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
