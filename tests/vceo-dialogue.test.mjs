import test from 'node:test';
import assert from 'node:assert/strict';
import {claimsWrite,directIntent,providerHistory,rosterDraft} from '../server/sia/dialogue.js';

const turn=(question, text='A reply', provider='cohere')=>({question,reply:{text,provider}});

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
    turn('old private message','old reply','openai'),
    turn('company only','company reply',null),
    turn('Name: Alex, Role: Manager, Shift: Day, alex@example.invalid'),
    turn('Can you add someone?','I’ll add them to your roster.'),
    ...Array.from({length:8},(_,i)=>turn('User '+i,'Reply '+i))
  ];
  const history=providerHistory(turns,'cohere');
  assert.equal(history.length,9);
  assert.match(history[0].answer,/did not change/);
  assert.equal(history.at(-1).answer,'Reply 7');
  assert.doesNotMatch(JSON.stringify(history),/private|company only|example.invalid|your roster/);
  assert.equal(claimsWrite('No employee has been added.'),false);
  assert.equal(claimsWrite('I can create a draft for your review.'),false);
  assert.equal(claimsWrite('Alex added to roster: Manager, day shift.'),true);
});
