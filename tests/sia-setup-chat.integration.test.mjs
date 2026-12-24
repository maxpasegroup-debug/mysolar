import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {sharedBrain} from '../server/sia/brain.js';
import {setTimeout as delay} from 'node:timers/promises';

test('Setup chat saves text and voice turns for the verified owner and isolates operational history', {
  skip:!process.env.TEST_DATABASE_URL,timeout:240000
}, async t=>{
  const app=await isolatedApp(t);
  await app.applyMigrations(app.db);
  const writer=process.env.UMMUKULSU_WRITER_TEST==='1';
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_VOICE_ENABLED:'true',
    SIA_REQUESTS_PER_MINUTE:'30',SIA_PROVIDER:'ummukulsu',SIA_TIMEOUT_MS:'18000',UMMUKULSU_LOCAL_LLM:'true'});
  if (writer) {
    t.after(()=>sharedBrain.close());
    sharedBrain.start();
    for(let i=0;i<800 && !sharedBrain.writerReady;i++)await delay(100);
    assert.ok(sharedBrain.writerReady);
  }else t.mock.getter(sharedBrain,'writerReady',()=>true);
  const calls=[];
  const respond=sharedBrain.respond.bind(sharedBrain);
  t.mock.method(sharedBrain,'respond',async(body,timeout)=>{
    const request=JSON.parse(body);
    const result=writer?await respond(body,timeout):{
      answer:request.social?'Good to hear from you.':'Let’s check the current details.',
      factIds:[],questionIds:[]
    };
    calls.push({request,result});
    return result;
  });
  const last=()=>calls.at(-1).request;
  const evidence=()=>JSON.parse(last().evidence);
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
  const send=async(prompt,fields={},route=base)=>{
    const before=calls.length;
    const response=await owner.request(route+'/messages','POST',{
      requestId:randomUUID(),conversationId:id,prompt,tool:route===active?'business':'setup',input:{},
      useProvider:true,expectedProvider:'ummukulsu',...fields
    });
    if(response.status===200){
      assert.equal(calls.length,before+1);
      assert.equal(response.data.reply.provider,'ummukulsu');
      assert.ok(response.data.reply.text.trim());
      assert.equal(response.data.reply.text,calls.at(-1).result.answer);
      assert.equal(last().mode,route===active?'company':'setup');
      assert.ok(!JSON.stringify(last()).includes(company));
    }
    return response;
  };
  const first=await send('What is my current account setup status?',{requestId:id});
  assert.equal(first.status,200,JSON.stringify(first.data));
  assert.equal(evidence().lifecycle,'pending_review');
  assert.ok(!Object.hasOwn(evidence().counts,'customers'));
  assert.ok(!Object.hasOwn(evidence().counts,'invoices'));
  const second=await send('Add team member',{voiceMode:true,voiceLanguage:'en'});
  assert.equal(second.status,200,JSON.stringify(second.data));
  assert.equal(last().live,true);
  assert.equal(evidence().employeeCreated,false);
  assert.equal(second.data.reply.review.resource,'employees');
  assert.equal(second.data.reply.review.companyId,company);
  const latest=await owner.request(base+'/history/chats/latest');
  assert.equal(latest.data.id,id);
  assert.deepEqual(latest.data.turns.map(t=>t.reply),[first.data.reply,second.data.reply]);
  assert.equal((await owner.request(base+'/history/chats?search=status')).data.items[0].turns,2);
  assert.equal((await send('Show orders',{tool:'business'})).status,400);
  assert.equal((await send('Show orders',{useProvider:false})).status,400);
  assert.equal((await send('Show orders',{useProvider:true,expectedProvider:'unsupported'})).status,400);
  assert.equal((await send('Show orders',{pageRecord:{resource:'orders',id:randomUUID()}})).status,400);
  assert.equal(calls.length,2);
  const restricted=await send('List overdue tasks');
  assert.equal(restricted.status,200,JSON.stringify(restricted.data));
  assert.equal(evidence().lifecycle,'pending_review');
  assert.equal(evidence().matches,undefined);
  assert.equal(evidence().remaining,undefined);
  assert.equal(evidence().counts,undefined);
  assert.equal(restricted.data.reply.review,undefined);
  assert.deepEqual(last().facts,[]);
  assert.equal(restricted.data.reply.match,undefined);
  for(const prompt of ['Plan my first sales week','How do I set up my dashboard?','Write me a Python script','Hello']){
    const answer=await send(prompt);
    assert.equal(answer.status,200,prompt+JSON.stringify(answer.data));
    assert.deepEqual(last().facts,[]);
    if(prompt.includes('Python'))assert.equal(last().intent,'coding');
    if(prompt==='Hello')assert.equal(last().social,'hello');
  }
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
  const operational=await send('What is my current account setup status?',{},active);
  assert.equal(operational.status,200);
  assert.equal(evidence().lifecycle,'active');
  await stage('pending_review');
  assert.equal((await owner.request(base+path)).data.turns.length,7);
  const statusAgain=await send('Review my setup status');
  assert.equal(statusAgain.status,200);
  assert.equal(evidence().lifecycle,'pending_review');
  const greeting=await send('hi ummu , how are u ?');
  assert.equal(greeting.status,200);
  assert.equal(last().social,'wellbeing');
  assert.deepEqual(last().history,[]);
  assert.equal(last().evidence,undefined);
  assert.equal(greeting.data.reply.actions,undefined);
  assert.deepEqual(greeting.data.reply.facts,[]);
  assert.doesNotMatch(greeting.data.reply.text,/company|review|setup/i);
  const saved=(await owner.request(base+path)).data.turns.at(-1);
  assert.deepEqual(saved.reply,greeting.data.reply);
  const followUp=await send('I am fine, and you?');
  assert.equal(followUp.status,200);
  assert.equal(last().social,'reciprocal');
  assert.deepEqual(last().history,['hi ummu , how are u ?']);
  const unclear=await send('Did that make sense?');
  assert.equal(unclear.status,200);
  assert.equal(last().evidence,undefined);
  assert.deepEqual(last().facts,[]);
  assert.equal(unclear.data.reply.actions,undefined);
  assert.equal((await send('Hi Ummu, how is my company setup going?')).status,200);
  assert.equal(evidence().lifecycle,'pending_review');
  if (writer) {
    for (const prompt of ['hi ummu , how are u ?', 'hii ummu how are you ?']) {
      const answer=await send(prompt);
      assert.equal(answer.status,200);
      const {reply}=answer.data;
      assert.equal(last().social,'wellbeing');
      assert.equal(last().evidence,undefined);
      assert.doesNotMatch(reply.text,/company|setup|status|review|dashboard/i);
      assert.equal(reply.actions,undefined);
      assert.equal(reply.facts?.length || 0,0);
    }
  }
  assert.equal((await send('What is my account setup status?')).status,200);
  assert.equal(evidence().lifecycle,'pending_review');
  assert.equal((await owner.request(base+'/history','DELETE',remove)).status,200);
  assert.equal((await owner.request(base+'/history/chats/latest')).data.id,null);
  assert.equal((await send('Continue')).status,404);
  await stage('active');
  assert.deepEqual((await owner.request(active+path)).data.turns.map(t=>t.id),[operational.data.requestId]);
});
