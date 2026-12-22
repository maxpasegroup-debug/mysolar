import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {unitEnvironment} from './helpers/env.mjs';
import {createSpeechCache} from '../client/components/ui/vceo-voice.js';
import {createClipLoader, createPausePlayer, createSectionBuffer, joinSpeechClips, localVoice, readPlan, spokenReply} from '../client/components/ui/vceo-playback.js';
import {malayalamPhrases, speechLanguage, speechParts} from '../shared/speech-languages.js';
import {CHAT_LANGUAGES} from '../shared/chat-languages.js';
import {speechLanguages, directLanguages, speechModelDir, ensureSpeechModel} from '../server/sia/speech-models.js';
import {guideTokens, pronunciationPlan} from '../server/sia/pronunciation.js';
import {indicNumber, indicText} from '../server/sia/indic-text.js';
import {finishSpeech, resample, shortenSilence, synthesizeFrames} from '../server/sia/speech-audio.js';

unitEnvironment();
const {normalizeSpeechText, speechSegments, splitSpeechText, encodeWav, speechModelReady, speechAvailable, speechHums, synthesizeSpeech, SPEECH_REFERENCE, SPEECH_SAMPLE_RATE} =
  await import('../server/sia/speech.js');

test('speech: missing weights cannot trigger a download from a user request',async t=>{
  const oldDir=process.env.SIA_VOICE_MODEL_DIR,oldDownload=process.env.SIA_VOICE_DOWNLOAD;
  t.after(()=>{
    if(oldDir===undefined)delete process.env.SIA_VOICE_MODEL_DIR;
    else process.env.SIA_VOICE_MODEL_DIR=oldDir;
    if(oldDownload===undefined)delete process.env.SIA_VOICE_DOWNLOAD;
    else process.env.SIA_VOICE_DOWNLOAD=oldDownload;
  });
  process.env.SIA_VOICE_MODEL_DIR='.verification/no-voice-model-'+process.pid;
  process.env.SIA_VOICE_DOWNLOAD='true';
  const http=t.mock.method(globalThis,'fetch',()=>{throw new Error('Unexpected request');});
  assert.equal(speechAvailable(),false);
  await assert.rejects(ensureSpeechModel('ml'),/voice_model_missing/);
  assert.equal(http.mock.callCount(),0);
});

test('speech: an abandoned preload cannot start inference', async () => {
  await assert.rejects(synthesizeSpeech('Hello','en',AbortSignal.abort()),{name:'AbortError'});
});

test('speech: translation targets win and the original reply uses the correct script', () => {
  const cases = {
    ml:'നിങ്ങളുടെ വീട് 3 kW', hi:'आपकी छत पर 3 kW', ta:'உங்கள் வீடு', te:'మీ ఇంటికి',
    mr:'आपण तयार आहात आणि मी आहे', bn:'আমার বাড়ি', as:'আপোনাৰ ঘৰ',
    gu:'તમારું ઘર',or:'ଆପଣଙ୍କ ଘର', pa:'ਤੁਹਾਡਾ ਘਰ', kn:'ನಿಮ್ಮ ಮನೆ',
    ur:'آپ کا گھر ہے', ar:'البيت', ja:'日本に住んでいます', en:'Rooftop solar'
  };
  for (const [lang,text] of Object.entries(cases)) assert.equal(speechLanguage(text),lang);
  assert.equal(speechLanguage('नमस्कार',undefined,'mr-IN'),'mr');
  assert.equal(speechLanguage('3 kW','hi'),'hi');
  assert.equal(speechLanguage('solar panel','ml'),'ml');
  assert.equal(speechLanguage('太陽能','zh-Hant'),'zh-Hant');
  assert.equal(readPlan('text','ml',{voiceReplies:true,voiceLanguages:['ml']}).server,true);
  assert.equal(readPlan('text','ml',{voiceReplies:true}).server,false);
  assert.equal(readPlan('Hi','en',{voiceReplies:false}).server,false);
});

test('speech: each approved translation has an offline reading path and only known models can be loaded', () => {
  assert.deepEqual(speechLanguages,CHAT_LANGUAGES.map(language=>language.code));
  for (const {native,code} of CHAT_LANGUAGES) {
    const route = pronunciationPlan(native,code);
    assert.ok(directLanguages.includes(route.code),code);
    assert.ok(route.text.trim().length>0,code);
  }
  assert.equal(pronunciationPlan('ತುಳು','tcy').code,'kn');
  assert.equal(pronunciationPlan('भोजपुरी','bho').code,'hi');
  assert.throws(()=>speechModelDir('../x'),/unsupported_voice/);
  assert.equal(speechModelReady('__proto__'),false);
});

test('speech: digits, Indian groupings and solar units are spoken without dropping the units', () => {
  assert.equal(indicNumber('125000','hi'),'एक लाख पच्चीस हज़ार');
  assert.equal(indicNumber('25000','ml'),'ഇരുപത്തിയഞ്ചായിരം');
  assert.equal(indicNumber('3500.25','ta'),'மூன்றாயிரத்து ஐநூறு புள்ளி இரண்டு ஐந்து');
  assert.equal(indicNumber('001','hi'),'शून्य शून्य एक');
  const vocab = {has:()=>true};
  const lexicon = new Map([['solar','സോളാർ']]);
  assert.equal(indicText('Solar ൩.൫ kW, ४०%, ₹1,000',{code:'ml',vocab,lexicon}),
    'സോളാർ മൂന്ന് ദശാംശം അഞ്ച് കിലോവാട്ട്, നാല്പത് ശതമാനം, ആയിരം രൂപ');
  for (const code of ['ml','hi','ta','te','kn','as','bn','mr','gu','or','pa']) {
    const sample = indicText('₹1,50,000 · 3.5 kWh · 40%',{code,vocab,lexicon});
    assert.ok(/\p{Letter}/u.test(sample));
    assert.doesNotMatch(sample,/[\dA-Za-z%₹]|undefined/u);
  }
});

test('speech: saved programming examples are skipped before language detection, preload and playback', () => {
  const settings = {voiceReplies:true,voiceLanguages:['ml','en'],voiceMaxChars:70};
  const text = 'രണ്ട് സംഖ്യകൾ കൂട്ടാം:\n```python\ndef add_numbers(a, b):\n    return a + b\n# 123\n```\nഉത്തരം പന്ത്രണ്ടാണ്.';
  const plain = 'രണ്ട് സംഖ്യകൾ കൂട്ടാം. ഉത്തരം പന്ത്രണ്ടാണ്.';
  assert.equal(spokenReply({text}),plain);
  assert.deepEqual(readPlan(text,null,settings,'en'),{language:'ml',text:plain,server:true,clips:[plain]});
  assert.equal(readPlan('Answer:\n~~~python\n# മലയാളം\n~~~\nTwelve.',null,{},'en').text,'Answer. Twelve.');
  assert.equal(spokenReply({text:'```python\nprint(2+2)'}),'');
  assert.deepEqual(readPlan('```py\nprint(4)\n```','en',settings).clips,[]);
});

test('speech: Malayalam preserves arithmetic, currency, units and common MY SOLAR names',()=>{
  const model={code:'ml',vocab:{has:c=>c!=='।'},lexicon:new Map()};
  assert.equal(indicText('൫ + 7 = 12.',model),'അഞ്ച് പ്ലസ് ഏഴ് സമം പന്ത്രണ്ട്.');
  assert.equal(indicText('1 kW, ₹1, 1%, 11 kW',model),'ഒരു കിലോവാട്ട്, ഒരു രൂപ, ഒരു ശതമാനം, പതിനൊന്ന് കിലോവാട്ട്');
  assert.equal(indicText('INR 1,25,000 ആണ്. ൩൦% ആണ്.',model),'ഒരു ലക്ഷത്തി ഇരുപത്തിയഞ്ചായിരം രൂപയാണ്. മുപ്പത് ശതമാനമാണ്.');
  assert.equal(indicText('Ummukulsu: dashboard, quotes, panels, inverter',model),'ഉമ്മുകുൽസു, ഡാഷ്ബോർഡ്, ക്വോട്ടുകൾ, പാനലുകൾ, ഇൻവെർട്ടർ');
});

test('speech: Malayalam keeps sentences and amounts together across pronunciation windows',()=>{
  const first='നിങ്ങളുടെ സോളാർ പാനലുകൾ സ്ഥാപിക്കാൻ ആവശ്യമായ രേഖകളെക്കുറിച്ച് നിങ്ങൾക്ക് എന്തെങ്കിലും സംശയങ്ങളുണ്ടോ?';
  const second='നിങ്ങളുടെ ക്വട്ടേഷൻ തയ്യാറാക്കാൻ എന്തൊക്കെ രേഖകളാണ് ആവശ്യമായി വരുന്നത്?';
  assert.deepEqual(malayalamPhrases(first+' '+second),[first,second]);
  const long='പാനലുകൾ '.repeat(17)+'₹ 1,25,000 ചെലവ് വരുന്ന 3.5 kW സോളാർ സിസ്റ്റം '.repeat(5).trim();
  const parts=malayalamPhrases(long);
  assert.equal(parts.join(' '),long);
  assert.ok(parts.every(s=>s.length<=145 && !/(?:₹|3\.5|\d,)$/.test(s)));
});

test('speech: recorded name is used across spellings and scripts before pronunciation', async () => {
  const reference=readFileSync(SPEECH_REFERENCE);
  for (const name of ['Ummukulsu','ummukulusu','Ummu Kulusu','ഉമ്മുകുൽസു','उम्मुकुल्सु','உம்முகுல்சு']) {
    assert.deepEqual(speechSegments(name+'!'),[{name:true,stop:true}],name);
    if (speechAvailable()) assert.deepEqual(await synthesizeSpeech(name,'en'),reference);
  }
  assert.deepEqual(speechSegments('Hello, Ummukulusu! Are you there?'),[
    {text:'Hello,'},{name:true,stop:true},{text:'Are you there?'}
  ]);
  assert.deepEqual(speechSegments('Ummukulsun'),[{text:'Ummukulsun'}]);
  // The public greeting contains the original voiced samples, without pitch shifting.
  const intro=readFileSync(new URL('../client/public/assets/ummukulsu-welcome.wav',import.meta.url));
  assert.equal(intro.length,44+5*24000*2);
  assert.ok(intro.includes(reference.subarray(44+4800,-9600)));
});

test('speech: long readings keep all text and apply the character limit per request',()=>{
  const sentence='Please confirm the installation date with your team.';
  const text=Array(90).fill(sentence).join(' ');
  const plan=readPlan(text,'en',{voiceReplies:true,voiceMaxChars:260});
  assert.equal(plan.clips.join(' '),text);
  assert.ok(plan.clips.length>1 && plan.clips.every(clip=>clip.length<=260 && clip.endsWith('.')));
  const joined='പ്രകാശം'.repeat(420);
  const splits=speechParts(joined,'ml',127);
  assert.equal(splits.join(''),joined);
  assert.ok(splits.every(part=>part.length<=127 && !/^\p{Mark}/u.test(part)));
  assert.deepEqual(speechParts(sentence,'en'),[sentence]);
});

test('speech: all batches play as one WAV with no extra samples or headers between them',async()=>{
  const wave=value=>new Blob([encodeWav(Float32Array.of(value,value))],{type:'audio/wav'});
  const first=wave(.1),second=wave(-.2);
  const buffer=createSectionBuffer(['one','two'],key=>key==='one' ? {blob:first} : {promise:Promise.resolve(second)},()=>{});
  const result=await buffer.prepare();
  assert.equal(result.type,'audio/wav');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),encodeWav(Float32Array.of(.1,.1,-.2,-.2)));
  assert.equal(await joinSpeechClips([first]),first);
  await assert.rejects(joinSpeechClips([first,new Blob(['bad'])]),/playback/);
  await assert.rejects(joinSpeechClips([first,new Blob([encodeWav(Float32Array.of(.1),16000)])]),/playback/);
});

test('speech: stop abandons the pending batch and prevents stale playback or more requests',async()=>{
  const calls=[],aborted=[];
  const buffer=createSectionBuffer(['a','b','c'],clip=>{
    const job={clip};
    job.promise=new Promise(resolve=>{job.done=resolve;});
    calls.push(job);
    return job;
  },job=>aborted.push(job.clip));
  const reading=buffer.prepare();
  assert.deepEqual(calls.map(job=>job.clip),['a']);
  calls[0].done();
  await Promise.resolve();
  assert.deepEqual(calls.map(job=>job.clip),['a','b']);
  buffer.clear();
  calls[1].done();
  await assert.rejects(reading,{name:'AbortError'});
  assert.deepEqual(aborted,['b']);
  assert.equal(calls.length,2);
});

test('speech: foreground loading respects Retry-After and stays cancellable',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0;
  const blob=new Blob(['abc'],{type:'audio/wav'});
  const account={api:async()=>{
    calls++;
    if (calls!==2) throw Object.assign(new Error('busy'),{retryAfter:2});
    return blob;
  }};
  const loader=createClipLoader(createSpeechCache());
  const active=loader.get(account,'/api','en','Read this',true);
  await Promise.resolve();
  t.mock.timers.tick(1999);
  assert.equal(calls,1);
  t.mock.timers.tick(1);
  assert.equal(await active.promise,blob);
  const stopped=loader.get(account,'/api','en','Do not continue',true);
  await Promise.resolve();
  loader.abort(stopped);
  await assert.rejects(stopped.promise,{name:'AbortError'});
  t.mock.timers.tick(3000);
  assert.equal(calls,3);
});

test('speech: a click claims preloaded audio, replay is immediate, and languages do not share clips', async () => {
  const loader = createClipLoader(createSpeechCache());
  let count = 0;
  const account = {api:async (url,method,body,options)=>{
    assert.equal(url,'/api/speech');
    assert.equal(method,'POST');
    assert.ok(options.signal && options.blob);
    count++;
    return new Blob([body.language],{type:'audio/wav'});
  }};
  const get = (code,play) => loader.get(account,'/api',code,'3 kW',play);
  const warm = get('hi',false);
  assert.equal(get('hi',true),warm);
  loader.cancelBackground();
  assert.equal(warm.controller.signal.aborted,false);
  const clip = await warm.promise;
  assert.equal(get('hi',true).blob,clip);
  assert.equal(count,1);
  assert.notEqual(await get('ml',true).promise,clip);
  assert.equal(count,2);
  loader.clear();
  await get('hi',true).promise;
  assert.equal(count,3);
});

test('speech: cancellation ignores stale blobs and loading failures can be retried', async () => {
  const loader = createClipLoader(createSpeechCache());
  let complete;
  const mock = {api:()=>new Promise(resolve=>{ complete = resolve; })};
  const get = () => loader.get(mock,'/api','ta','வணக்கம்',false);
  const stale = get();
  loader.cancelBackground();
  complete(new Blob(['late'],{type:'audio/wav'}));
  await assert.rejects(stale.promise,{name:'AbortError'});
  const invalid = get();
  complete(new Blob(['oops'],{type:'text/html'}));
  await assert.rejects(invalid.promise,/playback/);
  const fresh = get();
  const clip = new Blob(['new'],{type:'audio/wav'});
  complete(clip);
  assert.equal(await fresh.promise,clip);
});

test('speech: device-only mode chooses natural regional voices without substituting English', () => {
  const voices = [{lang:'ml-IN',name:'eSpeak'},{lang:'en-US',name:'English'},{lang:'ml_IN',name:'Malayalam Natural'}];
  assert.equal(localVoice(voices,'ml').voice,voices[2]);
  assert.equal(localVoice(voices,'hi').voice,undefined);
});

test('speech: voice conversion keeps the end of tracks past the ten-second encoder limit', async () => {
  const calls = [];
  const encoder = {run:async ({audio_values:{input}})=>{
    calls.push(input.length);
    const frames = Math.ceil(Math.min(input.length,240000)/960);
    return {audio_tokens:{data:new BigInt64Array(frames).fill(BigInt(calls.length))}};
  }};
  const ort = {Tensor:class {constructor(type,input) { this.input = input; }}};
  const tokens = await guideTokens({encoder,ort},new Float32Array(23*24000));
  assert.equal(tokens.length,23*25);
  assert.equal(tokens.at(-1),3n);
  assert.equal(calls.reduce((a,b)=>a+b,0),23*24000);
  assert.ok(calls.every(count=>count<=240000));
});

test('speech: overlap-add, sample conversion and output processing produce finite click-free PCM', () => {
  const real = new Float32Array(513*4),imag = new Float32Array(real.length);
  real.fill(1024,0,4);
  const signal = synthesizeFrames(real,imag,4);
  assert.equal(signal.length,768);
  assert.ok(signal.every(x=>Number.isFinite(x)&&x>0));
  const tone = Float32Array.from({length:22050},(_,i)=>Math.sin(i*2*Math.PI*440/22050));
  const output = finishSpeech(resample(tone,22050,24000));
  assert.equal(output.length,24000);
  assert.ok(output.every(x=>Number.isFinite(x)&&Math.abs(x)<0.94));
  assert.ok(output[0]===0 && output.at(-1)===0);
  assert.throws(()=>finishSpeech(Float32Array.of(NaN)),/empty_speech/);
});

test('speech: distinct natural hums are short and fade in and out', () => {
  const hums = speechHums();
  assert.equal(new Set(hums).size,3);
  for (const encoded of hums) {
    const data = Buffer.from(encoded,'base64');
    const hum = new Int16Array(data.buffer,data.byteOffset+44,(data.length-44)/2);
    assert.ok(hum.length >= 0.35*24000 && hum.length < 0.65*24000);
    const peak = hum.reduce((n,v)=>Math.max(n,Math.abs(v)),0)/32768;
    assert.ok(peak>0.05 && peak<0.25);
    assert.equal(hum[0],0);
    assert.equal(hum.at(-1),0);
  }
});

test('speech: shorten silence without baking a hum into the cached reply', () => {
  const spoken = new Float32Array(24000).fill(0.08);
  const natural = Float32Array.of(...spoken,...new Float32Array(5000),...spoken);
  assert.equal(shortenSilence(natural),natural);
  const audio = new Float32Array(7*24000);
  audio.set(spoken,24000);
  audio.set(spoken,4*24000);
  const result = shortenSilence(audio);
  assert.equal(result.length,2*24000 + (6+20+20+10)*240);
  const start = 6*240+24000;
  assert.ok(result.slice(start,start+40*240).every(sample=>sample===0));
  assert.equal(result[0],0);
  assert.equal(result.at(-1),0);
});

test('speech: a slow section gets one pause, and ready sections never wait for it', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const player = createPausePlayer();
  let calls = 0;
  const account = {api:async()=>{ calls++;return {clips:['YQ==']}; }};
  player.prepare(account,'/api');
  player.prepare(account,'/api');
  await Promise.resolve();
  const played = [];
  const token = {audio:{async play(){played.push(this.src);},pause(){}}};
  const ready = {promise:Promise.resolve('speech')};
  assert.equal(await player.waitForSection(token,ready,'Ready.'),'speech');
  t.mock.timers.tick(900);
  assert.equal(played.length,0);
  let resolve;
  const job = {promise:new Promise(done=>{ resolve = done; })};
  let finished = false;
  const result = player.waitForSection(token,job,'First sentence.').then(blob=>{finished=true;return blob;});
  t.mock.timers.tick(595);
  assert.equal(played.length,0);
  t.mock.timers.tick(10);
  assert.equal(played.length,1);
  resolve('next');
  await Promise.resolve();
  assert.equal(finished,false);
  token.audio.onended();
  assert.equal(await result,'next');
  assert.equal(calls,1);
  assert.equal(token.cancelPause,null);
  player.clear();
});

test('speech: one hum per reading, only between sentences, with a cooldown and different takes', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  let clock = 0;
  t.mock.method(performance,'now',()=>clock);
  const player = createPausePlayer();
  player.prepare({api:async()=>({kind:'hmm',clips:['YQ==','YmI=','Y2Nj']})},'/api');
  await Promise.resolve();
  const takes = [];
  t.mock.method(URL,'createObjectURL',blob=>{takes.push(blob.size);return 'blob:test';});
  const session = ()=>({audio:{async play(){this.onended();},pause(){}}});
  async function gap(token,previous) {
    const job = {promise:new Promise(done=>setTimeout(done,1500))};
    const wait = player.waitForSection(token,job,previous);
    t.mock.timers.tick(1600);
    await wait;
  }
  const first = session();
  await gap(first,'During the');
  assert.deepEqual(takes,[]);
  await gap(first,'What about this?');
  await gap(session(),'Too soon.');
  assert.deepEqual(takes,[1]);
  clock = 25000;
  await gap(first,'Still the same reply.');
  assert.deepEqual(takes,[1]);
  await gap(session(),'नई बात।');
  clock = 50000;
  await gap(session(),'Another reply.');
  assert.deepEqual(takes,[1,2,3]);
  player.clear();
});

test('speech: a blocked pause sound never blocks the next section or repeats on the next gap', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const player = createPausePlayer();
  player.prepare({api:async()=>({clips:['YQ==']})},'/api');
  await Promise.resolve();
  let attempts = 0;
  const token = {audio:{play(){ attempts++; throw new Error('blocked'); },pause(){}}};
  for (let i=0;i<2;i++) {
    let resolve;
    const job = {promise:new Promise(done=>{ resolve = done; })};
    const result = player.waitForSection(token,job,'Done.');
    t.mock.timers.tick(700);
    resolve('speech');
    assert.equal(await result,'speech');
    assert.equal(token.audio.onended,null);
  }
  assert.equal(attempts,1);
  player.clear();
});

test('speech: cancelling a gap releases its timer and never starts a pause', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const player = createPausePlayer();
  player.prepare({api:async()=>({clips:['YQ==']})},'/api');
  await Promise.resolve();
  let played = false;
  const token = {audio:{async play(){played=true;},pause(){}}};
  let reject;
  const job = {promise:new Promise((_,no)=>{ reject = no; })};
  const result = player.waitForSection(token,job,'Done.');
  token.cancelPause();
  t.mock.timers.tick(2000);
  reject(new Error('aborted'));
  await assert.rejects(result,/aborted/);
  assert.equal(played,false);
  assert.equal(token.cancelPause,null);
  player.clear();
});

test('speech: text normalization matches Chatterbox punctuation cleanup', () => {
  assert.equal(normalizeSpeechText('  hello   world  '), 'Hello world.');
  assert.equal(normalizeSpeechText('check: one — two'), 'Check, one - two.');
  assert.equal(normalizeSpeechText('“Ready?”'), '"Ready?".');
  assert.equal(normalizeSpeechText('Already done!'), 'Already done!');
});

test('read aloud reuses recent clips only inside the current chat', () => {
  const current = createSpeechCache();
  const audio = new Blob(['example'], {type:'audio/wav'});
  current.put('Original',audio);
  assert.equal(current.get('Original'),audio);
  assert.equal(current.get('Translation'),undefined);
  assert.equal(createSpeechCache().get('Original'),undefined);
  current.remove('Original');
  assert.equal(current.get('Original'),undefined);
  current.put('Another reply',audio);
  current.clear();
  assert.equal(current.get('Another reply'),undefined);
});

test('read aloud evicts by recency and byte size, accounting for replacements', () => {
  const clips = createSpeechCache();
  for (let i=0;i<8;i++) clips.put(String(i),{size:1});
  const first = clips.get('0');
  clips.put('8',{size:1});
  assert.equal(clips.get('0'),first);
  assert.equal(clips.get('1'),undefined);
  const large = {size:6 * 1024 * 1024};
  clips.put('large',large);
  clips.put('large',large);
  assert.equal(clips.get('large'),large);
  clips.put('next',large);
  assert.equal(clips.get('large'),undefined);
  assert.equal(clips.get('next'),large);
  clips.put('too big',{size:12 * 1024 * 1024});
  assert.equal(clips.get('too big'),undefined);
});

test('speech: long replies split into bounded chunks without losing words', () => {
  assert.deepEqual(splitSpeechText(''), []);
  assert.deepEqual(splitSpeechText('One short reply.'), ['One short reply.']);
  const text = 'One two three. Four five six! Seven eight nine ten eleven twelve? Thirteen fourteen.';
  const chunks = splitSpeechText(text, 26);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk.length > 0 && chunk.length <= 26));
  assert.equal(chunks.join(' '), text);
  const long = 'alpha '.repeat(120).trim();
  const pieces = splitSpeechText(long, 40);
  assert.ok(pieces.every(piece => piece.length <= 40));
  assert.equal(pieces.join(' '), long);
});

test('speech: WAV encoding produces mono 24 kHz 16-bit PCM with safe gain', () => {
  const clipped = encodeWav(new Float32Array([0, 0.5, -0.5, 2]));
  assert.equal(clipped.toString('ascii', 0, 4), 'RIFF');
  assert.equal(clipped.toString('ascii', 8, 12), 'WAVE');
  assert.equal(clipped.readUInt16LE(20), 1);
  assert.equal(clipped.readUInt16LE(22), 1);
  assert.equal(clipped.readUInt32LE(24), SPEECH_SAMPLE_RATE);
  assert.equal(clipped.readUInt32LE(28), SPEECH_SAMPLE_RATE * 2);
  assert.equal(clipped.readUInt16LE(34), 16);
  assert.equal(clipped.readUInt32LE(40), 8);
  assert.equal(clipped.length, 52);
  assert.equal(clipped.readInt16LE(44), 0);
  assert.ok(Math.abs(clipped.readInt16LE(48)) <= Math.round(0.98 * 32767));
  assert.equal(clipped.readInt16LE(50), Math.round(0.98 * 32767));
});

test('speech: bundled reference is present and configuration bounds are enforced', () => {
  const reference = readFileSync(SPEECH_REFERENCE);
  assert.equal(reference.toString('ascii', 0, 4), 'RIFF');
  assert.equal(reference.readUInt32LE(24), SPEECH_SAMPLE_RATE);
  assert.equal(reference.readUInt16LE(22), 1);
  assert.equal(typeof speechModelReady(), 'boolean');
  assert.equal(typeof speechAvailable(), 'boolean');
  const root = new URL('../', import.meta.url);
  const read = overrides => spawnSync(process.execPath, ['--input-type=module', '-e',
    "import {settings} from './server/sia/config.js'; console.log(JSON.stringify(settings))"], {
    cwd: root, env: {...process.env, ...overrides}, encoding: 'utf8', windowsHide: true
  });
  const configured = read({SIA_VOICE_PER_MINUTE: '12', SIA_VOICE_MAX_CHARS: '2000'});
  assert.equal(configured.status, 0);
  assert.equal(JSON.parse(configured.stdout).voicePerMinute, 12);
  assert.equal(JSON.parse(configured.stdout).voiceMaxChars, 2000);
  assert.notEqual(read({SIA_VOICE_PER_MINUTE: '0'}).status, 0);
  assert.notEqual(read({SIA_VOICE_MAX_CHARS: '9999'}).status, 0);
});
