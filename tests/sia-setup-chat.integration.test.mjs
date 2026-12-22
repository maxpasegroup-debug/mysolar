import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Setup chat saves text and voice turns for the verified owner and isolates operational history', {
  skip:!process.env.TEST_DATABASE_URL
}, async t=>{
  const app=await isolatedApp(t);
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_VOICE_ENABLED:'true',
    SIA_REQUESTS_PER_MINUTE:'30'});
  await app.start();
  const base='/companies/current/setup/sia';
  const active='/companies/current/sia';
  const owner=app.client();
  await owner.register('setup-history');
  const company=await owner.createCompany('setup-history');
  const stage=lifecycle=>app.db.query('UPDATE companies SET lifecycle=$1 WHERE id=$2',[lifecycle,company]);
  await stage('pending_review');
  await app.db.query('UPDATE users SET email_verified_at=NULL WHERE id=$1',[owner.user.id]);
  assert.equal((await owner.request(base+'/status')).status,403);
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  const status=await owner.request(base+'/status');
  assert.equal(status.status,200);
  assert.equal(status.data.savedChats,true);
  assert.equal(status.data.voiceReplies,true);
  assert.ok(status.data.voiceLanguages.includes('ml'));
  assert.deepEqual(status.data.tools,[]);
  assert.equal(status.data.canPropose,false);
  assert.equal((await owner.request(base+'/speech/pauses')).status,200);
  const id=randomUUID();
  const send=(prompt,fields={})=>owner.request(base+'/messages','POST',{
    requestId:randomUUID(),conversationId:id,prompt,tool:'setup',input:{},useProvider:false,...fields
  });
  const first=await send('What is my current account setup status?',{requestId:id});
  assert.equal(first.status,200);
  assert.match(first.data.reply.text,/awaiting review/);
  const second=await send('Add team member',{voiceMode:true,voiceLanguage:'en'});
  assert.equal(second.data.reply.review.resource,'employees');
  assert.equal(second.data.reply.review.companyId,company);
  const latest=await owner.request(base+'/history/chats/latest');
  assert.equal(latest.data.id,id);
  assert.deepEqual(latest.data.turns.map(t=>t.reply),[first.data.reply,second.data.reply]);
  assert.equal((await owner.request(base+'/history/chats?search=status')).data.items[0].turns,2);
  assert.equal((await send('Show orders',{tool:'business'})).status,400);
  assert.equal((await send('Show orders',{useProvider:true,expectedProvider:'unsupported'})).status,400);
  assert.equal((await send('Show orders',{pageRecord:{resource:'orders',id:randomUUID()}})).status,400);
  const restricted=await send('List overdue tasks');
  assert.match(restricted.data.reply.text,/awaiting review/);
  assert.equal(restricted.data.reply.match,undefined);
  assert.match((await send('Plan my first sales week')).data.reply.text,/Monday/);
  assert.match((await send('How do I set up my dashboard?')).data.reply.text,/service areas/);
  assert.match((await send('Write me a Python script')).data.reply.text,/MY SOLAR/);
  assert.match((await send('Hello')).data.reply.text,/Ummukulsu/);
  const stranger=app.client();
  await stranger.register('other-setup-owner');
  const otherCompany=await stranger.createCompany('other-setup-owner');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[stranger.user.id]);
  await app.db.query("UPDATE companies SET lifecycle='onboarding' WHERE id=$1",[otherCompany]);
  const path='/history/chats/'+id;
  const remove={confirm:true,conversationId:id};
  assert.equal((await stranger.request(base+path)).status,404);
  assert.equal((await stranger.request(base+'/history','DELETE',remove)).status,404);
  assert.equal((await stranger.request(base+'/speech','POST',{text:'Hello'},{'X-Company-ID':company})).status,409);
  await stage('active');
  assert.equal((await owner.request(base+'/status')).status,403);
  // Once activated, the same membership keeps its earlier setup questions.
  await app.db.query('DELETE FROM company_os_enrolment WHERE company_id=$1',[company]);
  assert.equal((await owner.request(active+path)).data.turns.length,7);
  const operational=await owner.request(active+'/messages','POST',{
    requestId:randomUUID(),conversationId:id,prompt:'What is my current account setup status?',
    tool:'business',input:{},useProvider:false
  });
  assert.equal(operational.status,200);
  await stage('pending_review');
  assert.equal((await owner.request(base+path)).data.turns.length,7);
  assert.equal((await owner.request(base+'/history','DELETE',remove)).status,200);
  assert.equal((await owner.request(base+'/history/chats/latest')).data.id,null);
  assert.equal((await send('Continue')).status,404);
  await stage('active');
  assert.deepEqual((await owner.request(active+path)).data.turns.map(t=>t.id),[operational.data.requestId]);
});
