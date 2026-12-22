import {sharedBrain} from '../server/sia/brain.js';
import {speechInput} from '../server/sia/whisper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('hands-free turns keep working when manual request, translation and read-aloud counters are full', {
  skip:!process.env.TEST_DATABASE_URL,timeout:90000
},async t=>{
  const app=await isolatedApp(t,{existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{
    SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',
    SIA_REQUESTS_PER_MINUTE:'1',SIA_TRANSLATE_PER_MINUTE:'1',SIA_VOICE_PER_MINUTE:'1',
    SIA_VOICE_ENABLED:'false',SIA_WHISPER_ENABLED:'false'
  });
  await app.start();
  const languages=[],prompts=[];
  t.mock.method(speechInput,'available',()=>true);
  t.mock.method(speechInput,'transcribe',async (pcm,signal,preference)=>{
    assert.equal(pcm.length,3200);
    if (preference==='ml') return {text:'Can you speak in my name?',language:'en'};
    languages.push('fr');
    return {text:'Bonjour',language:'fr'};
  });
  t.mock.method(sharedBrain,'respond',async body=>{
    const data=JSON.parse(body);
    if(data.mode==='translate')return {translation:'Bonjour'};
    prompts.push(data.language);
    return {answer:'Bonjour',factIds:[],questionIds:[]};
  });
  const owner=app.client();
  await owner.register('handsfree-owner');
  await owner.createCompany('handsfree-company');
  const base='/companies/current/sia';
  const post=(url,body)=>owner.request(base+url,'POST',body);
  const status=(await owner.request(base+'/status')).data;
  assert.equal(status.voiceTranscriber,'whisper');
  assert.equal(status.limits.voiceModePerMinute,null);
  const audio={pcm:Buffer.alloc(3200).toString('base64'),confirm:true,expectedProvider:'whisper'};
  const clip={text:'Hello',language:'fr'};
  const conversationId=randomUUID();
  const question={requestId:conversationId,conversationId,tool:'business',input:{},prompt:'Bonjour',useProvider:true,expectedProvider:'ummukulsu'};
  const live={voiceMode:true};
  for (const path of ['/translate','/speech'])
    assert.equal((await post(path,{...clip,voiceMode:'true'})).status,400);
  assert.equal((await post('/transcribe',{...audio,language:'auto'})).status,400);
  assert.equal((await post('/transcribe',{...audio,...live,confirm:false})).status,403);
  assert.equal((await post('/transcribe',{...audio,...live,expectedProvider:'unsupported',language:'auto'})).status,403);
  assert.equal((await post('/messages',{...question,voiceLanguage:'fr'})).status,400);
  assert.equal((await post('/messages',{...question,...live,voiceLanguage:'evil'})).status,400);

  // These controls deliberately retain their individual limits.
  assert.equal((await post('/transcribe',audio)).status,200);
  assert.equal((await post('/messages',question)).status,429);
  assert.equal((await post('/translate',clip)).status,200);
  assert.equal((await post('/translate',clip)).status,429);
  assert.equal((await post('/speech',clip)).status,503);
  assert.equal((await post('/speech',clip)).status,429);

  const {privateDigest}=await import('../server/auth/security.js');
  const ipHits=async()=>Number((await app.db.query(
    'SELECT SUM(hits) AS hits FROM rate_limit_buckets WHERE key_hash=$1',[privateDigest('api-ip:127.0.0.1')]
  )).rows[0].hits);
  assert.ok(await ipHits()>0);
  for (let i=0;i<4;i++) {
    const before=await ipHits();
    const transcript=await post('/transcribe',{...audio,...live,language:'auto'});
    assert.deepEqual(transcript.data,{text:'Bonjour',language:'fr'});
    const response=await post('/messages',{...question,...live,voiceLanguage:'fr',requestId:i ? randomUUID() : conversationId});
    assert.equal(response.status,200);
    assert.equal(response.data.reply.text,'Bonjour');
    assert.equal(prompts.at(-1),'fr');
    assert.equal((await post('/translate',{...clip,...live})).status,200);
    assert.equal(await ipHits(),before,'authorized live turns do not drain the shared IP budget');
    // A disabled model still fails closed. No per-clip countdown intervenes.
    assert.equal((await post('/speech',{...clip,...live})).data.error.code,'VOICE_UNAVAILABLE');
    assert.equal(await ipHits(),before+1,'rejected requests remain counted');
  }
  assert.deepEqual(languages,Array(5).fill('fr'));
  for (const body of [{...audio,preferredLanguage:'ml'},{...audio,...live,language:'auto',preferredLanguage:'other'}])
    assert.equal((await post('/transcribe',body)).status,400);
  const heard=await post('/transcribe',{...audio,...live,language:'auto',preferredLanguage:'ml'});
  assert.deepEqual(heard.data,{text:'Can you speak in Malayalam?',language:'ml'});
  const before=prompts.length;
  for (const [prompt,voiceLanguage,expected] of [
    ['Can you speak in my name?','ml',/മലയാളത്തിൽ/u],['Switch back to English','en',/English/]
  ]) {
    const requestId=randomUUID();
    const switched=await post('/messages',{...question,...live,requestId,prompt,voiceLanguage});
    assert.equal(switched.status,200);
    assert.match(switched.data.reply.text,expected);
    const saved=await app.db.query('SELECT prompt FROM sia_requests WHERE id=$1',[requestId]);
    assert.equal(saved.rows[0].prompt,voiceLanguage==='ml' ? heard.data.text : prompt);
  }
  assert.equal(prompts.length,before,'language confirmations bypass generation');
});
