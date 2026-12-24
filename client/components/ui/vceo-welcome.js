import {useEffect,useRef,useState} from 'react';
import {findChatLanguage} from '../../../shared/chat-languages.js';
import {useInterfaceLanguage} from './interface-language.js';
import {readPlan} from './vceo-playback.js';

export async function loadWelcome(account,base,language,signal) {
  const result=await account.api(base+'/welcome','POST',{language},{signal,timeout:30000});
  if (typeof result?.answer!=='string' || !result.answer.trim()) throw new Error('Greeting unavailable.');
  return result.answer.trim();
}

// A new greeting belongs to this screen only. Never store it as a chat turn,
// request the microphone, or let it interrupt an incoming question.
export function useWelcomeIntro({account,base,status,welcome,visible,idle,revision}) {
  const locale=useInterfaceLanguage();
  const language=findChatLanguage(locale)?.code || findChatLanguage(locale.split('-')[0])?.code || 'en';
  const [greeting,setGreeting]=useState(null);
  const [source,setSource]=useState(null);
  const [portrait,setPortrait]=useState(false);
  const attempted=useRef(false);

  useEffect(()=>{
    setGreeting(null);
    attempted.current=false;
    if (!visible) return;
    const controller=new AbortController();
    const {signal}=controller;
    const timer=setTimeout(()=>{
      loadWelcome(account,base,language,signal).then(text=>{
        if (!signal.aborted) setGreeting({text,language,revision});
      }).catch(()=>{
        if (!signal.aborted) setGreeting({text:'',language,revision});
      });
    },300);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[account,base,language,revision,visible]);

  const current=visible && greeting?.language===language && greeting.revision===revision ? greeting : null;
  useEffect(()=>{
    if (!current?.text || !idle || !portrait || attempted.current || !status?.voiceReplies ||
        navigator.connection?.saveData || document.hidden) return;
    const screen=welcome.current?.closest('.vc-suggestions');
    if (!screen) return;
    const plan=readPlan(current.text,language,status,language);
    if (!plan.server || plan.clips.length!==1) return;
    const controller=new AbortController();
    const {signal}=controller;
    const audio=document.createElement('audio');
    let url;
    function stop() {
      if (signal.aborted) return;
      controller.abort();
      audio.onplaying=audio.onpause=audio.onended=audio.onerror=null;
      audio.pause();
      if (url) URL.revokeObjectURL(url);
      setSource(null);
    }
    function play() {
      if (!url || signal.aborted || document.hidden || !audio.paused) return;
      attempted.current=true;
      void audio.play().catch(error=>{
        // An autoplay restriction can be lifted by a tap on the greeting.
        // Never start the greeting over a prompt or another conversation.
        if (error.name==='NotAllowedError' && !signal.aborted)
          screen.addEventListener('click',retry,{signal});
      });
    }
    function retry(event) {
      if (event.target.closest('button')) return;
      screen.removeEventListener('click',retry);
      play();
    }
    async function load() {
      const blob=await account.api(base+'/speech','POST',{text:plan.clips[0],language:plan.language},
        {blob:true,signal,timeout:30000});
      if (signal.aborted || !blob?.size || !blob.type?.startsWith('audio/')) return;
      url=URL.createObjectURL(blob);
      audio.src=url;
      audio.onplaying=()=>{if (!signal.aborted) setSource({audio,blob,welcome:true});};
      audio.onpause=audio.onended=audio.onerror=stop;
      play();
    }
    void load().catch(()=>{}); // A missing greeting must not block chat.
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden) stop();
      else play();
    },{signal});
    window.addEventListener('pagehide',stop,{signal});
    window.addEventListener('keydown',event=>{if (event.key==='Escape') stop();},{signal});
    return ()=>{
      stop();
      audio.removeAttribute('src');
    };
  },[current,idle,portrait,welcome,account,base,status,language]);

  return {source:current && idle ? source : null,setPortrait,text:current?.text,loading:visible && !current,language};
}
