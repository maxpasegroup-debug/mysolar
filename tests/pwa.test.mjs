import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source=await readFile(new URL('../client/public/sw.js',import.meta.url),'utf8');
function worker(network=async()=>new Response('static'),installError){
  const listeners={},stored=new Map(),deleted=[],events=[];
  const cache={
    async addAll(requests){
      if(installError) throw installError;
      for(const request of requests){
        assert.equal(request.cache,'reload');
        const url=new URL(request.url);
        assert.equal(url.origin,'https://app.test.invalid');
        stored.set(url.pathname,new Response(url.pathname));
      }
      events.push('cached');
    },
    put:async(k,v)=>stored.set(k,v),match:async k=>stored.get(k)
  };
  const self={
    location:{origin:'https://app.test.invalid'},
    addEventListener:(name,fn)=>listeners[name]=fn,
    skipWaiting:async()=>events.push('skipWaiting'),
    clients:{claim:async()=>events.push('claim')}
  };
  const caches={open:async()=>cache,match:async key=>stored.get(key),
    keys:async()=>['unrelated-cache','mysolar-static-obsolete'],delete:async key=>deleted.push(key)};
  vm.runInNewContext(source,{URL,Request,Response,Set,self,fetch:network,caches});
  return {listeners,stored,deleted,events};
}
async function fetchEvent(w,path,{method='GET',mode='cors'}={}){let response=null;w.listeners.fetch({request:{url:'https://app.test.invalid'+path,method,mode},respondWith:p=>response=p});return response?await response:null;}
test('PWA: private APIs, writes, query strings and unknown documents bypass worker',async()=>{const w=worker();for(const path of ['/api/auth/session','/api/customer/quotations','/private/invoice.pdf','/styles.css?private=1'])assert.equal(await fetchEvent(w,path),null);assert.equal(await fetchEvent(w,'/styles.css',{method:'POST'}),null);});
test('PWA: offline page and animation load from the public install cache, retry probes the network',async()=>{
  const w=worker(async()=>{throw new Error('offline');});
  let task;
  w.listeners.install({waitUntil:p=>task=p});
  await task;
  assert.deepEqual(w.events,['cached','skipWaiting']);
  const resources=[
    '/offline.html','/site-logo.css','/offline.css','/dist/ui/offline.js','/assets/offline-hills.svg',
    '/assets/fonts/dm-sans-latin.woff2','/favicon.ico','/assets/app-mark.png','/assets/my-solar-icon.svg','/assets/my-solar-mark.svg'
  ];
  assert.deepEqual([...w.stored.keys()],resources);
  for(const path of resources) assert.equal(await (await fetchEvent(w,path)).text(),path);
  assert.equal(await fetchEvent(w,'/offline.html',{method:'HEAD'}),null);
});
test('PWA: a failed download leaves the previous offline worker active',async()=>{
  const w=worker(undefined,new Error('download interrupted'));
  let task;
  w.listeners.install({waitUntil:p=>task=p});
  await assert.rejects(task,/download interrupted/);
  assert.deepEqual(w.events,[]);
});
test('PWA: offline navigation returns fallback and never stores app navigation',async()=>{const w=worker(async()=>{throw new Error('offline');});w.stored.set('/offline.html',new Response('Offline fallback'));const response=await fetchEvent(w,'/',{mode:'navigate'});assert.equal(await response.text(),'Offline fallback');assert.equal(w.stored.has('/'),false);});
test('PWA: activation deletes only this application cache prefix',async()=>{const w=worker();let task;w.listeners.activate({waitUntil:p=>task=p});await task;assert.deepEqual(w.deleted,['mysolar-static-obsolete']);});
test('PWA: offline without installed resources has an honest 503 state',async()=>{const w=worker(async()=>{throw new Error('offline');});const response=await fetchEvent(w,'/',{mode:'navigate'});assert.equal(response.status,503);});
