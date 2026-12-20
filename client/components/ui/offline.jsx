import {useCallback, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button} from '@heroui/react';
import {RefreshCw} from 'lucide-react';
import lottie from 'lottie-web/build/player/lottie_light';
import offlineCat from './offline-cat.json';

function Reconnect() {
  const [state,setState] = useState('idle');
  const request = useRef(null);
  const retry = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState('checking');
    const timer = setTimeout(()=>controller.abort(),6000);
    try {
      // HEAD bypasses the service worker's cached GET responses.
      const response = await fetch('/offline.html',{
        method:'HEAD',cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal
      });
      if (!response.ok) throw new Error();
      if (location.pathname === '/offline.html') location.replace('/');
      else location.reload();
    } catch {
      setState('failed');
    } finally {
      clearTimeout(timer);
      request.current = null;
    }
  },[]);

  useEffect(()=>{
    window.addEventListener('online',retry);
    return ()=>{
      window.removeEventListener('online',retry);
      request.current?.abort();
    };
  },[retry]);

  const checking = state==='checking';
  return <>
    <p role="status">{checking ? 'Checking your connection…' : state==='failed'
      ? 'Still offline. Check your connection and try again.'
      : 'Check your Wi-Fi or mobile data, then try again.'}</p>
    <Button radius="full" onPress={retry} isDisabled={checking} aria-busy={checking}
      startContent={<RefreshCw size={18} aria-hidden="true"/>}>
      {checking ? 'Checking…' : 'Try again'}
    </Button>
  </>;
}

createRoot(document.getElementById('reconnect')).render(<Reconnect/>);

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const player = lottie.loadAnimation({
  container:document.getElementById('offline-art'),
  renderer:'svg',animationData:offlineCat,autoplay:false,loop:true
});
function updateMotion() {
  if (reduced.matches || document.hidden) player.pause();
  else player.play();
}
reduced.addEventListener('change',updateMotion);
document.addEventListener('visibilitychange',updateMotion);
updateMotion();
