import {useEffect, useRef, useState} from 'react';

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
  const pcm = new DataView(new ArrayBuffer(samples.length*2));
  for (let i=0;i<samples.length;i++)
    pcm.setInt16(i*2,Math.round(Math.max(-1,Math.min(samples[i],1))*32767),true);
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}

// Both transcription modes edit a draft. Sending it to chat is a separate action.
export function useVoice(active, setDraft, setError, account, base, allowCohere) {
  const [preference,setLanguage] = useState(null);
  const canRecord = Boolean(allowCohere && navigator.mediaDevices?.getUserMedia &&
    window.MediaRecorder && window.OfflineAudioContext);
  const language = preference === 'ml-IN' ? preference :
    canRecord && preference !== 'en-IN' ? 'cohere' : 'en-IN';
  const [listening,setListening] = useState('');
  const [elapsed,setElapsed] = useState(0);
  const [speaking,setSpeaking] = useState(null);
  const recognition = useRef(null);
  const utterance = useRef(null);
  const levels = useRef(null);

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
    const stream = recognition.current?.stream;
    const node = levels.current;
    if (!stream || !node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let audio, timer;
    try {
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const bars = Array.from(node.children);
      const amplitudes = new Float32Array(Math.ceil(bars.length/2));
      timer = setInterval(()=>{
        analyser.getFloatTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) energy += sample * sample;
        // New samples start in the middle, which stays visible on narrow screens.
        amplitudes.copyWithin(1,0);
        amplitudes[0] = Math.min(1,.12 + 7*Math.sqrt(energy/samples.length));
        const centre = (bars.length-1)/2;
        bars.forEach((bar,i)=>{
          const distance = Math.floor(Math.abs(i-centre));
          const idle = .16 + .08*Math.sin(performance.now()/180-distance);
          bar.style.setProperty('--level',Math.max(idle,amplitudes[distance]));
        });
        node.dataset.live='true';
      },65);
    } catch { /* The activity animation still works without a level meter. */ }
    return ()=>{
      clearInterval(timer);
      delete node.dataset.live;
      audio?.close().catch(()=>{});
    };
  },[listening]);

  function silence() {
    if (utterance.current) {
      utterance.current = null;
      window.speechSynthesis.cancel();
      setSpeaking(null);
    }
  }

  function speak(message) {
    const stop = message.id === speaking;
    silence();
    if (stop) return;
    const speech = new SpeechSynthesisUtterance(message.text);
    speech.lang = /[\u0d00-\u0d7f]/u.test(message.text) ? 'ml-IN' : 'en-IN';
    const voice = window.speechSynthesis.getVoices().find(v => v.lang === speech.lang);
    if (voice) speech.voice = voice;
    utterance.current = speech;
    setSpeaking(message.id);
    speech.onend = speech.onerror = event => {
      if (utterance.current !== speech) return;
      utterance.current = null;
      setSpeaking(null);
      if (event.error) setError('Audio playback is unavailable for this voice.');
    };
    window.speechSynthesis.speak(speech);
  }

  function cancel() {
    const session = recognition.current;
    if (!session) return;
    recognition.current = null;
    clearTimeout(session.timer);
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
    const session = {original};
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
          const result = await account.api(base+'/transcribe','POST',{pcm,expectedProvider:'cohere',confirm:true});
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
    if (language==='cohere') return record(original);
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!window.isSecureContext || !Recognition) {
      setError('Live dictation is unavailable. Try another voice option or type your message.');
      return;
    }
    const input = new Recognition();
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
    const stop = () => {cancel();silence();};
    const hidden = () => {if (document.hidden) stop();};
    document.addEventListener('visibilitychange',hidden);
    return () => {
      document.removeEventListener('visibilitychange',hidden);
      stop();
    };
  },[active]);

  return {start,cancel,finish,language,setLanguage,canRecord,listening,speak,silence,speaking,levels,elapsed};
}
