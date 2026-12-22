import test from 'node:test';
import assert from 'node:assert/strict';
import {claimsWrite,directIntent,providerHistory,rosterDraft} from '../server/sia/dialogue.js';
import {assistantReply,assistantTopic,codingReply,codingRequest,containsProgram} from '../shared/vceo-scope.js';
import {customerReply,visitorReply} from '../client/components/ui/customer-assistant.js';
import {conversationReply} from '../shared/assistant-conversation.js';

const turn=(question, text='A reply', provider='ummukulsu')=>({question,reply:{text,provider}});

test('language and conversational questions are distinct from product, name and business requests',async()=>{
  for (const text of ['can you  speak in chinese','Ummu, can u speak Mandarin?', '你会说中文吗？', 'Switch to Chinese please']) {
    const result=directIntent(text,[]);
    assert.equal(result.language,'zh',text);
    assert.match(result.text,/中文/u);
  }
  for (const text of ['Chinese solar panels','Can you speak in my name?', 'Who is my Chinese customer?',
    'What languages do you speak about my team?', 'Can you change the order?', 'In Malayalam','I speak Mandarin'])
    assert.equal(conversationReply(text),null,text);
  for (const prompt of ['What languages do you speak?', 'How’s your day?', 'Hey Ummu, can we chat?', 'Are you there?',
    'How old are you?', 'Where are you from?', 'Can you hear me?', 'Nice to meet you!']) {
    assert.equal(directIntent(prompt,[]).kind,'conversation',prompt);
  }
  for (const ask of [customerReply,visitorReply]) {
    const api=()=>assert.fail('small talk must not access company data');
    const previous=await ask({prompt:'Can you speak in Chinese?',api});
    assert.match(previous.text,/中文/u);
    assert.match((await ask({prompt:'How are you?',previous,api})).text,/很好/u);
    assert.match((await ask({prompt:'What about Malayalam?',previous,api})).text,/മലയാളത്തിൽ/u);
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
  assert.match(assistantReply('codingReason','why?','ml').text,/പ്രോഗ്രാമിങ്/u);
  assert.match(assistantReply('purpose','നിന്നെ എന്തിനാ പരിശീലിപ്പിച്ചത്?').text,/ക്വട്ടേഷ/u);
});

test('customer and visitor questions about Ummukulsu stay conversational without record access',async()=>{
  for(const ask of [customerReply,visitorReply]){
    const api=()=>assert.fail('personal questions should not read records');
    let previous;
    for(const [prompt,subject] of [['write python code','coding'],['why?','codingReason'],
      ['why the developer trained you','purpose'],['like what?', 'example'],['what can you do?', 'abilities']]){
      const result=await ask({prompt,previous,api,localBrain:true});
      assert.equal(result.subject,subject);
      assert.notEqual(result.text,previous?.text);
      assert.doesNotMatch(result.text,/employees|permission|database|on device|business records/i);
      previous=result;
    }
    const next=await ask({prompt:'How do I get a quote?',previous,api});
    assert.ok(next.options.length);
    assert.equal(next.subject,undefined);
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
  assert.match(codingReply('എനിക്ക് പൈത്തൺ കോഡ് വേണം').text,/മൈ സോളാറിൽ/u);
  assert.match(codingReply('Python code','ml').text,/മൈ സോളാറിൽ/u);
  const turns = [turn('Python code please'),turn('Continue', 'def add(a,b): return a+b'),turn('Sales report')];
  assert.deepEqual(providerHistory(turns,'ummukulsu'),[{question:'Sales report',answer:'A reply'}]);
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
  assert.equal(history.length,9);
  assert.match(history[0].answer,/did not change/);
  assert.equal(history.at(-1).answer,'Reply 7');
  assert.doesNotMatch(JSON.stringify(history),/private|company only|example.invalid|your roster/);
  assert.equal(claimsWrite('No employee has been added.'),false);
  assert.equal(claimsWrite('I can create a draft for your review.'),false);
  assert.equal(claimsWrite('Alex added to roster: Manager, day shift.'),true);
});
