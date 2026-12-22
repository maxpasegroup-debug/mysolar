import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Button,ButtonGroup,Modal,ModalBody,ModalContent,ModalHeader} from '@heroui/react';
import {AudioLines,Captions,Music,Music2,X} from 'lucide-react';
import {needsVoiceTranslation,voiceCommand,voiceConfirmations,voiceLanguage} from '../../../shared/voice-language.js';
import {findChatLanguage} from '../../../shared/chat-languages.js';
import {ui} from './vceo-copy.js';
import {VoiceMascot} from './vceo-mascot.jsx';
import {spokenReply,voiceMeter} from './vceo-playback.js';
import {isEcho,liveDictation,liveRecording} from './vceo-live-input.js';
import {useVoice} from './vceo-voice.js';

const labels={listening:'Listening…',speaking:'Speaking…',connecting:'Starting…',
  transcribing:'Transcribing…',thinking:'Ummukulsu is replying…',dancing:'Music detected',error:'Voice mode'};
const greeting='How can I help today?';
const languages=[['auto','Auto'],['en','English'],['ml','മലയാളം']];
const locales={ml:'ml-IN',en:'en-IN',zh:'zh-CN','zh-Hant':'zh-TW',hi:'hi-IN',ta:'ta-IN',kn:'kn-IN',te:'te-IN'};

export function VoiceMode({account,base,status,chatKey,allowTranslation,onQuestion,onClose}) {
  const [phase,setPhase]=useState('connecting');
  const [problem,setProblem]=useState('');
  const [shortcut,setShortcut]=useState(null);
  const [attempt,retry]=useState(0);
  const [preference,setPreference]=useState('auto');
  const choices=languages.some(([code])=>code===preference) ? languages :
    [...languages.slice(0,2),[preference,findChatLanguage(preference).native]];
  const preferred=useRef('auto');
  const [showCaptions,setShowCaptions]=useState(false);
  const [caption,setCaption]=useState('');
  const session=useRef(null);
  const tempo=useRef(null);
  const latest=useRef(null);
  const voice=useVoice(true,null,message=>session.current?.playbackError(message),
    account,base,status,chatKey);
  const transcriber=voice.canRecord ? 'whisper' : null;
  const locale=navigator.language || 'en-IN';
  const Recognition=window.SpeechRecognition || window.webkitSpeechRecognition;
  const state=voice.lipSource ? 'speaking' : phase;
  // Keep the same microphone when the first reply creates a saved thread.
  // Every subsequent question uses the latest thread and access settings.
  useLayoutEffect(()=>{latest.current={voice,onQuestion,onClose,shortcut};});

  function selectLanguage(code) {
    preferred.current=code;
    setPreference(code);
    session.current?.setLanguage(code);
  }

  function close() {
    session.current?.stop();
    onClose();
  }
  function review(action) {
    close();
    action.apply();
  }

  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    let meter;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let turn,reply='',echoUntil=0,noticeTimer;
    let dictation,transcribing=false,releasePrompt,releaseConfirmation;
    const inputLocale=()=>preferred.current==='auto' ? locale : locales[preferred.current] || preferred.current;
    let lastLanguage=voiceLanguage('',document.documentElement.lang || locale);
    function cancelTurn() {
      turn?.abort();
      turn=null;
      latest.current.voice.silence();
    }
    function stop() {
      if (signal.aborted) return;
      controller.abort();
      tempo.current=null;
      releasePrompt?.();
      releaseConfirmation?.();
      clearTimeout(noticeTimer);
      cancelTurn();
      meter?.clear();
      session.current=null;
    }
    function fail(message) {
      if (signal.aborted) return;
      stop();
      setProblem(message);
      setPhase('error');
    }
    function notice(message) {
      if (signal.aborted || !message || tempo.current) return;
      setProblem(message);
      clearTimeout(noticeTimer);
      noticeTimer=setTimeout(()=>setProblem(''),4500);
      if (!turn) setPhase('listening');
    }
    function playbackError(message) {
      if (!message || signal.aborted) return;
      turn=null;
      notice(message);
    }
    function playing() {return Boolean(latest.current.voice.lipSource);}
    function audible() {return playing() || performance.now()<echoUntil ? reply : '';}
    function speakAnswer(request,language) {
      setCaption(reply);
      latest.current.voice.speak(crypto.randomUUID(),reply,language,()=>{
        if (request.signal.aborted) return;
        echoUntil=performance.now()+650;
        turn=null;
        setPhase('listening');
      });
    }
    function music(beat,disconnected=false) {
      if (signal.aborted) return;
      const dancing=Boolean(tempo.current);
      tempo.current=beat && {period:beat.period,at:performance.now()-beat.age,quiet:beat.quiet};
      if (dancing===Boolean(beat)) return;
      if (beat) {
        dictation?.suspend();
        setCaption('');
        setProblem('');
        setPhase('dancing');
        const prompt=ui(greeting,lastLanguage);
        if (lastLanguage==='en' || prompt!==greeting)
          releasePrompt=latest.current.voice.warm(prompt,lastLanguage);
        return;
      }
      dictation?.resume();
      if (!disconnected && !signal.aborted) void offerHelp();
      releasePrompt?.();
      releasePrompt=null;
    }
    // Speak a public greeting directly. Music never creates a chat turn.
    async function offerHelp() {
      const request=turn=new AbortController();
      setPhase('thinking');
      reply=ui(greeting,lastLanguage);
      if (reply===greeting && lastLanguage!=='en' && allowTranslation) {
        const result=await account.api(base+'/translate','POST',
          {text:greeting,language:lastLanguage,voiceMode:true},{signal:request.signal}).catch(()=>null);
        if (request.signal.aborted) return;
        reply=result?.translation || greeting;
      }
      speakAnswer(request,reply===greeting ? 'en' : lastLanguage);
    }
    function preview(text,final) {
      if (!playing()) setCaption(text);
      if (!playing() || isEcho(text,reply)) return;
      if (final || text.trim().split(/\s+/u).length>=2) {
        echoUntil=performance.now()+650;
        cancelTurn();
        setPhase('listening');
      }
    }
    async function submit(text,reference=audible(),hint) {
      if (tempo.current) return;
      if (signal.aborted || !text.trim() || isEcho(text,reference)) {
        if (!signal.aborted && !turn) setPhase('listening');
        return;
      }
      if (text.length>1200) return notice('Please ask a shorter question.');
      if (latest.current.shortcut && /^(?:review(?: it| now| changes)?|open (?:it|the form)|show (?:me )?the form|തുറക്കൂ|खोलो|திறக்கவும்)[.!?]*$/iu.test(text.trim())) {
        if (latest.current.shortcut.manual) return notice('Check the details in chat before continuing.');
        return review(latest.current.shortcut);
      }
      cancelTurn();
      setShortcut(null);
      setProblem('');
      setPhase('thinking');
      const request=turn=new AbortController();
      try {
        const command=voiceCommand(text);
        if (command) {
          text=command.text;
          selectLanguage(command.language);
        }
        setCaption(text);
        const language=preferred.current==='auto' ? voiceLanguage(text,hint) : preferred.current;
        lastLanguage=language;
        const result=await latest.current.onQuestion(text,request,language);
        if (request.signal.aborted) return;
        setShortcut(result.pageAction || null);
        reply=spokenReply(result);
        if (result.pageAction) reply+=result.pageAction.manual ? ' Review the details in chat.' : ' Say “review” to continue.';
        echoUntil=0;
        if (!reply) return playbackError('There is no spoken answer for this request. Return to chat for details.');
        // Never send local company records, drafts or review forms to the
        // translator. Only provider answers and public greetings may use it.
        const providerAnswer=Boolean(result.provider && result.text);
        // Language confirmations are already authored in the requested
        // language, including those that share the Latin alphabet.
        if (!command && allowTranslation && (providerAnswer || result.source==='MY SOLAR') &&
            needsVoiceTranslation(reply,language,providerAnswer)) {
          const translated=await account.api(base+'/translate','POST',
            {text:reply,language,voiceMode:true},{signal:request.signal});
          if (request.signal.aborted) return;
          reply=translated.translation;
        }
        speakAnswer(request,language);
      } catch (error) {
        if (!request.signal.aborted) playbackError(error.message);
      }
    }
    function leave() {
      stop();
      latest.current.onClose();
    }
    function hidden() {if (document.hidden) leave();}
    session.current={stop,playbackError,setLanguage(code) {
      lastLanguage=code==='auto' ? voiceLanguage('',locale) : code;
      dictation?.setLanguage(inputLocale());
    }};
    setPhase('connecting');
    setProblem('');
    document.addEventListener('visibilitychange',hidden,{signal});
    window.addEventListener('pagehide',leave,{signal});
    const input={signal,fail,submit,preview,notice,playing,audible,music,busy:()=>turn || transcribing,ready:()=>{
      if (!signal.aborted && !turn && !tempo.current) setPhase('listening');
      // Preload only the fixed public acknowledgement after microphone access.
      if (!signal.aborted && !releaseConfirmation && status?.voiceLanguages?.includes('ml'))
        releaseConfirmation=latest.current.voice.warm(voiceConfirmations.ml,'ml');
    }};
    // Let a development remount or immediate close cancel before asking
    // for permission. Only the waveform button opens this dialog.
    queueMicrotask(()=>{
      if (signal.aborted) return;
      if (document.hidden) return hidden();
      if (!window.isSecureContext || !voice.canSpeak || (!transcriber && !Recognition))
        return fail('Voice mode needs microphone and speech support. Try another browser.');
      if (!transcriber) {
        dictation=liveDictation(Recognition,inputLocale(),input);
        if (signal.aborted || !navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) return;
      }
      void liveRecording({...input,level:rms=>{
        if (!reduced.matches && voice.levels.current) {
          meter??=voiceMeter(voice.levels.current);
          meter.draw(7*rms,performance.now());
        }
      },transcribe:transcriber && (async pcm=>{
        if (!turn) {setCaption('');setPhase('transcribing');}
        transcribing=true;
        try {
          return await account.api(base+'/transcribe','POST',{
            pcm,expectedProvider:transcriber,confirm:true,voiceMode:true,language:'auto',
            ...(['en','ml'].includes(preferred.current) ? {preferredLanguage:preferred.current} : {})
          },{signal});
        } finally {transcribing=false;}
      })});
    });
    return stop;
  },[locale,voice.canSpeak,Recognition,transcriber,allowTranslation,attempt,chatKey,account,base]);

  return <Modal isOpen size="full" hideCloseButton disableAnimation isDismissable={false}
    onClose={close} classNames={{wrapper:'vc-call-wrapper',base:'vc-call',backdrop:'vc-call-backdrop'}}>
    <ModalContent>
      <ModalHeader className="vc-call-header">
        <span className="vc-call-brand"><span><AudioLines size={21}/></span>{ui('Voice mode')}</span>
        <Button isIconOnly radius="full" className="vc-call-close" aria-label={ui('Close')} onPress={close}><X size={21}/></Button>
      </ModalHeader>
      <div className="vc-call-controls">
        <ButtonGroup className="vc-call-languages" aria-label={ui('Voice language')} radius="full">
          {choices.map(([code,label])=><Button key={code} data-language={code}
            aria-pressed={preference===code} onPress={()=>selectLanguage(code)}
            lang={code==='auto' ? 'en' : code}>{label}</Button>)}
        </ButtonGroup>
        <Button isIconOnly radius="full" className="vc-call-captions" aria-label={ui('Captions')}
          aria-pressed={showCaptions} onPress={()=>setShowCaptions(value=>!value)}><Captions size={20}/></Button>
      </div>
      <ModalBody className="vc-call-body" data-state={state}>
        <div className="vc-call-center">
          <div className="vc-call-halo" aria-hidden="true">
            <i/><i/><i/>
            {state==='dancing' && <><Music/><Music2/></>}
          </div>
          <div className="vc-voice-actor" data-reading={Boolean(voice.speaking)}>
            <VoiceMascot reading={Boolean(voice.speaking)} lipSource={voice.lipSource}
              tempo={state==='dancing' ? tempo : null}/>
          </div>
        </div>
        <div className="vc-call-status">
          {showCaptions && caption && <div className="vc-call-caption" dir="auto">{caption}</div>}
          <div ref={voice.levels} className="vc-levels" aria-hidden="true">
            {Array.from({length:17},(_,i)=><i key={i} style={{animationDelay:-(i*.13)+'s'}}/>)}
          </div>
          <strong role="status">{ui(labels[state],preference==='auto' ? undefined : preference)}</strong>
          {shortcut && state!=='dancing' && <Button radius="full" className="vc-call-retry"
            onPress={()=>shortcut.manual ? close() : review(shortcut)}>{shortcut.manual?'Review in chat':shortcut.label}</Button>}
          {problem && <span role="alert">{problem}</span>}
          {state==='error' && <Button radius="full" className="vc-call-retry" onPress={()=>retry(n=>n+1)}>{ui('Try again')}</Button>}
        </div>
      </ModalBody>
    </ModalContent>
  </Modal>;
}
