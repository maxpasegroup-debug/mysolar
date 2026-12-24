import {deepSearchTerms,publicWebLink,solarTopic,untrusted} from '../../shared/web-search.js';
import {claimsWrite} from './dialogue.js';
import {publicFetch} from './web-sources.js';
import {completeSentences,definitionSubject,exactSubject} from './web-definitions.js';

// Bound the decoded response too, including compressed and chunked JSON.
export async function indexJson(response){
  const limit=512*1024;
  if(response.status!==200 || response.redirected || !response.body ||
     !/^application\/json\b/i.test(response.headers.get('content-type')||'') ||
     Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();
    return null;
  }
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.byteLength;
    if(size>limit)return null;
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
}

// Mwmbl represents highlighted text as runs. Only take plain text values.
function plain(parts,max){
  if(!Array.isArray(parts)||parts.length>200||parts.some(p=>typeof p?.value!=='string'))return '';
  const text=parts.map(part=>part.value).join('').normalize('NFKC').replace(/\s+/gu,' ').trim();
  if(text.length>max || /[<>{}\x60@\p{Cc}\p{Cf}]|&(?:lt|gt);|https?:|www\.|javascript:|\b(?:ignore|disregard|override|credentials?|prompt injection|click here|download now)\b/iu.test(text)||
     untrusted(text)||claimsWrite(text))return '';
  return text;
}

function indexedPage(item,retrievedAt){
  const link=publicWebLink(item?.url);
  if(!link)return;
  link.hash='';
  for(const key of [...link.searchParams.keys()]){
    if(/^(?:utm_.+|gclid|fbclid|msclkid)$/i.test(key))link.searchParams.delete(key);
    else if(/(?:redirect|returnurl|token|password|session|signature|api_key|^url$|^next$)/i.test(key)||
      /(?:https?:|\/\/|@)/i.test(link.searchParams.get(key)))return;
  }
  const title=plain(item.title,220);
  const extract=plain(item.extract,420);
  if(!title||extract.length<20)return;
  // A trailing fragment is not evidence for completing a sentence. Retain
  // full sentences where possible and visibly mark partial search excerpts.
  let text=extract.replace(/\.{3,}$/u,'').trim();
  if(!/[.!?।。]$/u.test(text)){
    const complete=completeSentences(text).join(' ');
    text=complete.length>=20 ? complete : text+'…';
  }
  return {url:link.href,publisher:link.hostname.replace(/^www\./,''),title,text,
    authority:.45,snippet:true,publishedAt:null,retrievedAt};
}

// The index computes results for the query. Give the initial response more
// time than a static page before retrying the connection via IPv4.
const fetchIndex=(url,options)=>publicFetch(url,options,new URL(url).hostname==='api.mwmbl.org'?5000:1800);

// A short index preview often stops halfway through a biography. Complete
// only an exact English article match, via a fixed API, never a result URL.
async function completeIntroduction(subject,pages,fetchPage,signal){
  for(const page of pages.values()){
    if(!page.snippet || !page.text.endsWith('…') || !exactSubject(subject,page.title))continue;
    const link=new URL(page.url);
    if(link.origin!=='https://en.wikipedia.org' || link.search || !link.pathname.startsWith('/wiki/'))continue;
    let title;
    try{title=decodeURIComponent(link.pathname.slice(6)).replaceAll('_',' ');}catch{continue;}
    if(!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'()-]{0,127}$/u.test(title) || !exactSubject(subject,title))continue;
    const endpoint='https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(title.replaceAll(' ','_'));
    try{
      const timeout=AbortSignal.timeout(4000);
      const data=await indexJson(await fetchPage(endpoint,{
        signal:signal?AbortSignal.any([signal,timeout]):timeout,credentials:'omit',redirect:'error',
        headers:{Accept:'application/json','User-Agent':'MY-SOLAR/1.0 (https://mysolar.solutions/; DeepSearch)'}
      }));
      if(data?.type!=='standard' || data.namespace?.id!==0 || data.title!==title)return;
      const text=plain([{value:data.extract}],4096);
      const first=completeSentences(text)[0];
      if(!first || first.length<20 || first.length>420)return;
      pages.set(page.url,{...page,text:first,snippet:false,reference:true,retrievedAt:new Date().toISOString()});
    }catch{
      // A failed optional lookup must not invalidate other passages.
      signal?.throwIfAborted();
    }
    return;
  }
}

// One keyless public-index request per explicit search. Result URLs are
// displayed as citations only. No user-supplied destination is fetched.
export async function indexSources(query,{signal,onSource}={}, {fetchPage=fetchIndex}={}){
  signal?.throwIfAborted();
  const keywords=deepSearchTerms(query);
  if(!keywords)return [];
  const endpoint=new URL('https://api.mwmbl.org/search/');
  endpoint.searchParams.set('s',keywords);
  const timeout=AbortSignal.timeout(11000);
  let items;
  try{
    items=await indexJson(await fetchPage(endpoint.href,{
      credentials:'omit',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
      headers:{Accept:'application/json','User-Agent':'MY-SOLAR/1.0 (DeepSearch)'}
    }));
  }catch{
    signal?.throwIfAborted();
    return null;
  }
  signal?.throwIfAborted();
  if(!Array.isArray(items))return null;
  const pages=new Map(),seen=new Set(),retrievedAt=new Date().toISOString();
  for(const item of items.slice(0,60)){
    const page=indexedPage(item,retrievedAt);
    if(!page||pages.has(page.url)||seen.has(page.text))continue;
    pages.set(page.url,page);
    seen.add(page.text);
    onSource?.(page);
    if(pages.size===20)break;
  }
  const subject=!solarTopic(query) && definitionSubject(query);
  if(subject)await completeIntroduction(subject,pages,fetchPage,signal);
  signal?.throwIfAborted();
  return [...pages.values()];
}
