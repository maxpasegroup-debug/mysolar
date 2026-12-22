import {speechLanguage, speechParts, splitSpeechText} from '../../../shared/speech-languages.js';

export const playbackError = 'Audio playback is unavailable for this voice.';
export const unsupportedLanguage = 'This voice language is unavailable. Try another language.';

// Require sustained speech before a pause can submit a turn. A short click
// or the quiet at the start of a recording must never send an empty message.
export function turnDetector() {
  let floor=.003, onset=null, lastSpeech=null, interrupted=false;
  function detect(rms,now,playing=false) {
    if (rms>Math.max(playing ? .027 : .009,floor*3)) {
      onset??=now;
      if (lastSpeech!==null || now-onset>=135) {
        lastSpeech=now;
        interrupted ||= playing;
      }
    } else {
      onset=null;
      floor=.95*floor+.05*rms;
    }
    // Keep more room for a pause when speaking over the assistant.
    return lastSpeech!==null && onset===null && now-lastSpeech>=(interrupted ? 1100 : 600);
  }
  detect.heard=()=>lastSpeech!==null;
  detect.quiet=()=>onset===null;
  return detect;
}

// Keep the original answer intact for display, copying and translation. Strip
// fenced examples before detecting the spoken language or splitting into clips.
export function spokenText(value) {
  return String(value ?? '')
    .replace(/(\x60{3,}|~{3,})[\s\S]*?(?:\1|$)/gu,'\n')
    .replace(/:(?=\s*\n|\s*$)/gu,'.')
    .replace(/\x60([^\x60\n]+)\x60/gu,'$1')
    .replace(/\s+/gu,' ').trim();
}

export function spokenReply(reply) {
  if (reply.text?.trim()) return spokenText(reply.text);
  return (reply.facts || []).map(fact=>fact.report
    ? [fact.report.title,...fact.report.metrics.map(row=>row.label+' '+row.value)].join('. ')
    : [fact.label,fact.text].filter(Boolean).join('. ')).join('. ');
}

// The same meter can follow microphone samples or the current spoken vowel.
// Feed new samples into the middle and let them travel toward the edges.
export function voiceMeter(node) {
  const bars=Array.from(node.children);
  const amplitudes=new Float32Array(Math.ceil(bars.length/2));
  const body=node.closest('.vc-call-body');
  let previous=-Infinity;
  return {
    draw(level,now) {
      if (now-previous<50) return;
      previous=now;
      amplitudes.copyWithin(1,0);
      amplitudes[0]=Math.min(1,.12+level);
      const centre=(bars.length-1)/2;
      bars.forEach((bar,i)=>{
        const distance=Math.floor(Math.abs(i-centre));
        const idle=.16+.08*Math.sin(now/180-distance);
        bar.style.setProperty('--level',Math.max(idle,amplitudes[distance]));
      });
      node.dataset.live='true';
      body?.style.setProperty('--signal',amplitudes[0].toFixed(2));
    },
    clear() {
      delete node.dataset.live;
      body?.style.removeProperty('--signal');
    }
  };
}

function liveParts(text,language,limit) {
  const size=language==='ml' ? 112 : 88;
  if (text.length<=size) return speechParts(text,language,limit);
  const max=Number.isSafeInteger(limit) && limit>0 ? Math.min(size,limit) : size;
  // A short first sentence can start playing while the next one synthesizes.
  // Keep the remaining sections close in duration so playback stays ahead.
  const end=text.slice(0,max+1).search(/(?<=[.!?।。！？])\s/u);
  if (end>=22) return [text.slice(0,end),...splitSpeechText(text.slice(end),max)];
  return splitSpeechText(text,max);
}

export function readPlan(value,target,settings,locale,live=false) {
  const text = spokenText(value);
  const language = speechLanguage(text,target,locale);
  // An old server that doesn't advertise languages only has English.
  const supported = settings?.voiceLanguages || ['en'];
  const server = Boolean(settings?.voiceReplies && supported.includes(language));
  const split=live ? liveParts : speechParts;
  const clips = server ? split(text,language,settings?.voiceMaxChars) : [];
  return {text,language,server,clips};
}

export function localVoice(voices,code) {
  const region = ['hi','ml','ta','te','bn','mr','gu','as','or','kn','pa','en','ur'].includes(code)
    ? code + '-IN' : code;
  const requested = region.toLowerCase();
  const base = requested.split('-')[0];
  let choice, score = -Infinity;
  for (const voice of voices) {
    const lang = voice.lang?.toLowerCase().replaceAll('_','-');
    if (!lang || lang.split('-')[0] !== base) continue;
    if (base === 'zh' && /hant|tw|hk/.test(requested) !== /hant|tw|hk/.test(lang)) continue;
    const quality = /natural|neural|premium|enhanced/i.test(voice.name) ? 8 :
      /espeak|compact|robot/i.test(voice.name) ? -5 : 0;
    const rank = quality + (lang === requested ? 5 : 0) + (voice.localService ? 1 : 0);
    if (rank > score) { score = rank; choice = voice; }
  }
  return {voice:choice,locale:choice?.lang || region};
}

function retryDelay(seconds,signal) {
  return new Promise((resolve,reject)=>{
    if (signal.aborted) return reject(signal.reason);
    const timer=setTimeout(()=>{
      signal.removeEventListener('abort',cancel);
      resolve();
    },seconds*1000);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort',cancel,{once:true});
  });
}

// One in-flight request per language and phrase. A click claims a background
// request, so leaving the preload effect cannot abort foreground playback.
export function createClipLoader(cache) {
  const pending = new Map();
  const key = (language,text) => language + '\0' + text;
  function abort(job) {
    if (pending.get(job.key) !== job) return;
    pending.delete(job.key);
    job.controller.abort();
  }
  function cancelBackground(except) {
    for (const job of pending.values()) if (!job.claimed && job.key !== except) abort(job);
  }
  function get(account,base,language,text,foreground,voiceMode=false) {
    const id = key(language,text);
    if (foreground) cancelBackground(id);
    const blob = cache.get(id);
    if (blob) return {key:id,blob};
    const found = pending.get(id);
    if (found) {
      if (foreground) found.claimed = true;
      return found;
    }
    const job = {key:id,controller:new AbortController(),claimed:foreground};
    pending.set(id,job);
    const signal = job.controller.signal;
    job.promise = (async () => {
      const body={text,language,...(voiceMode ? {voiceMode} : {})};
      const request=()=>account.api(base+'/speech','POST',body,{blob:true,signal,timeout:600000});
      let audio;
      try { audio=await request(); }
      catch (error) {
        // Respect the server's Retry-After for a busy queue or a rate limit.
        // An unclaimed background request should never prolong that queue.
        if (!job.claimed || !Number.isInteger(error.retryAfter) || error.retryAfter<1 || error.retryAfter>60) throw error;
        await retryDelay(error.retryAfter,signal);
        audio=await request();
      }
      if (signal.aborted) throw new DOMException('Cancelled','AbortError');
      if (!audio?.size || !audio.type?.startsWith('audio/')) throw new Error(playbackError);
      cache.put(id,audio);
      return audio;
    })().finally(()=>{
      if (pending.get(id) === job) pending.delete(id);
    });
    // Preloads and lookahead are best-effort. The foreground owner still
    // receives any rejection when it actually needs this clip.
    job.promise.catch(()=>{});
    return job;
  }
  return {get,abort,cancelBackground,
    clear() {
      for (const job of pending.values()) abort(job);
      cache.clear();
    }
  };
}

// The speech route returns canonical 24 kHz mono PCM. Concatenate the PCM
// payloads with one header so playback and the mouth animation share a single
// uninterrupted clock, even when the network is slower than the speaker.
export async function joinSpeechClips(blobs) {
  if (!blobs.length) throw new Error(playbackError);
  if (blobs.length===1) return blobs[0];
  const payloads=[];
  let header,bytes=0;
  for (const blob of blobs) {
    if (blob.size<=44 || blob.size%2) throw new Error(playbackError);
    const view=new DataView(await blob.slice(0,44).arrayBuffer());
    const tag=offset=>String.fromCharCode(...new Uint8Array(view.buffer,offset,4));
    if (tag(0)!=='RIFF' || tag(8)!=='WAVE' || tag(12)!=='fmt ' || tag(36)!=='data' ||
        view.getUint32(16,true)!==16 || view.getUint16(20,true)!==1 || view.getUint16(22,true)!==1 ||
        view.getUint32(24,true)!==24000 || view.getUint16(34,true)!==16 || view.getUint32(40,true)!==blob.size-44)
      throw new Error(playbackError);
    header??=view;
    payloads.push(blob.slice(44));
    bytes+=blob.size-44;
  }
  header.setUint32(4,bytes+36,true);
  header.setUint32(40,bytes,true);
  return new Blob([header,...payloads],{type:'audio/wav'});
}

// Only one request at a time. Stop cancels the outstanding request and
// prevents a delayed result from starting another one or playing stale audio.
export function createSectionBuffer(clips,load,abort) {
  let stopped=false,job,index=0;
  return {
    // Live playback requests one section ahead. The current clip never has
    // to wait for the next request, and clear() owns the outstanding job.
    async next(wait) {
      if (stopped || index>=clips.length) return null;
      job??=load(clips[index]);
      const blob=job.blob || await (wait && index ? wait(job,clips[index-1]) : job.promise);
      if (stopped) return null;
      index++;
      job=index<clips.length ? load(clips[index]) : null;
      return blob;
    },
    async prepare(wait) {
      const blobs=[];
      for (let i=0;i<clips.length;i++) {
        if (stopped) throw new DOMException('Cancelled','AbortError');
        job=load(clips[i]);
        const blob=job.blob || await (wait && i ? wait(job,clips[i-1]) : job.promise);
        if (stopped) throw new DOMException('Cancelled','AbortError');
        blobs.push(blob);
      }
      job=null;
      return joinSpeechClips(blobs);
    },
    clear() {
      stopped=true;
      if (job) abort(job);
    }
  };
}

// A hands-free turn can use one quiet thinking sound while preparing an
// unusually long reply. Once the first word plays there are no filler sounds.
export function createPausePlayer() {
  let hums = [], request = null, last = -Infinity, take = 0;

  function prepare(account,base) {
    if (hums.length || request) return;
    const controller = request = new AbortController();
    account.api(base+'/speech/pauses','GET',undefined,{signal:controller.signal,timeout:10000})
      .then(data=>{
        if (controller.signal.aborted) return;
        // Older servers also sent other sounds after their first hum.
        hums = data.clips.slice(0,data.kind === 'hmm' ? 3 : 1).map(encoded=>{
          const wav = Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
          return new Blob([wav],{type:'audio/wav'});
        });
      })
      .catch(()=>{}) // An optional pause should never interrupt reading.
      .finally(()=>{ if (request === controller) request = null; });
  }

  async function waitForSection(token,job,previous) {
    // A technical split in the middle of a phrase isn't a thinking pause.
    if (token.hummed || !/[.!?…।॥。！？؟]["'”’»)\]]*$/u.test(previous)) return job.promise;
    let playing, stop;
    const timer = setTimeout(()=>{
      if (!hums.length || !token.audio || performance.now()-last < 20000) return;
      const audio = token.audio;
      const url = URL.createObjectURL(hums[take++ % hums.length]);
      token.hummed = true;
      last = performance.now();
      playing = new Promise(resolve=>{
        // A missing media event must not stall the reply.
        const guard = setTimeout(()=>stop?.(),1100);
        stop = () => {
          if (!stop) return;
          stop = null;
          clearTimeout(guard);
          audio.onended = audio.onerror = null;
          audio.pause();
          URL.revokeObjectURL(url);
          resolve();
        };
        audio.onended = audio.onerror = stop;
        try {
          audio.src = url;
          audio.play()?.catch(()=>stop?.());
        } catch { stop?.(); }
      });
    },600);
    token.cancelPause = ()=>{ clearTimeout(timer); stop?.(); };
    try {
      const response = await job.promise;
      clearTimeout(timer);
      if (playing) await playing;
      return response;
    } finally {
      token.cancelPause();
      token.cancelPause = null;
    }
  }
  return {prepare,waitForSection,clear() {
    request?.abort();
    request = null;
    hums = [];
  }};
}
