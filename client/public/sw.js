/* Phase 7: public, invariant static assets only. No API or document/session response caching. */
const CACHE='mysolar-static-v40-support';
const OFFLINE=[
 '/offline.html','/site-logo.css','/offline.css','/dist/ui/offline.js','/assets/offline-hills.svg',
 '/assets/fonts/dm-sans-latin.woff2','/favicon.ico','/assets/app-mark.png','/assets/my-solar-icon.svg','/assets/my-solar-mark.svg'
];
const STATIC=new Set([...OFFLINE,"/energy-public.css","/assets/solar-energy-landscape.svg","/assets/solar-energy-meadow.svg","/boss-dashboard.css","/customer-dashboard.css","/customer-assistant.css","/solar-discovery.css","/onboarding.css","/public-header.css","/assets/solar-lighting-pumps.svg","/assets/dashboard-support-agent.webp","/assets/dashboard-category-illustrations.webp","/assets/solar-product-studio.webp","/assets/solar-company-finder.jpg","/assets/customer-rooftop-installer.jpg","/assets/customer-home-landscape.png","/assets/customer-home-solar.webp","/assets/dashboard-solar-home.webp","/assets/my-solar-reverse.svg","/landing.css","/assets/landing-solar-960.webp","/assets/fonts/noto-sans-telugu.woff2","/assets/app-192.png","/assets/app-512.png","/assets/apple-touch-icon.png","/manifest.webmanifest","/styles.css","/accounts.css","/organization.css","/marketplace.css","/purchase.css","/operations.css","/experience.css","/sia.css","/commercial.css","/src/legal-center.js","/src/api-client.js","/dist/ui/screens.css"]);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  // Refresh the entire fallback before replacing the worker used by open tabs.
  await cache.addAll(OFFLINE.map(path=>new Request(new URL(path,self.location.origin),{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('mysolar-static-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})());});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname==='/api'||url.pathname.startsWith('/api/')||url.search)return;
 if(request.mode==='navigate'){event.respondWith(fetch(request).catch(async()=>{let fallback;try{fallback=await caches.match('/offline.html',{cacheName:CACHE});}catch{}return fallback||new Response('MY SOLAR needs a connection.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}));return;}
 if(!STATIC.has(url.pathname))return;
 event.respondWith((async()=>{
   let cache;
   try{
     cache=await caches.open(CACHE);
     if(OFFLINE.includes(url.pathname)){
       const saved=await cache.match(url.pathname);
       if(saved)return saved;
     }
   }catch{}
   try{
     const response=await fetch(request,{cache:'no-store'});
     if(cache&&response.ok&&response.type==='basic')try{await cache.put(url.pathname,response.clone());}catch{}
     return response;
   }catch(error){
     const stored=cache?await cache.match(url.pathname):null;
     if(stored)return stored;
     throw error;
   }
 })());
});
