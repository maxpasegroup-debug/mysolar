import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {musicFixture} from './helpers/music-fixture.mjs';

const musicTrack=`
  const context=new AudioContext();
  const destination=context.createMediaStreamDestination();
  window.playMusic=()=>{
    const data=(${musicFixture.toString()})(context.sampleRate,120,6);
    const song=context.createBufferSource();
    song.buffer=context.createBuffer(1,data.length,context.sampleRate);
    song.buffer.copyToChannel(data,0);
    song.connect(destination);
    song.start();
  };
  window.track=destination.stream.getAudioTracks()[0];
`;

test('Voice mode starts hands-free, filters echoes, accepts follow-ups and releases the microphone',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  mockChatModel(t,({prompt})=>prompt==='Hello'?'Welcome to this voice conversation.':
    prompt==='How are you?'?'I am doing well today.':'Please review the customer form.');
  const {as,go,wd,js,click,shot,type}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/chat-voice-mode'
  });
  const owner=app.client();
  await owner.register('voice-mode-owner');
  await owner.createCompany('voice-mode');
  await as(owner);
  // Exercise the explicit workspace preference so the audio fixtures can be
  // installed before opening chat. A new workspace defaults to chat.
  await js("localStorage.setItem(arguments[0],'overview')",'mysolar.vceo.home.'+owner.user.id+'.'+owner.company.id);
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-bar .vc-talk')"),'chat available');
  const wav=await readFile(new URL('../client/public/assets/ummukulsu-welcome.wav',import.meta.url));
  await js(`
    const api=window.Account.api, Audio=window.Audio;
    const clip=new Blob([Uint8Array.from(atob(arguments[0]),ch=>ch.charCodeAt(0))],{type:'audio/wav'});
    window.Audio=function(url){
      const audio=window.testAudio=new Audio(url);
      audio.muted=true;
      return audio;
    };
    window.turns=[];window.answers=[];
    navigator.mediaDevices.getUserMedia=async()=>{
      ${musicTrack}
      return destination.stream;
    };
    window.SpeechRecognition=class {
      processLocally=false;
      start(){window.rec=this;window.mic=true;this.onstart();}
      abort(){window.mic=false;}
      stop(){window.mic=false;this.onend();}
      say(text,final=true){
        this.onresult({results:[Object.assign([{transcript:text}],{isFinal:final})]});
        if (!this.continuous) this.stop();
      }
    };
    window.Account.api=async(path,...args)=>{
      if (path.endsWith('/sia/welcome')) return {answer:'Ready to chat again?'};
      if (path.endsWith('/sia/speech')) {
        if (args[1].voiceMode) answers.push(args[1].text);
        return clip;
      }
      if (path.endsWith('/sia/messages')) turns.push(args[1]);
      const result=await api(path,...args);
      if (path.endsWith('/sia/status')) Object.assign(result,{voicePreload:true,voiceReplies:true,voiceLanguages:['en']});
      return result;
    };
  `,wav.toString('base64'));
  const mode=async state=>waitFor(()=>js("return document.querySelector('.vc-call-body')?.dataset.state===arguments[0]",state),state);
  const talk=async text=>js('rec.say(arguments[0])',text);
  const closed=()=>waitFor(()=>js("return !document.querySelector('.vc-call')"),'returned to chat');
  const resize=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:810,deviceScaleFactor:1,mobile:true}});
  await click('.vc-bar .vc-talk');
  await waitFor(()=>js("return !!document.querySelector('.vc-voice-mode-trigger:enabled')"),'chat and microphone ready');
  await click('.vc-compose textarea');
  await type('.vc-compose textarea','My unsent draft');
  assert.equal(await js("return document.querySelector('.vc-compose textarea').value"),'My unsent draft');
  await click('.vc-voice-mode-trigger');
  await mode('listening');
  assert.equal(await js("return mic && rec.continuous && document.querySelectorAll('.vc-call-header button').length===1 && !!document.querySelector('.vc-call-header .vc-call-close') && !document.querySelector('.vc-call-actions')"),true);
  await waitFor(()=>js("return getComputedStyle(document.querySelector('.vc-voice-actor .vc-mascot')).visibility==='visible'"),'complete portrait');
  await js("window.original=rec;rec.onerror({error:'no-speech'});rec.onend()");
  await waitFor(()=>js("return mic && rec!==original && !turns.length"),'silent timeout recovers');
  await js("rec.say('Hel',false)");
  assert.equal(await js('return turns.length'),0);
  assert.equal(await js("return document.querySelector('.vc-call-status').textContent.trim()"),'Listening…');
  await shot('listening');
  await talk('Hello');
  await mode('speaking');
  assert.equal(await js("return mic && turns[0].voiceMode && turns[0].prompt==='Hello' && turns[0].useProvider && turns[0].expectedProvider==='ummukulsu' && answers[0]==='Welcome to this voice conversation.'"),true);
  assert.equal(await js("return document.querySelector('.vc-call').textContent.includes('Hello')"),false);
  await waitFor(()=>js(`
    const mascot=document.querySelector('.vc-voice-actor .vc-mascot');
    const box=mascot.getBoundingClientRect();
    return document.querySelectorAll('.vc-mascot').length===1 && !mascot.querySelector('.vc-mascot-notebook') && box.height>230 &&
      mascot.querySelector('.vc-mascot-head use').getAttribute('href').endsWith('-large') &&
      document.querySelector('.vc-call .vc-levels').dataset.live==='true' &&
      Math.abs(box.left+box.width/2-innerWidth/2)<3 &&
      Math.abs(box.top+box.height/2-innerHeight/2)<innerHeight*.15 &&
      !mascot.querySelector('.vc-mascot-mouth path').getAttribute('d').startsWith('M-39 6');
  `),'centered speaking mascot');
  await waitFor(()=>js(`
    const flower=document.querySelector('.vc-voice-actor [data-adjusting] .vc-mascot-flower');
    return !!flower && Math.abs(flower.transform.baseVal.getItem(0).matrix.b)>.08 &&
      getComputedStyle(flower.parentElement).display!=='none';
  `),'adjusting the flower in voice mode');
  await shot('speaking');
  await js("rec.say(answers[0])");
  await new Promise(resolve=>setTimeout(resolve,820));
  assert.equal(await js("return mic && !testAudio.paused && turns.length===1"),true,'no feedback from playback');
  await js("window.firstAudio=testAudio;rec.say('How are');rec.say('you?')");
  await waitFor(()=>js('return firstAudio.paused && mic'),'a new question takes the floor');
  await waitFor(()=>js('return turns.length===2 && testAudio!==firstAudio'),'new spoken reply');
  await mode('speaking');
  assert.equal(await js("return turns[1].prompt"),'How are you?');
  assert.equal(await js('return turns[1].conversationId===turns[0].conversationId'),true);
  await js('testAudio.currentTime=testAudio.duration-.18');
  await mode('listening');
  assert.equal(await js("return mic && !document.querySelector('.vc-mascot[data-adjusting]')"),true);
  await js('window.beforeSong=rec;playMusic()');
  await mode('dancing');
  assert.equal(await js('beforeSong.say("song lyrics");return !mic && track.readyState==="live"'),true);
  assert.equal(await js('return answers.length'),2,'no prerecorded greeting while dancing');
  await shot('dancing');
  await mode('speaking');
  assert.equal(await js("return mic && rec!==beforeSong && turns.length===2 && answers.length===3 && answers[2]==='Ready to chat again?' && !testAudio.paused"),true);
  await js('testAudio.currentTime=testAudio.duration-.18');
  await mode('listening');
  await resize(360);
  await shot('listening-phone');
  await js(`
    const previous=window.restoreApi=Account.api;
    Account.api=(path,...args)=>{
      if (path.endsWith('/sia/messages')) return new Promise(resolve=>{
        window.pendingSignal=args[2].signal;
        window.replyLater=()=>resolve({reply:{text:'Delayed reply'},conversationId:turns[0].conversationId});
      });
      return previous(path,...args);
    };
  `);
  await talk('Please wait');
  await mode('thinking');
  await click('.vc-call-close');
  await closed();
  assert.equal(await js('return !mic && pendingSignal.aborted'),true);
  assert.equal(await js("return document.querySelector('.vc-compose textarea').value"),'My unsent draft');
  await js("replyLater();rec.say('late event')");
  await waitFor(()=>js("return !document.querySelector('.vc-log').textContent.includes('Please wait')"),'cancelled turn removed');
  assert.equal(await js("return testAudio.paused && !document.querySelector('.vc-log').textContent.includes('Delayed reply')"),true);
  assert.equal(await js('return turns.length'),2);
  await shot('chat-phone');

  // A voice request can prepare a real draft. Opening it by voice releases
  // the microphone and still leaves the final confirmation with the user.
  await js('Account.api=restoreApi');
  await click('.vc-voice-mode-trigger');
  await mode('listening');
  await talk('Create customer Garden Works with phone 9876543210');
  await mode('speaking');
  await waitFor(()=>js("return !!document.querySelector('.vc-call-status button')"),'voice action');
  await shot('voice-review');
  await talk('Open the form');
  await closed();
  await waitFor(()=>js("return document.querySelector('.vc-owner-dialog input[name=name]')?.value==='Garden Works'"),'voice prepared the correct form');
  assert.equal(await js('return mic'),false);
  assert.equal((await owner.request('/companies/current/operations/list/contacts')).data.total,0);
  await waitFor(()=>js("const dialog=document.querySelector('.vc-owner-dialog');return dialog.getAnimations().length===0 && getComputedStyle(dialog).opacity==='1'"),'voice review ready');
  await shot('voice-customer');
  await click('.vc-owner-confirm');
  await waitFor(()=>js("return !!document.querySelector('.vc-owner-receipt')"),'confirmed voice action');
  assert.equal((await owner.request('/companies/current/operations/list/contacts')).data.items[0].phone,'9876543210');

  // Drive the real audio worklet with a synthetic microphone track,
  // without microphone access, network transcription or a paid provider.
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-bar .vc-talk')"),'new voice session');
  await js(`
    const api=window.Account.api,Audio=window.Audio;
    const clip=new Blob([Uint8Array.from(atob(arguments[0]),ch=>ch.charCodeAt(0))],{type:'audio/wav'});
    window.Audio=function(url){
      const audio=window.testAudio=new Audio(url);
      audio.muted=true;
      return audio;
    };
    window.recordings=[];window.opens=0;window.historyLoads=0;window.questions=[];window.spoken=[];window.translations=[];
    navigator.mediaDevices.getUserMedia=async ()=>{
      opens++;
      if(window.deny) throw new DOMException('blocked','NotAllowedError');
      ${musicTrack}
      window.speakTone=()=>{
        const tone=context.createOscillator();
        tone.connect(destination);
        tone.start(context.currentTime+.25);
        tone.stop(context.currentTime+1);
      };
      speakTone();
      return destination.stream;
    };
    window.Account.api=async(path,method,body,options)=>{
      if (path.endsWith('/sia/welcome')) return {answer:body.language==='hi'?'क्या हम फिर से बात करें?':'Ready to chat again?'};
      if (path.includes('/sia/history/chats?')) historyLoads++;
      if (path.endsWith('/sia/speech')) {
        spoken.push(body);
        if (body.text.startsWith('An inverter')) await new Promise(resolve=>{window.finishSynthesis=resolve;});
        return clip;
      }
      if (path.endsWith('/sia/translate')) {
        translations.push(body);
        return {translation:'मैं आपकी मदद कर सकती हूँ।'};
      }
      if (path.endsWith('/sia/transcribe')){
        recordings.push({confirmed:body.confirm,bytes:atob(body.pcm).length,state:track.readyState,preferred:body.preferredLanguage,
          auto:body.language==='auto' && body.voiceMode && body.expectedProvider==='whisper'});
        if (recordings.length===3) return {text:'Can you speak in my name?',language:'en'};
        if (recordings.length===4) return {text:'What is my name?',language:'en'};
        if (recordings.length===5) return {text:'Switch back to English',language:'en'};
        if (recordings.length===6) return {text:'How does solar work?',language:'en'};
        if (recordings.length===7) return {text:'Can you speak in Chinese?',language:'en'};
        if (recordings.length===8) return {text:'How are you?',language:'en'};
        return recordings.length===1 ? {text:'നമസ്കാരം',language:'ml'} : {text:'मेरी सौर योजना',language:'hi'};
      }
      if (path.endsWith('/sia/messages')){
        questions.push(body);
        const text=['ഹായ്! എന്താണ് വേണ്ടത്?', 'I can help you.', 'ശരി, നമുക്ക് മലയാളത്തിൽ സംസാരിക്കാം.',
          'പേര് എനിക്കറിയില്ല.', 'Sure, let’s speak in English.',
          'Solar panels turn sunlight into electricity. An inverter makes that electricity usable in your home.',
          '当然可以！我们可以用中文聊天。你想聊什么？','我很好，谢谢你的关心！'][questions.length-1];
        return {conversationId:body.conversationId,createdAt:new Date().toISOString(),reply:{text,provider:'ummukulsu'}};
      }
      const result=await api(path,method,body,options);
      if(path.endsWith('/sia/status')) Object.assign(result,{providerAvailable:true,enabled:true,provider:'ummukulsu',
        voiceTranscriber:'whisper',translationAvailable:true,voiceReplies:true,voiceLanguages:['ml','hi','en','zh'],voicePreload:false});
      return result;
    };
  `,wav.toString('base64'));
  await click('.vc-bar .vc-talk');
  await waitFor(()=>js("return !!document.querySelector('.vc-voice-mode-trigger:enabled')"),'recording ready');
  await click('.vc-voice-mode-trigger');
  await mode('listening');
  await waitFor(()=>js("return +document.querySelector('.vc-call-body').style.getPropertyValue('--signal')>.3"),'live microphone level');
  await js('window.beforeTurns=historyLoads');
  await shot('recording-phone');
  await mode('speaking');
  assert.equal(await js("return recordings.length===1 && recordings[0].confirmed && recordings[0].bytes>3200 && recordings[0].state==='live' && questions[0].prompt==='നമസ്കാരം'"),true);
  assert.equal(await js("return questions[0].voiceLanguage==='ml' && spoken[0].language==='ml' && translations.length===0"),true);
  assert.equal(await js("return !document.querySelector('.vc-call [aria-haspopup],.vc-call-status > span')"),true);
  await js("testAudio.currentTime=testAudio.duration-.18");
  await mode('listening');
  await js('speakTone()');
  await waitFor(()=>js("return questions[1]?.prompt==='मेरी सौर योजना' && recordings.length===2 && opens===1"),'second turn uses the same stream');
  await mode('speaking');
  assert.equal(await js("return recordings.every(r=>r.auto) && [...questions,...spoken,...translations].every(r=>r.voiceMode)"),true);
  assert.equal(await js("return questions[1].voiceLanguage==='hi' && spoken[1].language==='hi' && spoken[1].text==='मैं आपकी मदद कर सकती हूँ।' && translations.length===1"),true);
  await js('testAudio.currentTime=testAudio.duration-.18');
  await mode('listening');
  await js('playMusic()');
  await mode('dancing');
  await waitFor(()=>js(`
    const mascot=document.querySelector('.vc-voice-actor .vc-mascot');
    if(!mascot?.hasAttribute('data-adjusting')) return false;
    const pose=['stance','head','arm','step-left','step-right'].map(part=>mascot.querySelector('.vc-mascot-'+part).style.transform);
    window.firstPose??=pose;
    return pose.every((transform,i)=>transform && transform!==firstPose[i]);
  `),'alternating steps, arm and head motion');
  await shot('dancing-phone');
  await mode('speaking');
  assert.equal(await js(`
    return opens===1 && recordings.length===2 && questions.length===2 && translations.length===1 &&
      spoken.length===3 && spoken[2].language==='hi' && spoken[2].text==='क्या हम फिर से बात करें?' && spoken[2].voiceMode &&
      !!document.querySelector('.vc-voice-actor .vc-mascot-mouth') && !document.querySelector('.vc-mascot-step-left');
  `),true,'only a localized spoken offer follows the music');
  await js('testAudio.currentTime=testAudio.duration-.18');
  await mode('listening');
  await click('.vc-call-captions');
  for (const [index,language,prompt] of [[2,'ml','Can you speak in Malayalam?'],[3,'ml','What is my name?'],[4,'en','Switch back to English']]) {
    await js('speakTone()');
    await mode('speaking');
    assert.equal(await js(`
      const i=arguments[0],lang=arguments[1];
      return questions[i].prompt===arguments[2] && questions[i].voiceLanguage===lang &&
        spoken[i+1].language===lang && opens===1 &&
        document.querySelector('.vc-call-languages button[aria-pressed=true]').dataset.language===lang &&
        document.querySelector('.vc-call-caption').textContent===spoken[i+1].text;
    `,index,language,prompt),true);
    if (index===2) await shot('malayalam-phone');
    await js('testAudio.currentTime=testAudio.duration-.18');
    await mode('listening');
  }
  assert.equal(await js("return recordings[3].preferred==='ml' && recordings[4].preferred==='ml' && translations.length===1"),true);
  await click('.vc-call-languages [data-language=auto]');
  assert.equal(await js("return document.querySelector('.vc-call-languages [data-language=auto]').getAttribute('aria-pressed')"),'true');
  await js('speakTone()');
  await mode('speaking');
  assert.equal(await js("return !!window.finishSynthesis && spoken[6].text==='Solar panels turn sunlight into electricity.' && !testAudio.paused"),true);
  await js("window.firstPart=testAudio.src; finishSynthesis();testAudio.currentTime=testAudio.duration-.18");
  await waitFor(()=>js("return testAudio.src!==firstPart && !testAudio.paused && testAudio.duration>0"),'second section plays');
  await js('testAudio.currentTime=testAudio.duration-.18');
  await mode('listening');
  for (const index of [6,7]) {
    await js('speakTone()');
    await mode('speaking');
    assert.equal(await js(`
      const i=arguments[0];
      return questions[i].voiceLanguage==='zh' && spoken[i+2].language==='zh' &&
        !recordings[i].preferred && translations.length===1 && opens===1 &&
        document.querySelector('.vc-call-languages button[aria-pressed=true]').dataset.language==='zh';
    `,index),true,'Mandarin voice follows the switch and a subsequent question');
    if (index===6) await shot('chinese-phone');
    await js('testAudio.currentTime=testAudio.duration-.18');
    await mode('listening');
  }
  await click('.vc-call-languages [data-language=auto]');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',params:{features:[{name:'prefers-reduced-motion',value:'reduce'}]}});
  await js('playMusic()');
  await mode('dancing');
  assert.equal(await js("return !document.querySelector('.vc-voice-actor .vc-mascot-stance').style.transform"),true);
  assert.equal(await js("return historyLoads===beforeTurns"),true);
  await click('.vc-call-close');
  await closed();
  assert.equal(await js("return track.readyState==='ended' && testAudio.paused"),true);
  await js('window.deny=true');
  await click('.vc-voice-mode-trigger');
  await waitFor(()=>js("return document.querySelector('.vc-call [role=alert]')?.textContent.includes('microphone')"),'permission denied');
  await js('window.deny=false');
  await click('.vc-call-retry');
  await mode('listening');
  await js("Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))");
  await closed();
  assert.equal(await js("return track.readyState==='ended' && recordings.length===8 && spoken.length===10"),true);
});
