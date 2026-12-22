import {pcmBase64} from './vceo-live-input.js';
import {useCallback, useEffect, useRef, useState} from 'react';
import {createClipLoader, createPausePlayer, createSectionBuffer, localVoice, playbackError, readPlan, unsupportedLanguage, voiceMeter} from './vceo-playback.js';

// Keep recent clips in memory for this conversation only. Replays stay inside
// the button's user gesture, including on browsers that restrict audio.play().
export function createSpeechCache(maxEntries = 8) {
  const clips = new Map();
  let bytes = 0;
  function remove(text) {
    const blob = clips.get(text);
    if (blob) bytes -= blob.size;
    clips.delete(text);
  }
  return {
    get(text) {
      const blob = clips.get(text);
      if (blob) {
        clips.delete(text);
        clips.set(text,blob);
      }
      return blob;
    },
    put(text,blob) {
      remove(text);
      clips.set(text,blob);
      bytes += blob.size;
      while (clips.size > maxEntries || bytes > 10 * 1024 * 1024) remove(clips.keys().next().value);
    },
    remove,
    clear() { clips.clear(); bytes = 0; }
  };
}

const errors = {
  'not-allowed':'Allow microphone access, then try again.',
  'service-not-allowed':'Live dictation is disabled.',
  'audio-capture':'No microphone was found. Check your audio input.',
  'no-speech':'I didn’t hear anything. Try speaking closer to your microphone.',
  'language-not-supported':'This voice language is unavailable. Try another language.',
  network:'Live dictation couldn’t connect. Try again or type your message.'
};

async function encodeAudio(recording) {
  // Decoding in a 16 kHz context resamples the browser's native WebM/Ogg/MP4.
  const decoder = new OfflineAudioContext(1,1,16000);
  const decoded = await decoder.decodeAudioData(await recording.arrayBuffer());
  const samples = decoded.getChannelData(0);
  if (samples.length < 1600 || samples.length > 45*16000) throw new Error('Invalid duration');
  return pcmBase64(samples);
}

// The single microphone button always edits a draft. Live conversation
// owns its longer-lived microphone separately from the shared speech player.
export function useVoice(active, setDraft, setError, account, base, status, chatKey,initialLanguage=null) {
  const allowServerSpeech = Boolean(status?.voiceReplies);
  const [preference,setLanguage] = useState(initialLanguage);
  const canRecord = Boolean(status?.voiceTranscriber==='whisper' && navigator.mediaDevices?.getUserMedia &&
    (setDraft ? window.MediaRecorder && window.OfflineAudioContext : window.AudioContext && window.AudioWorkletNode));
  const language = preference === 'ml-IN' ? preference :
    canRecord && preference !== 'en-IN' ? 'whisper' : 'en-IN';
  const [listening,setListening] = useState('');
  const [elapsed,setElapsed] = useState(0);
  const [speaking,setSpeaking] = useState(null);
  const [preparing,setPreparing] = useState(null);
  // Speaking spans the entire reply. Only an audible section drives the lips.
  const [lipSource,setLipSource] = useState(null);
  const recognition = useRef(null);
  const [clips] = useState(()=>createSpeechCache(24));
  const [loader] = useState(()=>createClipLoader(clips));
  const [pauses] = useState(createPausePlayer);
  const playback = useRef(null);
  const preloadRevision = useRef(0);
  const levels = useRef(null);
  const canSpeak = Boolean(allowServerSpeech || (typeof window !== 'undefined' && 'speechSynthesis' in window));

  useEffect(()=>{
    if (listening !== 'Recording') return;
    const start = performance.now();
    const timer = setInterval(()=>setElapsed(Math.floor((performance.now()-start)/1000)),500);
    return ()=>clearInterval(timer);
  },[listening]);

  // Read the microphone already in use without opening another stream or
  // routing it to the speakers. Live dictation uses a simple activity animation.
  useEffect(()=>{
    if (listening !== 'Recording' || !window.AudioContext) return;
    const session=recognition.current;
    const stream=session?.stream;
    const node = levels.current;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    if (!stream || !node || reduced.matches) return;
    const meter=voiceMeter(node);
    let audio, timer;
    try {
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      timer = setInterval(()=>{
        if (recognition.current!==session || session.confirmed) return;
        analyser.getFloatTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) energy += sample * sample;
        const rms=Math.sqrt(energy/samples.length);
        if (!reduced.matches) meter.draw(7*rms,performance.now());
      },65);
    } catch { /* The activity animation still works without a level meter. */ }
    return ()=>{
      clearInterval(timer);
      meter.clear();
      audio?.close().catch(()=>{});
    };
  },[listening]);

  function releaseAudio(token) {
    if (token.audio) {
      token.audio.onended = token.audio.onerror = null;
      token.audio.pause();
      token.audio.removeAttribute('src');
      token.audio.load();
      token.audio = null;
    }
    if (token.url) {
      URL.revokeObjectURL(token.url);
      token.url = null;
    }
  }

  function silence(id) {
    const current = playback.current;
    if (!current || (id !== undefined && id !== current.id)) return;
    playback.current = null;
    clearTimeout(current.loader);
    current.cancelPause?.();
    current.buffer?.clear();
    if (current.speech) {
      current.speech.onstart = current.speech.onend = current.speech.onerror = null;
      window.speechSynthesis.cancel();
    }
    releaseAudio(current);
    setLipSource(null);
    setPreparing(null);
    setSpeaking(null);
  }

  function finishPlayback(token,error) {
    if (playback.current !== token) return;
    token.speech = null;
    silence();
    if (error) setError(error.code && error.message ? error.message : playbackError);
    else token.onEnded?.();
  }

  const warm = useCallback((text,target)=>{
    if (!active || !status?.voicePreload || !allowServerSpeech || document.hidden ||
        navigator.connection?.saveData || playback.current) return;
    const plan = readPlan(text,target,status,document.documentElement.lang,!setDraft);
    if (!plan.clips.length) return;
    const revision = preloadRevision.current;
    let job;
    const timer = setTimeout(()=>{
      // A quick Play / Stop must not restart the cancelled request.
      if (document.hidden || playback.current || revision !== preloadRevision.current) return;
      job = loader.get(account,base,plan.language,plan.clips[0],false,!setDraft);
    },280);
    return ()=>{
      clearTimeout(timer);
      if (job && !job.claimed) loader.abort(job);
    };
  },[active,status,allowServerSpeech,loader,account,base,chatKey,setDraft]);

  function speakServer(token,plan) {
    token.loader=setTimeout(()=>{
      if (playback.current===token) setPreparing(token.id);
    },200);
    const live=!setDraft;
    const thinking=live && plan.clips.length>1 && status?.voicePauses;
    if (thinking) pauses.prepare(account,base);
    token.buffer=createSectionBuffer(plan.clips,
      clip=>loader.get(account,base,plan.language,clip,true,live),loader.abort);
    const wait=thinking ? (job,previous)=>pauses.waitForSection(token,job,previous) : null;
    async function playNext() {
      const blob=live ? await token.buffer.next(wait) : await token.buffer.prepare();
      if (playback.current!==token) return;
      if (!blob) return finishPlayback(token);
      if (token.url) URL.revokeObjectURL(token.url);
      token.url=URL.createObjectURL(blob);
      const audio=token.audio || new Audio(token.url);
      if (token.audio) audio.src=token.url;
      token.audio=audio;
      audio.onerror=()=>{
        if (playback.current===token) {
          for (const clip of plan.clips) clips.remove(plan.language+'\0'+clip);
        }
        finishPlayback(token,audio.error || true);
      };
      audio.onended=()=>{
        if (playback.current!==token) return;
        if (!live) return finishPlayback(token);
        setLipSource(null);
        playNext().catch(error=>finishPlayback(token,error));
      };
      await audio.play();
      if (playback.current!==token) return;
      setLipSource({audio,blob,levels});
      clearTimeout(token.loader);
      setPreparing(null);
    }
    return playNext().catch(error=>finishPlayback(token,error));
  }

  function speak(id,text,targetLanguage,onEnded) {
    preloadRevision.current++;
    const stop = playback.current?.id === id;
    silence();
    if (stop) return;
    setError('');
    const plan = readPlan(text,targetLanguage,status,document.documentElement.lang,!setDraft);
    const token = {id,onEnded};
    playback.current = token;
    setSpeaking(id);
    if (plan.server) {
      if (!plan.clips.length) return finishPlayback(token,true);
      return speakServer(token,plan);
    }
    // Don't silently replace the selected cloned voice with a device voice.
    // A server with voice replies disabled can still use local device speech.
    if ((allowServerSpeech && status?.voiceLanguages) || plan.language === 'und') {
      silence();
      return setError(unsupportedLanguage);
    }
    try {
      const voices = window.speechSynthesis.getVoices().filter(item=>item.localService===true);
      const {voice,locale} = localVoice(voices,plan.language);
      if (!voice) {
        silence();
        return setError(unsupportedLanguage);
      }
      const speech = token.speech = new SpeechSynthesisUtterance(plan.text);
      speech.lang = locale;
      if (voice) speech.voice = voice;
      speech.onstart = () => {
        if (playback.current === token) setLipSource({speech,started:performance.now(),levels});
      };
      speech.onend = () => finishPlayback(token);
      speech.onerror = () => finishPlayback(token,true);
      window.speechSynthesis.speak(speech);
    } catch (error) {
      finishPlayback(token,error);
    }
  }

  useEffect(()=>()=>{silence();loader.clear();pauses.clear();},[active,chatKey,allowServerSpeech,loader,pauses]);



  function cancel() {
    const session = recognition.current;
    if (!session) return;
    recognition.current = null;
    clearTimeout(session.timer);
    session.controller?.abort();
    session.input?.abort();
    session.stopRecording?.();
    setDraft(session.original);
    setListening('');
  }

  function finish() {
    const session = recognition.current;
    if (!session || (!session.input && !session.stopRecording)) return;
    if (session.stopRecording) {
      if (session.confirmed) return;
      session.confirmed = true;
      setListening('Transcribing…');
      clearTimeout(session.timer);
      if (session.sendRecording) session.sendRecording();
      else session.stopRecording();
      return;
    }
    setListening('Finishing…');
    clearTimeout(session.timer);
    session.timer = setTimeout(()=>{
      if (session === recognition.current) {
        session.input.onend();
        session.input.abort();
      }
    },2500);
    session.input.stop();
  }

  async function record(original) {
    const session = {original,controller:new AbortController()};
    recognition.current = session;
    setListening('Starting…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
      const release = () => stream.getTracks().forEach(track=>track.stop());
      if (recognition.current !== session) return release();
      session.stream = stream;
      session.stopRecording = release;
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = event=>chunks.push(event.data);
      const sendRecording = async () => {
        try {
          const pcm = await encodeAudio(new Blob(chunks,{type:recorder.mimeType}));
          if (recognition.current !== session) return;
          const result = await account.api(base+'/transcribe','POST',{pcm,expectedProvider:'whisper',confirm:true},
            {signal:session.controller.signal});
          if (recognition.current !== session) return;
          const value = [original.trimEnd(),result.text].filter(Boolean).join(' ');
          setDraft(value.slice(0,1200));
          if (value.length>1200) setError('Message limit reached. Check the last words before sending.');
        } catch (error) {
          if (recognition.current === session) setError(error.code ? error.message : 'Couldn’t process this recording. Try again or use live dictation.');
        } finally {
          if (recognition.current === session) {
            recognition.current = null;
            setListening('');
          }
        }
      };
      recorder.onstop = () => {
        release();
        if (recognition.current !== session) return;
        clearTimeout(session.timer);
        if (session.confirmed) return sendRecording();
        // At the time limit, stop the microphone but keep the clip for review.
        session.sendRecording = sendRecording;
        setListening('Recorded');
      };
      session.stopRecording = () => {
        if (recorder.state !== 'inactive') recorder.stop();
        release();
      };
      recorder.start();
      setElapsed(0);
      setListening('Recording');
      session.timer = setTimeout(session.stopRecording,40000);
    } catch (error) {
      if (recognition.current !== session) return;
      cancel();
      setError(errors[error.name==='NotAllowedError'?'not-allowed':'audio-capture']);
    }
  }

  function start(original) {
    if (recognition.current) return;
    silence();
    setError('');
    if (language==='whisper') return record(original);
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!window.isSecureContext || !Recognition) {
      setError('Live dictation is unavailable. Try another voice option or type your message.');
      return;
    }
    let input;
    try {
      input = new Recognition();
      if (!('processLocally' in input)) return setError('On-device dictation is unavailable. Try recording or type your message.');
      input.processLocally = true;
    }
    catch { return setError(errors['audio-capture']); }
    const session = {input,original,heard:false};
    recognition.current = session;
    input.lang = language;
    input.continuous = true;
    input.interimResults = true;
    input.maxAlternatives = 1;
    setListening('Starting…');
    input.onstart = () => {
      if (session === recognition.current) setListening('Listening');
    };
    input.onresult = event => {
      if (session !== recognition.current) return;
      const transcript = Array.from(event.results, result => result[0].transcript.trim()).join(' ').trim();
      if (!transcript) return;
      session.heard = true;
      const value = [original.trimEnd(),transcript].filter(Boolean).join(' ');
      setDraft(value.slice(0,1200));
      if (value.length > 1200) {
        setError('Message limit reached. Review the last words before sending.');
        finish();
      }
    };
    input.onerror = event => {
      if (session !== recognition.current) return;
      recognition.current = null;
      clearTimeout(session.timer);
      setListening('');
      setError(errors[event.error] || 'Voice input stopped. Try again or type your message.');
    };
    input.onend = () => {
      if (session !== recognition.current) return;
      recognition.current = null;
      clearTimeout(session.timer);
      setListening('');
      if (!session.heard) setError(errors['no-speech']);
    };
    session.timer = setTimeout(finish,60000);
    try { input.start(); } catch { input.onerror({error:'audio-capture'}); }
  }

  useEffect(()=>{
    if (!active) return;
    const stop = () => {cancel();silence();loader.cancelBackground();};
    const hidden = () => {if (document.hidden) stop();};
    document.addEventListener('visibilitychange',hidden);
    return () => {
      document.removeEventListener('visibilitychange',hidden);
      stop();
    };
  },[active]);

  const directLanguages = status?.directVoiceLanguages;
  return {start,cancel,finish,language,setLanguage,canRecord,canSpeak,listening,speak,silence,warm,speaking,preparing,lipSource,levels,elapsed,directLanguages};
}
