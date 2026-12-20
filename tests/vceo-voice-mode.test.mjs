import test from 'node:test';
import assert from 'node:assert/strict';
import {needsVoiceTranslation,voiceLanguage} from '../shared/voice-language.js';
import {isEcho,liveDictation,pcmBase64,speechWindows,transcriptionQueue} from '../client/components/ui/vceo-live-input.js';
import {spokenReply,turnDetector} from '../client/components/ui/vceo-playback.js';

test('quiet, a click and short gaps do not trigger a hands-free turn',()=>{
  const detect=turnDetector();
  assert.equal(detect(.002,0),false);
  assert.equal(detect(.09,100),false);
  assert.equal(detect(.002,1300),false);
  for (let ms=1400;ms<=1950;ms+=50) assert.equal(detect(.035,ms),false);
  assert.equal(detect(.002,2850),false);
  assert.equal(detect(.03,3000),false);
  assert.equal(detect(.002,4050),false);
  assert.equal(detect(.002,4120),true);
});

test('spoken replies use the answer, with a fallback for records-only responses',()=>{
  const facts=[{label:'Order',text:'Shipped'},{report:{title:'Sales',metrics:[{label:'Orders',value:'3'}]}}];
  assert.equal(spokenReply({text:' Your order is on its way. ',facts}),'Your order is on its way.');
  assert.equal(spokenReply({facts}),'Order. Shipped. Sales. Orders 3');
  assert.equal(spokenReply({}),'');
});

test('echo matching ignores punctuation, case and spacing without blocking different questions',()=>{
  assert.equal(isEcho('How can I help', 'Hi! How can I help you?'),true);
  assert.equal(isEcho('WHAT  can I do today?', 'What can I do today?'),true);
  assert.equal(isEcho('ഇന്ന് എന്ത് സഹായമാണ്', 'ഹായ്! ഇന്ന് എന്ത് സഹായമാണ് വേണ്ടത്?'),true);
  assert.equal(isEcho('Check my account status', 'How can I help you?'),false);
  assert.equal(isEcho('Hello',''),false);
});

test('the live microphone discards long silence and combines short thinking pauses',()=>{
  const turns=[];
  const capture=speechWindows(16000,(frames,reply)=>turns.push({frames,reply}));
  const send=(value,n,speaking=false)=>{
    for(let i=0;i<n;i++) capture(new Float32Array(640).fill(value),speaking,speaking?'Spoken answer':'');
  };
  send(0,2000);
  send(.5,1);
  send(0,50);
  send(.018,18,true);
  send(0,35);
  assert.equal(turns.length,0);
  send(.06,16,true);
  send(0,20);
  send(.07,10);
  assert.equal(turns.length,0);
  send(0,35);
  assert.equal(turns.length,1);
  assert.equal(turns[0].reply,'Spoken answer');
  assert.ok(turns[0].frames.length<70,'idle audio removed');
  assert.equal(turns[0].frames.filter(f=>f[0]>.05).length,26);
  send(.06,10);
  send(0,30);
  assert.equal(turns.length,2);
  assert.equal(turns[1].reply,'');
});

test('slow transcription delivers follow-ups in order, discards late results and bounds clip duration',async()=>{
  const controller=new AbortController();
  const calls=[],answers=[];
  let complete;
  const enqueue=transcriptionQueue({
    signal:controller.signal,notice:assert.fail,
    transcribe:pcm=>{
      calls.push(atob(pcm).length);
      return new Promise(resolve=>{complete=resolve;});
    },
    submit:(text,reference)=>answers.push([text,reference])
  });
  const frames=count=>Array(count).fill(new Float32Array(640));
  const first=enqueue(frames(1120),'Earlier answer');
  await enqueue(frames(30),'');
  assert.deepEqual(calls,[1280000]);
  complete('One');
  await Promise.resolve();
  complete('question');
  await Promise.resolve();
  complete('Next');
  await first;
  assert.deepEqual(calls,[1280000,153600,38400]);
  assert.deepEqual(answers,[['One question','Earlier answer'],['Next','']]);
  const late=enqueue(frames(30),'');
  controller.abort();
  complete('late');
  await late;
  assert.equal(answers.length,2);
});

test('the microphone encoder emits bounded, signed little-endian 16 bit audio',()=>{
  assert.deepEqual([...Buffer.from(pcmBase64(new Float32Array([-2,0,1.5])),'base64')],[1,128,0,0,255,127]);
});

test('browser recognition keeps the ending of a follow-up even if it matches the previous answer',async()=>{
  let rec,reference='What would you like to work on today?';
  const turns=[];
  class Recognition {
    start(){rec=this;this.onstart();}
    abort(){this.onend();}
  }
  const controller=new AbortController();
  const completed=new Promise(resolve=>{
    liveDictation(Recognition,'en-IN',{signal:controller.signal,ready:()=>{},fail:assert.fail,
      preview:()=>{},audible:()=>reference,submit:(text,answer)=>{
        if (!isEcho(text,answer)) turns.push(text);
        resolve();
      }});
  });
  const result=transcript=>Object.assign([{transcript}],{isFinal:true});
  const first=result('How are');
  rec.onresult({resultIndex:0,results:[first]});
  rec.onresult({resultIndex:1,results:[first,result('you?')]});
  reference='';
  await completed;
  controller.abort();
  assert.deepEqual(turns,['How are you?']);
});

test('auto detection follows each new turn and preserves language metadata for shared scripts',()=>{
  assert.equal(voiceLanguage('എന്റെ സോളാർ പ്ലാൻ','en'),'ml');
  assert.equal(voiceLanguage('कैसे हैं आप?','en'),'hi');
  assert.equal(voiceLanguage('வணக்கம்','en'),'ta');
  assert.equal(voiceLanguage('কেন','as'),'as');
  assert.equal(voiceLanguage('मला सांगा','mr-IN'),'mr');
  assert.equal(voiceLanguage('Hola','Spanish'),'es');
  assert.equal(voiceLanguage('Bonjour','fr-CA'),'fr-CA');
  assert.equal(voiceLanguage('Namaskaram','ml'),'ml');
  assert.equal(voiceLanguage('Hello','untrusted name'),'en');
  assert.equal(needsVoiceTranslation('Good morning','ml',true),true);
  assert.equal(needsVoiceTranslation('നമസ്കാരം','ml',true),false);
  assert.equal(needsVoiceTranslation('Bienvenue','fr',true),false);
  assert.equal(needsVoiceTranslation('Welcome','fr',false),true);
  assert.equal(needsVoiceTranslation('123','ta',false),false);
});

test('a short last clip cannot change the language of a long question or the next turn',async()=>{
  const answers=[];
  const results=[{text:'Bonjour tout le monde',language:'fr'},{text:'OK',language:'en'},{text:'ഹായ്',language:'ml'}];
  const enqueue=transcriptionQueue({signal:new AbortController().signal,notice:assert.fail,
    transcribe:async()=>results.shift(),submit:(...args)=>answers.push(args)});
  await enqueue(Array(1101).fill(new Float32Array(640)),'');
  await enqueue([new Float32Array(640)],'');
  assert.deepEqual(answers,[['Bonjour tout le monde OK','','fr'],['ഹായ്','','ml']]);
});
