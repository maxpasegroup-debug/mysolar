import {useMemo, useSyncExternalStore} from 'react';

const memory = new Map();
const prefix = userId=>'my-solar:liked:'+userId+':';
const changed = ()=>window.dispatchEvent(new Event('solar-liked-product'));

function subscribe(listener) {
  window.addEventListener('storage',listener);
  window.addEventListener('solar-liked-product',listener);
  return ()=>{
    window.removeEventListener('storage',listener);
    window.removeEventListener('solar-liked-product',listener);
  };
}

function isLiked(key) {
  if (memory.has(key)) return memory.get(key);
  try {return localStorage.getItem(key)==='1';} catch {return false;}
}

function write(key,selected) {
  try {
    if (selected) localStorage.setItem(key,'1');
    else localStorage.removeItem(key);
    memory.delete(key);
  } catch {memory.set(key,selected);}
}

export function useProductLike(userId,id) {
  const key = prefix(userId)+id;
  const selected = useSyncExternalStore(subscribe,()=>isLiked(key));
  return [selected,()=>{
    write(key,!isLiked(key));
    changed();
  }];
}

function savedIds(userId) {
  const start = prefix(userId);
  const keys = new Set(memory.keys());
  try {
    for (let i=0;i<localStorage.length;i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(start)) keys.add(key);
    }
  } catch { /* Memory also supports browsers with unavailable storage. */ }
  return [...keys].filter(key=>key.startsWith(start) && isLiked(key))
    .map(key=>key.slice(start.length)).sort().join(',');
}

export function useLikedIds(userId) {
  const value = useSyncExternalStore(subscribe,()=>savedIds(userId));
  return useMemo(()=>value ? value.split(',') : [],[value]);
}

export function removeLikes(userId,ids) {
  for (const id of ids) write(prefix(userId)+id,false);
  changed();
}
