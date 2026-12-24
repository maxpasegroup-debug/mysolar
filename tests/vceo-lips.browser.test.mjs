import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Read aloud coordinates the composer mascot’s lips, eyes, head and hands with playback',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  mockChatModel(t,()=> 'MY SOLAR is here for solar questions.');
  const {as,go,wd,js,click,shot,type}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/chat-lips'
  });
  const owner=app.client();
  await owner.register('chat-lips-owner');
  await owner.createCompany('chat-lips');
  await as(owner);
  // Exercise the explicit workspace preference so the audio fixtures can be
  // installed before opening chat. A new workspace defaults to chat.
  await js("localStorage.setItem(arguments[0],'overview')",'mysolar.vceo.home.'+owner.user.id+'.'+owner.company.id);
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-bar .vc-talk')"),'chat available');
  // Hold back the clip to check loading, then play a real WAV through Chrome.
  const wav=await readFile(new URL('../client/public/assets/ummukulsu-welcome.wav',import.meta.url));
  await js(`
    const api=window.Account.api, Audio=window.Audio;
    const clip=new Blob([Uint8Array.from(atob(arguments[0]),ch=>ch.charCodeAt(0))],{type:'audio/wav'});
    window.Audio=function(url){
      const audio=window.testAudio=new Audio(url);
      audio.muted=true;
      return audio;
    };
    window.Account.api=async(path,...args)=>{
      if (path.endsWith('/sia/speech')) return new Promise(resolve=>{
        window.spokenClip=args[1].text;
        window.playClip=()=>resolve(clip);
      });
      const result=await api(path,...args);
      if (path.endsWith('/sia/status')) Object.assign(result,{voicePreload:false,voiceReplies:true,voiceLanguages:['en']});
      return result;
    };
  `,wav.toString('base64'));
  await click('.vc-bar .vc-talk');
  await type('.vc-compose textarea','i need a python code for adding two numbers');
  await click('.vc-send[data-ready=true] button');
  const play='.vc-message.vceo button[aria-label="Read aloud"]';
  const stop='.vc-message.vceo button[aria-label="Stop reading"]';
  const lips=()=>js("return document.querySelector('.vc-compose .vc-mascot-mouth path')?.getAttribute('d')||null");
  await click(play);
  await waitFor(()=>js("return window.spokenClip==='MY SOLAR is here for solar questions.'"),'reads exactly the generated response');
  assert.equal(await js("return document.querySelector('.vc-message.vceo').textContent.includes(spokenClip)"),true);
  await waitFor(()=>js(`
    const icon=document.querySelector('.vc-compose .vc-mascot');
    return !!window.playClip && icon?.getBoundingClientRect().height>0 && document.querySelectorAll('.vc-mascot').length===1 &&
      document.activeElement!==document.querySelector('.vc-compose textarea');
  `),'visible mascot with empty unfocused composer');
  const closed=await lips();
  assert.ok(closed);
  assert.equal(await js("return getComputedStyle(document.querySelector('.vc-mascot-arm')).animationName"),'none');
  assert.equal(await js("return document.querySelector('.vc-mascot').style.getPropertyValue('--speech-arm')"),'');
  assert.equal(await js("return !!document.querySelector('.vc-mascot[data-adjusting]')"),false);
  await shot('waiting');
  await js(`
    const part=name=>document.querySelector('.vc-mascot-'+name);
    window.observed={top:Infinity,bottom:-Infinity,gaze:0};
    const eyes=()=>new DOMMatrixReadOnly(getComputedStyle(part('gaze')).transform);
    const before=eyes();
    function watch(){
      if (!part('mouth')) return;
      const pupil=eyes();
      observed.gaze=Math.max(observed.gaze,Math.hypot(pupil.e-before.e,pupil.f-before.f));
      const palm=new DOMPoint(1018,455).matrixTransform(part('hand').getCTM());
      const height=document.querySelector('.vc-mascot').getBoundingClientRect().height;
      observed.top=Math.min(observed.top,palm.y/height);
      observed.bottom=Math.max(observed.bottom,palm.y/height);
      const angle=name=>Math.abs(parseFloat(getComputedStyle(part(name)).rotate));
      if (angle('arm')>2 && angle('hand')>2) observed.gesture=true;
      if (angle('stance')>.1 && angle('head')>.3) observed.tilt=true;
      if (Number(part('blink').getAttribute('opacity'))>.9) observed.blink=true;
      if (parseFloat(getComputedStyle(part('head')).translate.split(' ')[1])>3) observed.nod=true;
      if (part('flower').getCTM() && part('flower').getBoundingClientRect().width>0) {
        const wrist=new DOMPoint(0,0).matrixTransform(part('cuff').getCTM()).matrixTransform(part('stance').getCTM().inverse());
        if (wrist.x<250 || wrist.x>460) observed.outside=true;
        const tip=new DOMPoint(388,1035).matrixTransform(part('fingers').getScreenCTM());
        const petal=new DOMPoint(282,510).matrixTransform(part('flower').getScreenCTM());
        if (Math.hypot(tip.x-petal.x,tip.y-petal.y)<1 && Math.abs(part('flower').transform.baseVal.getItem(0).matrix.b)>.1)
          observed.adjusted=true;
      }
      requestAnimationFrame(watch);
    }
    watch();
    window.playClip();
  `);
  const moving=()=>waitFor(async()=>{const shape=await lips();return shape && shape!==closed && shape;},'moving lips');
  const first=await moving();
  await waitFor(async()=>{const shape=await lips();return shape && shape!==first && shape!==closed;},'changing lip shape');
  await waitFor(()=>js('return observed.gesture && observed.tilt && observed.nod'),'speech gestures');
  await waitFor(()=>js('return observed.adjusted'),'fingertip touches the turning flower');
  await shot('speaking');
  await js('testAudio.pause()');
  await waitFor(async()=>await lips()===closed,'relaxed lips while paused');
  await waitFor(()=>js(`
    return !document.querySelector('.vc-mascot[data-adjusting]') && ['head','stance','arm','hand'].every(part=>
      parseFloat(getComputedStyle(document.querySelector('.vc-mascot-'+part)).rotate)===0);
  `),'relaxed body while paused');
  assert.equal(await js("return Boolean(observed.outside)"),false,'wrist stays in front of the cape throughout the gesture');
  await js('void testAudio.play()');
  await moving();
  await waitFor(()=>js('return observed.blink'),'blink during a phrase');
  await waitFor(()=>js('return observed.gaze>6 && observed.bottom-observed.top>.14'),
    'a visible hand lift and a change in gaze without any pointer input');
  await click(stop);
  await waitFor(()=>js("return !!document.querySelector('.vc-bar .vc-mascot') && testAudio.paused"),'stopped and returned to header');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:840,deviceScaleFactor:1,mobile:true}});
  await waitFor(()=>js(`
    const layout=document.querySelector('.vc-chat-layout');
    return layout.dataset.rail==='false' && !layout.getAnimations().length;
  `),'mobile layout settled');
  await click(play);
  await moving();
  await shot('mobile-speaking');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',params:{features:[{name:'prefers-reduced-motion',value:'reduce'}]}});
  await waitFor(()=>js(`
    const mouth=document.querySelector('.vc-compose .vc-mascot-mouth');
    return !!mouth && getComputedStyle(mouth).display==='none' && !testAudio.paused &&
      !document.querySelector('.vc-mascot[data-adjusting]') &&
      getComputedStyle(document.querySelector('.vc-mascot-blink')).display==='none' &&
      !document.querySelector('.vc-mascot').style.getPropertyValue('--speech-arm');
  `),'reduced motion leaves audio playing');
  await type('.vc-compose textarea','Draft');
  assert.equal(await js("return document.querySelector('.vc-mascot').dataset.notes==='true'"),false,
    'typing during playback leaves the speaking hands free');
  // Cleanup resets the element (including .ended) once the event fires.
  await js(`
    testAudio.addEventListener('ended',()=>{window.finishedClip=true;},{once:true});
    testAudio.currentTime=testAudio.duration-.2;
  `);
  await waitFor(()=>js(`
    return window.finishedClip && !document.querySelector('.vc-mascot-mouth') &&
      document.querySelector('.vc-compose .vc-mascot')?.getBoundingClientRect().height>0 &&
      document.querySelector('.vc-compose textarea').value==='Draft';
  `),'typing mascot restored on natural end');
});
