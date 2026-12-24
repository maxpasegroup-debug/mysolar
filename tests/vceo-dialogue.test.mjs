import test from 'node:test';
import assert from 'node:assert/strict';
import {claimsWrite,directIntent,providerHistory,rosterDraft} from '../server/sia/dialogue.js';
import {socialIntent} from '../shared/social.js';
import {assistantTopic,codingRequest,containsProgram} from '../shared/vceo-scope.js';
import {customerReply,visitorReply} from '../client/components/ui/customer-assistant.js';
import {requestedLanguage} from '../shared/voice-language.js';

const turn=(question, text='A reply', provider='ummukulsu')=>({question,reply:{text,provider}});

test('informal questions retain their subject without treating earlier model claims as evidence',()=>{
  assert.equal(socialIntent('halo'),'hello');
  assert.equal(socialIntent('Helo ummu how are you'),'wellbeing');
  const topic=directIntent('who developed you',[]);
  assert.equal(directIntent('for why',[{...turn('who developed you'),topic}]).subject,'purpose');
  assert.equal(directIntent('for why',[turn('where is my order?')]),null);
  for (const [prompt,subject] of [
    ['why developed u','purpose'],
    ['what are knowledg u have about solar','solarKnowledge'],
    ['where from u talking with me','location'],
    ['what are the restrictions of you','limits'],
    ['i think u talking with me in predefined datas its true','generation'],
    ['so u not talking with me with you trained intelligence ?','generation'],
    ['why are you sayed "yes iam talking with you in predefined data"','correction'],
  ]) assert.deepEqual(directIntent(prompt,[turn('halo')]),{kind:'assistant',subject},prompt);
  assert.equal(assistantTopic('are my quotes predefined templates?'),null);
});

test('only related follow-ups inherit setup and a new subject ends the guided conversation',()=>{
  const request='without a modal gather information from me';
  const previous={...turn('show my setup'),topic:{kind:'setup'}};
  assert.equal(directIntent(request,[previous]).goal,'guide');
  assert.equal(directIntent('why are you not completing it?',[previous]).goal,'blockers');
  assert.equal(directIntent('why is it still pending?',[previous]).goal,'blockers');
  for(const prompt of ['why is my invoice pending?','is my order completed?','check my leads','help me set up autopilot'])
    assert.notEqual(directIntent(prompt,[previous])?.kind,'setup');
  assert.notEqual(directIntent(request,[previous,turn('how do panels work?')])?.kind,'setup');
});

test('dashboard questions retain the setup subject only until the owner changes topics',()=>{
  const history=[];
  for (const [prompt,expected] of [
    ['what  is  my company setup status  ?', {kind:'setup'}],
    ['what  is my profile  setup  status', {kind:'setup',goal:'profile'}],
    ['which one need  to  complete  first', {kind:'setup',goal:'priority'}],
    ['i mean  the profile  setup or  company setup', {kind:'setup',goal:'priority'}],
    ['how many tabs  have  this  dashboard, and  list  its names', {kind:'navigation',scope:'dashboard'}],
    ['list their names', {kind:'navigation',scope:'dashboard'}],
    ['which tools are in V-CEO?', {kind:'navigation',scope:'tools'}],
    ['how many?', {kind:'navigation',scope:'tools'}]
  ]) {
    const topic=directIntent(prompt,history);
    assert.deepEqual(topic,expected,prompt);
    history.push({...turn(prompt),topic});
  }
  assert.notEqual(directIntent('which one to complete first?',history)?.kind,'setup');
  assert.notEqual(directIntent('which solar panel should I buy first?',history.slice(0,2))?.kind,'setup');
  assert.deepEqual(directIntent('Ummu, list the tabs in my dashboard',[]),{kind:'navigation',scope:'dashboard'});
  assert.notEqual(directIntent('Is my customer profile setup complete?',[])?.kind,'setup');
  assert.deepEqual(directIntent('is my public profile saved?',[]),{kind:'setup',goal:'identity'});
  assert.deepEqual(directIntent('edit my company profile',[]),{kind:'setup',change:'profile'});
  assert.deepEqual(directIntent('is it done?',history.slice(0,2)),{kind:'setup',goal:'profile'});
});

test('language switches are tagged without writing replies or mistaking products for preferences',()=>{
  for (const prompt of ['can you  speak in chinese','Ummu, can u speak Mandarin?', '你会说中文吗？', 'Switch to Chinese please']) {
    assert.deepEqual(directIntent(prompt,[]),{kind:'conversation',subject:'languages',language:'zh'},prompt);
  }
  for (const text of ['Chinese solar panels','Can you speak in my name?', 'Who is my Chinese customer?',
    'What languages do you speak about my team?', 'Can you change the order?', 'In Malayalam','I speak Mandarin'])
    assert.equal(requestedLanguage(text),undefined,text);
  assert.notEqual(directIntent('What languages do you speak about my team?',[])?.subject,'languages');
  const topic=directIntent('What languages do you speak?',[]);
  assert.deepEqual(topic,{kind:'assistant',subject:'languages'});
  assert.deepEqual(directIntent('What about Malayalam?',[{...turn('What languages do you speak?'),topic}]),
    {kind:'conversation',subject:'languages',language:'ml'});
  for(const prompt of ['How’s your day?', 'Hey Ummu, can we chat?', 'Are you there?',
    'How old are you?', 'Where are you from?', 'Can you hear me?', 'Nice to meet you!'])
    assert.equal(directIntent(prompt,[]),null,prompt);
});

test('social tags identify whole statements without hiding business commands',()=>{
  for (const prompt of ['hi ummu , how are u ?', 'hii ummu how are you ?', 'Hi,Ummukulsu! How r u?',
    'hey how are you', 'Ummu, how’s your day going?', 'How are you doing today, Ummukulusu?', 'hello 👋 hru']) {
    assert.equal(socialIntent(prompt),'wellbeing',prompt);
  }
  for (const prompt of ['Hi Ummu, how are my leads?', 'How are you tracking orders?',
    'Hello, show company setup', 'I’m good, show sales', 'Thanks, approve the order',
    'Hi ummu can you speak Malayalam?', 'How are you? <fake>', 'hello\nshow me my team', 'sales are fine and you?'])
    assert.equal(socialIntent(prompt),null,prompt);
  assert.equal(directIntent('Hi Ummu, show my leads',[]).resource,'leads');
  assert.equal(socialIntent("I'm great, how about you?"),'reciprocal');
  assert.equal(socialIntent('how are you?', 'zh'),null);
  for (const [prompt,topic] of [['thanks','thanks'],['Hi Ummu','hello'],['are you there','present'],
    ['I’m good, thanks','positive'],['I’m tired','low'],['bye','farewell'],['how r u','wellbeing']]) {
    assert.equal(socialIntent(prompt),topic);
  }
});

test('short follow-ups refer only to the last topic and never replace business questions',()=>{
  const previous=turn('Can you write Python code?', 'A local reply', null);
  for (const q of ["why u  can't  write  codes", "Why can’t you code?",'why not?', 'Then why?', 'എന്തുകൊണ്ട്?']) {
    assert.deepEqual(directIntent(q,[previous]),{kind:'assistant',subject:'codingReason'},q);
  }
  assert.equal(directIntent('why?',[]),null);
  assert.equal(directIntent('why?',[previous,turn('Explain solar panels')]),null);
  for(const q of ['Why is my order delayed?', 'Show my discount codes','What is an inverter error code?',
    'What can you do about my overdue payments?', 'Why did the order I created get cancelled?', 'Write a sales script']) {
    assert.equal(assistantTopic(q,'coding'),null,q);
  }
  assert.equal(assistantTopic('who trained you?'),'creator');
  assert.equal(assistantTopic('Why the developer trained you?'),'purpose');
  assert.equal(assistantTopic('How were you trained?'),'training');
  assert.equal(assistantTopic('what can u do then?'),'abilities');
  assert.equal(assistantTopic('Are you a real person?'),'human');
  assert.equal(assistantTopic('നിന്നെ എന്തിനാ പരിശീലിപ്പിച്ചത്?'),'purpose');
});

test('customer and visitor follow-ups use generated replies without company access or repeating model prose',async()=>{
  for(const ask of [customerReply,visitorReply]){
    let previous;
    for(const prompt of ['Hi ummu how are you?', 'Can you speak in Chinese?', 'How are you?', 'write python code',
      'why?', 'why the developer trained you', 'like what?', 'what can you do?', 'How do I get a quote?']){
      const calls=[];
      const answer=crypto.randomUUID();
      const api=async (path,method,body)=>{
        calls.push({path,method,body});
        return {answer};
      };
      const result=await ask({prompt,previous,api});
      assert.equal(calls.length,1,prompt);
      const [{path,method,body}]=calls;
      assert.equal(path,ask===customerReply?'/customer/sia/messages':'/public/assistant');
      assert.equal(method,'POST');
      if(ask===customerReply){
        assert.equal(body.tool,'categories');
        assert.deepEqual(body.input,{});
        assert.equal(body.useProvider,true);
      }
      assert.equal(body.prompt,prompt);
      assert.equal(body.previous,previous?.prompt);
      if(previous)assert.equal(JSON.stringify(body).includes(previous.text),false);
      assert.equal(result.text,answer);
      assert.ok(result.options.length);
      previous=result;
    }
    await assert.rejects(ask({prompt:'Hello',api:async()=>({facts:[]})}),/missing_answer/);
  }
});

test('coding requests stay local while MY SOLAR codes and sales scripts remain available',()=>{
  for (const question of [
    'i need  a python code for  adding two numbers','Write a program to add two numbers.',
    'Debug my JavaScript function','Write a Python script for solar quotes',
    'രണ്ട് സംഖ്യകൾ കൂട്ടാൻ പൈത്തൺ കോഡ് തരാമോ?', 'ഒരു പ്രോഗ്രാം എഴുതൂ',
    'पायथन कोड लिखो', 'Can you fix this?\ndef add_numbers(a,b):\n    return a+b'
  ]) assert.deepEqual(directIntent(question,[]),{kind:'coding'},question);
  for (const question of [
    'Find my postal code', 'Where is the order code?', 'I need a code for my account',
    'Write a sales script for a new solar customer', 'What is the employee code of conduct?',
    'Select a customer from the list', 'സോളാർ ഓർഡറിന്റെ കോഡ് എന്താണ്?'
  ]) assert.equal(codingRequest(question),false,question);
  assert.equal(containsProgram('Select an order from the menu.'),false);
  assert.deepEqual(directIntent('എനിക്ക് പൈത്തൺ കോഡ് വേണം',[],null,'ml'),{kind:'coding'});
  const turns = [turn('Python code please'),turn('Continue', 'def add(a,b): return a+b'),turn('Sales report')];
  assert.deepEqual(providerHistory(turns,'ummukulsu'),[{question:'Sales report'}]);
});

test('recalls a named employee draft after a topic change without echoing contact details',()=>{
  const question='alex , manager , dayshift, 00000000, alex@example.invalid, internal note';
  const draft={name:'alex',role:'manager',shift:'dayshift'};
  assert.deepEqual(rosterDraft(question),draft);
  const turns=[turn(question,'Alex added to roster: Manager, Day Shift.'),turn('How many employees available now?')];
  assert.deepEqual(directIntent('then who is  alex?',turns),{kind:'person',draft,correct:true});
  turns.push(turn('Name: Priya, Role: Engineer, Shift: night'));
  assert.equal(directIntent('what is her shift?',turns).draft.name,'Priya');
  turns.push(turn('Tell me about Alex'));
  assert.equal(directIntent('what was his role?',turns).draft.name,'alex');
  turns.push(turn('What about Alex and Priya?'));
  assert.equal(directIntent('what was their role?',turns).kind,'clarify');
  assert.equal(directIntent('Who is he?',[]),null);
  assert.equal(directIntent('What should I do to improve customer status?',[]),null);
  assert.equal(directIntent('Please create an employee onboarding checklist',[]),null);
  assert.equal(directIntent('Please add an employee',[]).kind,'add');
  assert.equal(directIntent('Who is Alex?',[turn('I met Alex at work')]),null);
});

test('chat context excludes other providers, local data and unverified past actions',()=>{
  const turns=[
    turn('old private message','old reply','unsupported'),
    turn('company only','company reply',null),
    turn('Name: Alex, Role: Manager, Shift: Day, alex@example.invalid'),
    turn('Can you add someone?','I’ll add them to your roster.'),
    ...Array.from({length:8},(_,i)=>turn('User '+i,'Reply '+i))
  ];
  const history=providerHistory(turns,'ummukulsu');
  assert.deepEqual(history,Array.from({length:8},(_,i)=>({question:'User '+i})));
  assert.doesNotMatch(JSON.stringify(history),/private|company only|example.invalid|your roster/);
  assert.equal(claimsWrite('No employee has been added.'),false);
  assert.equal(claimsWrite('I can create a draft for your review.'),false);
  assert.equal(claimsWrite('Alex added to roster: Manager, day shift.'),true);
});

test('only scoped questions and missing operand tags survive in the model history',()=>{
  const turns=[
    {...turn('Customer details'),topic:{kind:'customers'}},
    {question:'lookup',reply:{provider:'ummukulsu',text:'name',match:{id:'private'}}},
    {question:'review',reply:{provider:'ummukulsu',text:'record',review:{}}},
    turn('The password is sensitive'),
    turn('Call 9876543210'),
    turn('Email customer@example.invalid'),
    turn('How are you?'),
    {...turn('How many panels for 5 kW?','Any generated question'),topic:{kind:'calculation',missing:'panel'}}
  ];
  assert.deepEqual(providerHistory(turns,'ummukulsu'),[
    {question:'How are you?'},{question:'How many panels for 5 kW?',missing:'panel'}
  ]);
});
