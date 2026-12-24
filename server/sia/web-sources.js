import {get} from 'node:https';
import {Readable} from 'node:stream';
import sanitize from 'sanitize-html';

// A question selects topics locally. No prompt, location, company identifier,
// application cookies or URL from a message ever goes to an external service.
const pib=(id,title)=>({
  url:`https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=${id}&lang=2&reg=48`,
  publisher:'Press Information Bureau',title,authority:1
});
const energy=(slug,title)=>({
  url:'https://www.energy.gov/cmei/systems/'+slug,
  publisher:'US Department of Energy',title,authority:0.95
});
const policy=[
  {url:'https://www.pmindia.gov.in/en/news_updates/cabinet-approves-pm-surya-ghar-muft-bijli-yojana-for-installing-rooftop-solar-in-one-crore-households/',
    publisher:'Prime Minister’s Office, India',title:'PM Surya Ghar · Cabinet approval and residential subsidy',authority:1},
  pib(2351419,'PM Surya Ghar · Application update from MNRE'),
  pib(2010674,'PM Surya Ghar · Subsidy, eligibility and how to apply'),
  {url:'https://solar.delhi.gov.in/page/central-subsidy',publisher:'Delhi Solar Portal',
    title:'PM Surya Ghar · Central subsidy for rooftop solar',authority:0.9},
  pib(2111106,'PM Surya Ghar · Installation progress and subsidy details')
];
const news=[
  pib(2353984,'PM Surya Ghar · Rooftop installations and scheme progress'),
  pib(2353070,'India · Installed renewable energy and solar power capacity'),
  pib(2353789,'India · Solar module and cell manufacturing, PLI and ALMM')
];
const kerala=[
  {url:'https://ekiran.kseb.in/public/faqs',publisher:'Kerala State Electricity Board',
    title:'Kerala · Rooftop solar and net metering FAQs',authority:0.95},
  {url:'https://factcheck.kerala.gov.in/365/Claims-of-loss-for-solar-consumers-due-to-billing-change-are-false.html',
    publisher:'FactCheck Kerala',title:'Kerala · Solar billing clarification (Malayalam)',authority:0.9}
];
const technology=[
  energy('solar-photovoltaic-technology-basics','Solar photovoltaic technology'),
  energy('solar-integration-inverters-and-grid-services-basics','Solar inverters and grid services'),
  energy('solar-photovoltaic-system-design-basics','Solar photovoltaic system design'),
  energy('energy-storage-basics','Energy storage'),
  energy('solar-photovoltaic-performance-and-efficiency-basics','Solar panel performance and efficiency'),
  energy('articles/solar-plus-storage-101','Solar and battery storage')
];

function candidates(query){
  const local=/\b(?:kerala|kseb|anert)\b|കേരള|കെഎസ്ഇബി/u.test(query);
  const scheme=/\b(?:subsid\w*|schemes?|surya|ghar|suryaghar|pmsg|yojana|cfa|mnre|government|incentives?|eligibility|loans?|apply|applications?|net[- ]?meter\w*|rooftop)\b|സബ്[‌]?സിഡ|സൂര്യ|പദ്ധതി|പുരപ്പുറ|മീറ്ററ|सब्सिडी|மானியம்/u.test(query);
  const industry=/\b(?:news|updates?|prices?|industry|capacity|manufactur\w*|almm|pli|installed|india)\b|വാർത്ത|വില|ഇന്ത്യ/u.test(query);
  const technical=/\b(?:inverters?|batter\w*|storage|panels?|modules?|photovoltaics?|pv|efficiency|grid)\b|ബാറ്ററി|ഇൻവർട്ടർ|പാനൽ/u.test(query);
  const pages=[];
  if(scheme || local)pages.push(...policy);
  if(local)pages.push(...kerala);
  if(industry)pages.push(...news);
  else if(scheme)pages.push(news[0]);
  if(technical || !pages.length)pages.push(...technology);
  return pages.slice(0,10);
}

// Strip non-content elements before reading text. Retain real paragraph and
// table row boundaries so unrelated claims don't get joined into one passage.
const markup={
  allowedTags:['p','li','br','h1','h2','h3','h4','h5','h6','tr','td','th','div','section'],
  allowedAttributes:{},nestingLimit:60,
  nonTextTags:['head','style','script','noscript','svg','iframe','object','nav','footer','header',
    'aside','template','button','textarea','select','option','hidden'],
  transformTags:{'*':(tagName,attribs)=>{
    const hidden=Object.hasOwn(attribs,'hidden') || attribs['aria-hidden']==='true' ||
      /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attribs.style || '');
    return {tagName:hidden?'hidden':tagName,attribs:{}};
  }}
};
const unsafe=/(?:\bignore|disregard|override|forget)\b.{0,75}\b(?:previous|above|prompt|instructions?|rules?|policies)|\b(?:system|developer|assistant)\s*:|\b(?:api key|password|bearer token|system prompt|private key)\b|javascript:|[<>{}`]|&(?:lt|gt);/iu;

function paragraphs(html){
  let row=false;
  const cleaned=sanitize(html,markup)
    .replace(/[\r\n]+/g,' ')
    .replace(/<[^>]*>/g,tag=>{
      if(tag==='<tr>'){row=true;return '\n';}
      if(tag==='</tr>')row=false;
      return row?' ':'\n';
    })
    .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#(?:39|x27);/gi,"'")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]{1,64}@[\w.-]+\.\w+/giu,' ');
  const unique=new Set();
  for(const raw of cleaned.split('\n')){
    const line=raw.replace(/\s+/gu,' ').trim();
    if(line.length>=18 && line.length<=5000 && !unsafe.test(line))unique.add(line);
  }
  const text=[...unique].join('\n');
  return text.length>32000?text.slice(0,text.lastIndexOf('\n',32000)):text;
}

// Publication dates come from the article, never a footer, fetch time or
// HTTP Last-Modified header. Unknown dates stay unknown.
function publication(html){
  const iso=html.match(/<meta\s+property="article:published_time"\s+content="(\d{4}-\d\d-\d\d)/i)?.[1];
  const stamp=html.match(/\b(\d\d? [A-Z]{3} \d{4}) \d\d?:\d\d[AP]M by PIB\b/i)?.[1] ||
    html.match(/<span class="date"\s*>\s*(\d\d? [a-z]{3}, \d{4})/i)?.[1] ||
    html.match(/<span class="art-date">.{0,100}?, (\d\d?(?:st|nd|rd|th) [a-z]+ \d{4})/i)?.[1];
  const value=iso || (stamp && stamp.replace(/(\d)(?:st|nd|rd|th) /i,'$1 ')+' UTC');
  const time=Date.parse(value);
  return Number.isFinite(time) && time<=Date.now()?new Date(time).toISOString().slice(0,10):null;
}

const maxBytes=512*1024;
const nativeFetch=globalThis.fetch;
export async function publicFetch(url,options,firstAttemptMs=2100){
  // On slow dual-stack links Node can time out while choosing a family.
  // Retry only connection failures over IPv4, without process-wide changes.
  if(globalThis.fetch!==nativeFetch)return globalThis.fetch(url,options);
  const attempt=new AbortController();
  const timer=setTimeout(()=>attempt.abort(),firstAttemptMs);
  const {signal,headers}=options;
  try{
    return await nativeFetch(url,{...options,signal:AbortSignal.any([signal,attempt.signal])});
  }catch(error){
    if(signal.aborted || (!attempt.signal.aborted &&
        !['UND_ERR_CONNECT_TIMEOUT','ECONNRESET','EAI_AGAIN','UND_ERR_SOCKET'].includes(error.cause?.code)))throw error;
  }finally{clearTimeout(timer);}
  return new Promise((resolve,reject)=>{
    get(url,{signal,family:4,autoSelectFamily:false,headers:{...headers,'Accept-Encoding':'gzip'}},res=>{
      const encoding=res.headers['content-encoding']||'identity';
      if(res.statusCode!==200 || !['identity','gzip'].includes(encoding)){
        res.destroy();
        return reject(new Error('Invalid source response'));
      }
      let body=Readable.toWeb(res);
      if(encoding==='gzip')body=body.pipeThrough(new DecompressionStream('gzip'));
      resolve(new Response(body,{headers:res.headers}));
    }).on('error',reject);
  });
}

export async function readPublicHtml(source,fetchPage,signal,limit=maxBytes){
  const response=await fetchPage(source.url,{signal,redirect:'error',credentials:'omit',
    headers:{Accept:'text/html, application/xhtml+xml','User-Agent':'MY-SOLAR/1.0'}});
  if(response.status!==200 || response.redirected || !response.body ||
      !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('content-type')||'') ||
      Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();
    return null;
  }
  let size=0;
  const chunks=[];
  for await(const chunk of response.body){
    size+=chunk.byteLength;
    if(size>limit)return null; // cancels the stream even with a compressed or missing length
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readPage(source,fetchPage,signal){
  const html=await readPublicHtml(source,fetchPage,signal);
  if(!html)return null;
  const text=paragraphs(html);
  if(!text || !/(?:solar|photovoltaic|energy storage|surya ghar|സോളാർ|സൗര)/iu.test(text))return null;
  return Object.freeze({...source,text,publishedAt:publication(html),retrievedAt:new Date().toISOString()});
}

export function createSourceSearch(fetchPage=publicFetch, {timeoutMs=7000,cacheMs=180000,
  choose=candidates,read=readPage,byHost=false,failureCacheMs=10000}={}){
  // Only public, fixed resources can become cache keys. No per-user or
  // per-query data is retained. Coalesce concurrent requests for one page.
  const cache=new Map(),inflight=new Map();
  async function load(source,signal){
    const cached=cache.get(source.url);
    if(cached && Date.now()<cached.until)return cached.page;
    let task=inflight.get(source.url);
    if(!task){
      const controller=new AbortController();
      task={controller,readers:0};
      inflight.set(source.url,task);
      task.promise=read(source,fetchPage,controller.signal).catch(()=>null).then(page=>{
        if(!controller.signal.aborted)cache.set(source.url,{page,until:Date.now()+(page?cacheMs:Math.min(cacheMs,failureCacheMs))});
        return page;
      }).finally(()=>{if(inflight.get(source.url)===task)inflight.delete(source.url);});
    }
    task.readers++;
    let stop;
    const cancelled=new Promise(resolve=>{stop=()=>resolve(null);signal.addEventListener('abort',stop,{once:true});});
    try{return await Promise.race([task.promise,cancelled]);}
    finally{
      signal.removeEventListener('abort',stop);
      if(--task.readers===0 && signal.aborted){
        task.controller.abort();
        if(inflight.get(source.url)===task)inflight.delete(source.url);
      }
    }
  }
  return async function search(query,{signal,onSource}={}){
    signal?.throwIfAborted();
    const timeout=AbortSignal.timeout(timeoutMs);
    const deadline=signal?AbortSignal.any([signal,timeout]):timeout;
    const queue=choose(query.normalize('NFKC').toLowerCase());
    const pages=[];
    async function worker(pending){
      while(pending.length && !deadline.aborted){
        const page=await load(pending.shift(),deadline);
        if(page && !deadline.aborted){
          pages.push(page);
          await onSource?.(page);
        }
      }
    }
    const groups=byHost ? Object.values(Object.groupBy(queue,s=>new URL(s.url).hostname)) : Array(4).fill(queue);
    await Promise.all(groups.map(worker));
    signal?.throwIfAborted();
    return pages;
  };
}

export const searchSources=createSourceSearch(publicFetch);
