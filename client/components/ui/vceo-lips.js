import {flowerGesture} from './vceo-flower.js';
import {voiceMeter} from './vceo-playback.js';

const closed = {open:0,round:0};
const clamp = n=>Math.min(1,Math.max(0,n));

// The speech endpoint emits 16-bit mono PCM in a canonical 44-byte WAV header.
// Read a short window around the playback cursor, without routing sound through
// another AudioContext or waiting for analysis before starting the speaker.
export function wavMouth(buffer) {
  const wav = new DataView(buffer);
  if (wav.byteLength<46 || wav.getUint32(0)!==0x52494646 || wav.getUint32(8)!==0x57415645 ||
      wav.getUint32(36)!==0x64617461 || wav.getUint16(20,true)!==1 ||
      wav.getUint16(22,true)!==1 || wav.getUint16(34,true)!==16) return ()=>closed;
  const rate = wav.getUint32(24,true);
  const count = Math.floor((wav.byteLength-44)/2);
  const span = Math.round(rate*.044);
  if (rate<8000 || rate>96000) return ()=>closed;
  return seconds=>{
    // Anticipate the sound slightly to compensate for smoothing the jaw.
    const start = Math.max(0,Math.floor((seconds+.008)*rate));
    const end = Math.min(count,start+span);
    if (start>=end) return closed;
    let energy=0,changes=0,previous=wav.getInt16(44+2*start,true);
    for (let index=start;index<end;index++) {
      const sample=wav.getInt16(44+2*index,true);
      energy+=sample*sample;
      changes+=(sample-previous)**2;
      previous=sample;
    }
    const rms=Math.sqrt(energy/(end-start))/32768;
    if (rms<.006) return closed;
    // Rapid sample changes correspond to brighter sounds. Spread the lips
    // for those, narrow them for hiss, and round them on darker vowels.
    const brightness=Math.sqrt(changes/energy)*rate/(2*Math.PI);
    const open=clamp((rms-.006)/.19)**.62 * (1-.78*clamp((brightness-1350)/1800));
    return {open,round:clamp((900-brightness)/490)*clamp(open*2)};
  };
}

// System voices expose word boundaries instead of samples. Re-anchor the
// estimate on each word when available, including after a device pause.
function deviceMouth({speech,started},signal) {
  let origin=started, offset=0, pausedAt=null;
  speech.addEventListener('boundary',event=>{
    origin=performance.now();
    offset=event.charIndex;
  },{signal});
  speech.addEventListener('pause',()=>{pausedAt=performance.now();},{signal});
  speech.addEventListener('resume',()=>{
    if (pausedAt!==null) origin+=performance.now()-pausedAt;
    pausedAt=null;
  },{signal});
  return now=>{
    if (pausedAt!==null) return closed;
    const position=Math.max(0,now-origin)*.013*(speech.rate || 1);
    const letter=speech.text[offset+Math.floor(position)] || '';
    if (/[\s.,!?…।mpb]/i.test(letter)) return closed;
    const open=.17+.68*Math.sin(Math.PI*position/3)**2;
    return {open,round:/[ouwोुूൊോുൂொோுூ]/i.test(letter) ? .85 : 0};
  };
}

// Work in coordinates aligned to the original tilted smile. The upper lip
// barely moves while the jaw drops and the corners draw in on rounded sounds.
export function mouthPath(open,round) {
  const width=39+8*open-23*round;
  const top=16-7*open-9*round;
  const bottom=22+36*open-5*round;
  const corner=6-5*open+19*round;
  const lower=corner+.61*(bottom-corner);
  return 'M'+(-width)+' '+corner+
    'C'+(-width)+' '+(corner-7)+' '+(-width*.68)+' '+top+' 0 '+top+
    'S'+width+' '+(corner-7)+' '+width+' '+corner+
    'C'+width+' '+lower+' '+(width*.56)+' '+bottom+' 0 '+bottom+
    'S'+(-width)+' '+lower+' '+(-width)+' '+corner+'Z';
}

function ease(value) {
  const t=clamp(value);
  return t*t*(3-2*t);
}
function pulse(age,rise,fall) {
  return age<rise ? ease(age/rise) : 1-ease((age-rise)/fall);
}

// Syllables move the lips. Only a fresh phrase or a rise above the recent
// vocal level earns a nod, and the hand accents a smaller subset of those.
export function speechMotion(random=Math.random,nextAdjustment={current:0}) {
  let previous=0,level=0,lastSound=-Infinity;
  let beat=-Infinity,gesture=-Infinity,blink=-Infinity;
  let nextBeat=0,nextGesture=0,nextBlink=null;
  let emphasis=0,lift=0,bend=0,side=0,lean=0;
  let adjust=-Infinity;
  return (now,open,canAdjust=false,remaining=Infinity)=>{
    const dt=Math.max(0,now-previous);
    previous=now;
    const gap=now-lastSound;
    if (open>.18 && now>=nextBeat && (gap>115 || open>level+.19 || now-gesture>2050)) {
      beat=now;
      nextBeat=now+620+random()*440;
      emphasis=.55+.45*open;
      if (now>=nextGesture) {
        gesture=now;
        nextGesture=now+1160+random()*460;
        // Start beside the skirt. Alternate a lifted hand and an open palm
        // directed toward the message, with the wrist turning after the arm.
        const raise=lift<65;
        lift=raise ? 70+random()*21 : 33+random()*22;
        bend=raise ? 19+random()*11 : 30+random()*11;
        side=(side>0 ? -1 : 1)*(.55+random()*.45);
      }
    }
    level+=(open-level)*(1-Math.exp(-dt/265));
    if (open>.08) {
      lastSound=now;
      nextBlink??=now+1600+random()*1200;
      // Prefer softer syllables for a quick close and slower reopening.
      if (now>=nextBlink && (open<.4 || now>nextBlink+650)) {
        blink=now;
        nextBlink=now+2450+random()*2600;
      }
    }
    const active=1-ease((now-lastSound-120)/410);
    // Let the opening wave finish before the other hand lifts. Leave
    // enough audio for a full return, even on a multi-clip reply.
    if (canAdjust && open>.15 && now>=nextAdjustment.current && remaining>=3520) {
      adjust=now+620+random()*280;
      nextAdjustment.current=now+16000+random()*8000;
    }
    if (!canAdjust && now<adjust) adjust=-Infinity;
    const age=now-adjust;
    const reach=ease(age/860)*(1-ease((age-1530)/940));
    // Touch, nudge and release. The petal springs back just after the hand
    // starts to leave. A pause lets a started gesture finish at its own pace.
    const twist=ease((age-925)/270)*(1-ease((age-1300)/355))-.12*pulse(age-1655,155,265);
    lean+=(side-lean)*(1-Math.exp(-Math.min(dt,60)/330));
    const nod=emphasis*(pulse(now-beat,135,240)-.24*pulse(now-beat-240,160,220));
    return {
      nod:active*nod*21*(1-.76*reach)+reach*10,
      tilt:active*(3.4*lean-2.6*nod)*(1-.8*reach)-reach*4.5,
      lean:active*lean*1.35,
      arm:-active*lift*pulse(now-gesture,340,625)*(1-.85*reach),
      wrist:-active*bend*pulse(now-gesture-75,300,665)*(1-.85*reach),
      reach,twist,returning:age>=1530 && reach>0 ? 1 : 0,
      blink:pulse(now-blink,68,125)
    };
  };
}

// Local eye coordinates. The upper lid travels farther than the lower one.
// Both meet on the same smiling curve when the blink is fully closed.
function eyelidPaths(blink) {
  const top=-92+115*blink;
  const bottom=85-62*blink;
  const lash='M-67 0C-51 '+top+' 51 '+top+' 67 0';
  const lids='M-90 -90H90V90H-90Z'+lash+'C51 '+bottom+' -51 '+bottom+' -67 0Z';
  return {lash,lids};
}

function eyelids(eyes) {
  const lids=eyes.querySelector('.vc-mascot-lids');
  const lash=eyes.querySelector('.vc-mascot-lash');
  let lastBlink=0;
  return blink=>{
    if (lastBlink===blink) return;
    lastBlink=blink;
    eyes.setAttribute('opacity',clamp(blink*4));
    if (!blink) return;
    const shape=eyelidPaths(blink);
    lids.setAttribute('d',shape.lids);
    lash.setAttribute('d',shape.lash);
  };
}

// No continuous frame loop while waiting for input. The speech controller
// takes over the same eyelids when a voice clip starts playing.
export function idleBlinks(svg) {
  const paint=eyelids(svg.querySelector('.vc-mascot-blink'));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let timer,frame;
  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    paint(0);
  }
  function schedule() {
    stop();
    if (reduced.matches || document.hidden) return;
    timer=setTimeout(()=>{
      const start=performance.now();
      function draw(now) {
        if (now-start>=193) return schedule();
        paint(pulse(now-start,68,125));
        frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    },2100+Math.random()*2700);
  }
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
  schedule();
  return ()=>{
    reduced.removeEventListener('change',schedule);
    document.removeEventListener('visibilitychange',schedule);
    stop();
  };
}

function animateGestures(svg,paint,motion,flower) {
  return (now,open,playing,remaining)=>{
    const {nod,tilt,lean,arm,wrist,blink,reach,twist,returning}=motion(now,open,playing && flower.ready(),remaining);
    flower.draw(reach,twist,returning>0);
    svg.style.setProperty('--speech-nod',nod.toFixed(1)+'px');
    svg.style.setProperty('--speech-tilt',tilt.toFixed(2)+'deg');
    svg.style.setProperty('--speech-lean',lean.toFixed(2)+'deg');
    svg.style.setProperty('--speech-arm',arm.toFixed(1)+'deg');
    svg.style.setProperty('--speech-wrist',wrist.toFixed(1)+'deg');
    paint(blink);
  };
}

export function animateSpeech(path,source,motion) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const svg=path.ownerSVGElement;
  const paint=eyelids(svg.querySelector('.vc-mascot-blink'));
  const flower=flowerGesture(svg);
  const gesture=animateGestures(svg,paint,motion,flower);
  const meter=source?.levels?.current && voiceMeter(source.levels.current);
  let frame,events;
  function stop() {
    events?.abort();
    cancelAnimationFrame(frame);
    path.setAttribute('d',mouthPath(0,0));
    paint(0);
    meter?.clear();
    flower.rest();
    for (const name of ['nod','tilt','lean','arm','wrist']) svg.style.removeProperty('--speech-'+name);
  }
  function start() {
    stop();
    if (!source || reduced.matches) return;
    events=new AbortController();
    const {signal}=events;
    let open=0,round=0,last=performance.now();
    function follow(pose) {
      if (signal.aborted) return;
      function draw(now) {
        const target=pose(now);
        const audio=source.audio;
        const remaining=audio ? (audio.duration-audio.currentTime)*1000/audio.playbackRate :
          source.speech.text.length*75/(source.speech.rate || 1)-(now-source.started);
        gesture(now,target.open,!source.welcome && (!audio || (!audio.paused && !audio.ended)),remaining);
        const blend=1-Math.exp(-Math.max(0,now-last)/32);
        last=now;
        open+=(target.open-open)*blend;
        round+=(target.round-round)*blend;
        meter?.draw(open,now);
        if (open<.01 && !target.open) open=round=0;
        const shape=mouthPath(Math.round(open*100)/100,Math.round(round*100)/100);
        if (path.getAttribute('d')!==shape) path.setAttribute('d',shape);
        frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    }
    if (source.speech) return follow(deviceMouth(source,signal));
    const {audio,blob}=source;
    blob.arrayBuffer().then(buffer=>{
      const sample=wavMouth(buffer);
      follow(()=>audio.paused || audio.ended || audio.readyState<3 ? closed : sample(audio.currentTime));
    }).catch(()=>{}); // A missing visual cue must never interrupt audio.
  }
  reduced.addEventListener('change',start);
  start();
  return ()=>{
    reduced.removeEventListener('change',start);
    stop();
  };
}
