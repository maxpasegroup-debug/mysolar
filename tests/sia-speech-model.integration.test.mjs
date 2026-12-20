import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';

// Requires the local voice model (`npm run voice:download`) and an explicit opt-in
// because first inference loads the ONNX sessions and takes several seconds.
test('Virtual CEO speech route shares pending synthesis and caches repeated replies', {
  skip: !process.env.TEST_DATABASE_URL || process.env.SIA_VOICE_INTEGRATION !== 'true',
  timeout: 120000
}, async t => {
  const app = await isolatedApp(t, {existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env, {SIA_ENABLED:'true', SIA_VOICE_ENABLED:'true', SIA_VOICE_DOWNLOAD:'false', SIA_VOICE_PER_MINUTE:'5'});
  await app.start();
  const owner = app.client();
  await owner.register('speech-model-owner');
  await owner.createCompany('speech-model-company');
  const base = '/companies/current/sia';
  const status = await owner.request(base + '/status');
  assert.equal(status.status, 200);
  assert.equal(status.data.voiceReplies, true);
  assert.equal(status.data.voicePauses,true);
  const cues = await owner.request(base+'/speech/pauses');
  assert.equal(cues.status,200);
  const hums = await Promise.all(['','-soft','-light'].map(suffix=>
    readFile(new URL('../server/sia/assets/pause-hmm'+suffix+'.wav',import.meta.url),'base64')));
  assert.equal(cues.data.kind,'hmm');
  assert.deepEqual(cues.data.clips,hums);
  assert.equal(status.data.voiceLanguages.length,320);
  assert.ok(['ml','hi','ta'].every(code=>status.data.directVoiceLanguages.includes(code)));
  const synthesize = (data = {text:'Hello, I am Ummukulsu.'}) => fetch(app.base + '/api' + base + '/speech', {
    method:'POST',
    headers:{
      'X-CSRF-Token':owner.csrf, Cookie:owner.cookie, 'X-Account-ID':owner.user.id,
      'X-Company-ID':owner.company.id, Origin:'http://localhost:3000', 'Content-Type':'application/json'
    },
    body:JSON.stringify(data)
  });
  // More simultaneous identical requests than there are inference slots must
  // still produce one clip without filling the queue or returning VOICE_BUSY.
  const [first, ...duplicates] = await Promise.all(Array.from({length:4}, () => synthesize()));
  assert.equal(first.status, 200);
  assert.match(first.headers.get('content-type'), /^audio\/wav/);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  const audio = Buffer.from(await first.arrayBuffer());
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
  assert.equal(audio.readUInt32LE(24), 24000);
  assert.ok(audio.length > 10000);
  for (const response of duplicates) {
    assert.equal(response.status,200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),audio);
  }
  const started = Date.now();
  const second = await synthesize();
  assert.equal(second.status, 200);
  assert.deepEqual(Buffer.from(await second.arrayBuffer()), audio);
  assert.ok(Date.now() - started < 5000);
  const phrases = [
    {language:'ml',text:'നമസ്കാരം. ഇന്ന് എങ്ങനെ സഹായിക്കാം?'},
    {language:'hi',text:'नमस्ते। मैं आपकी कैसे मदद कर सकती हूँ?'},
    {language:'ta',text:'வணக்கம். எப்படி உதவலாம்?'},
    {language:'fr',text:'Bonjour. Comment puis-je vous aider ?'},
    {language:'ur',text:'آج میں آپ کی کیسے مدد کر سکتی ہوں؟'}
  ];
  // The five manual requests used the entire allowance. Send more live
  // phrases than the bounded CPU queue can hold at once.
  const clips = [];
  // Consume each WAV as soon as its headers arrive, as the browser does.
  const replies = await Promise.all(phrases.map(async phrase=>{
    const response=await synthesize({...phrase,voiceMode:true});
    assert.equal(response.status,200,phrase.language);
    return Buffer.from(await response.arrayBuffer());
  }));
  for (const wav of replies) {
    assert.equal(wav.readUInt32LE(24),24000);
    assert.equal(wav.readUInt32LE(40),wav.length-44);
    assert.ok(wav.length>24000);
    let peak = 0;
    for (let i=44;i<wav.length;i+=2) peak = Math.max(peak,Math.abs(wav.readInt16LE(i)));
    assert.ok(peak>1000 && peak<31000);
    assert.ok(!clips.some(previous=>previous.equals(wav)));
    clips.push(wav);
  }
  const inferred = await synthesize({text:phrases[0].text,voiceMode:true});
  assert.deepEqual(Buffer.from(await inferred.arrayBuffer()),clips[0]);
  assert.equal((await owner.request(base + '/history')).data.total, 0);
});
