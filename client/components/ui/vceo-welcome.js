import {useEffect,useRef,useState} from 'react';

// A fixed five-second greeting uses the same audio cursor as read-aloud.
// It never creates a message, requests microphone access or uses a chat turn.
export function useWelcomeIntro(welcome,visible,idle) {
  const [source,setSource]=useState(null);
  const [portrait,setPortrait]=useState(false);
  const attempted=useRef(false);

  useEffect(()=>{
    if (!visible) attempted.current=false;
    if (!visible || !idle || !portrait || attempted.current) return;
    const screen=welcome.current?.closest('.vc-suggestions');
    if (!screen) return;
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
      const response=await fetch('/assets/ummukulsu-welcome.wav?v=8a2f8bf9d5',{signal});
      if (!response.ok) return;
      const blob=await response.blob();
      if (signal.aborted) return;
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
  },[visible,idle,portrait,welcome]);

  return {source:visible && idle ? source : null,setPortrait};
}
