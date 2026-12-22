import {turnDetector} from './vceo-playback.js';
import {musicDetector} from './vceo-music.js';

const words=text=>text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];

// Only compare with the answer currently audible (plus its short acoustic
// tail). A deliberate question about that answer must still get through.
export function isEcho(text,answer) {
  if (!answer) return false;
  const heard=words(text);
  if (!heard.length) return true;
  const spoken=words(answer);
  if ((' '+spoken.join(' ')+' ').includes(' '+heard.join(' ')+' ')) return true;
  if (heard.length<5) return false;
  let matched=0,index=0;
  for (const word of heard) {
    const at=spoken.indexOf(word,index);
    if (at!==-1) {matched++; index=at+1;}
  }
  return matched/heard.length>=.85;
}

// A browser may end recognition after silence even in continuous mode.
// Preserve final phrases across those restarts, but never submit an interim
// guess or start a second recognizer for the same session.
export function liveDictation(Recognition,language,{signal,ready,preview,submit,fail,audible}) {
  const originalLanguage=language;
  let input,flush,restart,watchdog,failures=0,suspended=false;
  let pending=[],reference='';
  function stop() {
    clearTimeout(flush);
    clearTimeout(restart);
    clearTimeout(watchdog);
    const old=input;
    input=null;
    if (old) old.abort();
  }
  signal.addEventListener('abort',stop,{once:true});
  function finish() {
    clearTimeout(flush);
    clearTimeout(watchdog);
    if (!pending.length || signal.aborted) return;
    const text=pending.join(' ');
    pending=[];
    // Compare the entire turn against what was playing when we heard it.
    // A short final fragment like "you?" can occur in either person's speech.
    submit(text,reference);
    reference='';
  }
  function waitForFinal() {
    clearTimeout(flush);
    clearTimeout(watchdog);
    watchdog=setTimeout(()=>input?.stop(),2200);
  }
  function connect() {
    if (signal.aborted) return;
    let rec;
    try {
      rec=new Recognition();
      if (!('processLocally' in rec)) return fail('On-device dictation is unavailable. Try recording or type your message.');
      rec.processLocally=true;
    }
    catch {return fail('Live dictation is unavailable. Check your microphone and try again.');}
    input=rec;
    rec.lang=language;
    rec.continuous=true;
    rec.interimResults=true;
    rec.maxAlternatives=1;
    rec.onstart=()=>{if (input===rec) ready();};
    rec.onspeechstart=()=>{
      if (input===rec && pending.length) waitForFinal();
    };
    rec.onresult=event=>{
      if (input!==rec) return;
      failures=0;
      clearTimeout(watchdog);
      clearTimeout(flush);
      if (!pending.length) reference=audible();
      const interim=[];
      for (const result of Array.from(event.results).slice(event.resultIndex || 0)) {
        const text=result[0]?.transcript?.trim();
        if (!text) continue;
        (result.isFinal ? pending : interim).push(text);
      }
      const text=[...pending,...interim].join(' ');
      if (text) preview(text,!interim.length);
      if (interim.length) waitForFinal();
      else if (pending.length) flush=setTimeout(finish,320);
    };
    function reconnect(delay) {
      if (input!==rec) return;
      input=null;
      clearTimeout(watchdog);
      if (pending.length) {
        clearTimeout(flush);
        flush=setTimeout(finish,320);
      }
      restart=setTimeout(connect,delay);
    }
    rec.onend=()=>reconnect(200);
    rec.onerror=event=>{
      if (input!==rec) return;
      const code=event.error;
      // Some browsers have only one local speech pack. Keep the reply
      // language and continue listening with the previously available pack.
      if (code==='language-not-supported' && language!==originalLanguage) {
        language=originalLanguage;
        return reconnect(100);
      }
      if (code==='no-speech') return reconnect(300);
      if ((code==='network' || code==='aborted') && ++failures<=3) return reconnect(400*failures);
      fail({
        'not-allowed':'Allow microphone access, then try again.',
        'service-not-allowed':'Live dictation is disabled in this browser.',
        'audio-capture':'No microphone was found. Check your audio input.',
        'language-not-supported':'This browser can’t recognize speech in your current language.',
        network:'Live dictation couldn’t connect. Check your connection and try again.'
      }[code] || 'Couldn’t start live dictation. Check your microphone and try again.');
    };
    try {rec.start();} catch {rec.onerror({error:'audio-capture'});}
  }
  connect();
  // Discard pending lyrics, including any delayed results from the old
  // recognizer. A restart after music still belongs to this same dialog.
  return {
    setLanguage(locale) {
      if (language===locale) return;
      language=locale;
      stop();
      pending=[];
      reference='';
      if (!suspended) connect();
    },
    suspend() {suspended=true;stop(); pending=[]; reference='';},
    resume() {suspended=false;if (!input) connect();}
  };
}

// Keep only a short lead-in while waiting. Speech is bounded independently
// of the time the microphone has been open. The server accepts 45 s per clip.
export function speechWindows(rate,onTurn) {
  let detect=turnDetector(),frames=[],clock=0,tooLong=false,reference='',quietFrames=0;
  // The worklet delivers 40 ms blocks, independent of UI frame rate.
  return (frame,playing,answer='',rms=volume(frame))=>{
    clock+=1000*frame.length/rate;
    const done=detect(rms,clock,playing);
    quietFrames=detect.quiet() ? quietFrames+1 : 0;
    if (detect.heard() && answer) reference=answer;
    if (!tooLong) {
      frames.push(frame);
      if (!detect.heard() && frames.length>12) frames.shift();
      if (frames.length>3000) {frames=[];tooLong=true;}
    }
    if (done) {
      // Leave a little trailing silence to protect soft consonants.
      const trim=Math.max(0,quietFrames-Math.ceil(.2*rate/frame.length));
      onTurn(tooLong ? null : frames.slice(0,frames.length-trim),reference);
      reference='';
      frames=[];
      tooLong=false;
      quietFrames=0;
      detect=turnDetector();
    }
    return rms;
  };
}

function volume(frame) {
  let energy=0;
  for (const sample of frame) energy+=sample*sample;
  return Math.sqrt(energy/frame.length);
}

export function pcmBase64(samples) {
  const pcm=new DataView(new ArrayBuffer(samples.length*2));
  for (let i=0;i<samples.length;i++)
    pcm.setInt16(i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
  const bytes=new Uint8Array(pcm.buffer);
  let binary='';
  for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}

// Serialize transcription so slow responses cannot reorder two questions.
// Keep the audible reference from capture time, even if playback has since ended.
export function transcriptionQueue({signal,transcribe,submit,notice}) {
  const queue=[];
  let running=false;
  signal.addEventListener('abort',()=>{queue.length=0;},{once:true});
  return async (frames,reference)=>{
    if (signal.aborted) return;
    if (!frames) return notice('Please ask a shorter question.');
    if (queue.length>=3) return notice('I’m still catching up. Please repeat your last question.');
    queue.push({frames,reference});
    if (running) return;
    running=true;
    while (queue.length && !signal.aborted) {
      const next=queue.shift();
      try {
        const parts=[];
        let language,longest=0;
        // At most 44 seconds per request. Keep the last second with its
        // preceding words, so the server never receives a tiny final clip.
        while (next.frames.length && !signal.aborted) {
          const section=next.frames.splice(0,next.frames.length>1100 ? 1000 : next.frames.length);
          const samples=new Float32Array(section.length*section[0].length);
          section.forEach((frame,index)=>samples.set(frame,index*frame.length));
          const result=await transcribe(pcmBase64(samples));
          const text=(typeof result==='string' ? result : result?.text)?.trim();
          if (!text) continue;
          parts.push(text);
          if (result.language && text.length>longest) {
            longest=text.length;
            language=result.language;
          }
        }
        if (signal.aborted) break;
        if (!parts.length) notice('I missed that. Please say it again.');
        else submit(parts.join(' '),next.reference,language);
      } catch (error) {
        if (!signal.aborted) notice(error.code ? error.message : 'I missed that. Please say it again.');
      }
    }
    running=false;
  };
}

export async function liveRecording({signal,ready,playing,audible,level,transcribe,submit,fail,notice,
  busy,music}) {
  let mic,context,node;
  function stop() {
    if (node) {node.port.onmessage=null;node.port.close();node.disconnect();}
    mic?.getTracks().forEach(track=>track.stop());
    context?.close().catch(()=>{});
  }
  function failed(message) {
    if (signal.aborted) return;
    // With browser dictation the worklet only monitors for music. Keep
    // recognition working if the optional microphone tap isn't available.
    if (transcribe) return fail(message);
    signal.removeEventListener('abort',stop);
    stop();
    music(null,true);
  }
  signal.addEventListener('abort',stop,{once:true});
  try {
    context=new AudioContext({sampleRate:16000});
    await context.resume();
    if (signal.aborted) return;
    await context.audioWorklet.addModule('/src/vceo-microphone.js');
    if (signal.aborted) return;
    mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,
      noiseSuppression:true,autoGainControl:true},video:false});
    if (signal.aborted) {mic.getTracks().forEach(track=>track.stop());return;}
    mic.getAudioTracks()[0].onended=()=>failed('The microphone was disconnected.');
    const source=context.createMediaStreamSource(mic);
    node=new AudioWorkletNode(context,'vceo-microphone',{channelCount:1,channelCountMode:'explicit'});
    const detect=musicDetector(context.sampleRate);
    const enqueue=transcribe && transcriptionQueue({signal,transcribe,submit,notice});
    let capture,beat=null;
    node.port.onmessage=event=>{
      if (signal.aborted) return;
      const speaking=playing();
      const reference=audible();
      const rms=volume(event.data);
      const next=detect(event.data,rms,speaking || reference || busy());
      if (next!==beat) {
        beat=next;
        music(beat);
      }
      // Clear the lead-in as soon as rhythm is confirmed. No fragments
      // from the start/end of the song should be posted as a question.
      if (beat) capture=null;
      else if (enqueue) {
        capture??=speechWindows(context.sampleRate,enqueue);
        capture(event.data,speaking,reference,rms);
      }
      if (!speaking) level(rms);
    };
    node.onprocessorerror=()=>failed('Microphone audio stopped. Try again.');
    source.connect(node);
    node.connect(context.destination);
    if (transcribe) ready();
  } catch (error) {
    failed(error.name==='NotAllowedError' ? 'Allow microphone access, then try again.' :
      'Couldn’t start the microphone. Check your audio input and try again.');
  }
}
