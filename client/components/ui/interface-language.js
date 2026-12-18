import {useSyncExternalStore} from 'react';

function subscribe(notify) {
  window.addEventListener('mysolar:language',notify);
  return () => window.removeEventListener('mysolar:language',notify);
}

const current = () => document.documentElement.lang || 'en';
export const useInterfaceLanguage = () => useSyncExternalStore(subscribe,current,()=> 'en');
