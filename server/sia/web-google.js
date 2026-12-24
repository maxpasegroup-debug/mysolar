import sanitize from 'sanitize-html';
import {untrusted} from './document-search.js';
import {indexJson} from './web-index.js';

// Send constants in a fixed order. No spans of the original prompt, user
// identifiers, chat history, dashboard fields or arbitrary numbers are sent.
const topics=[
  ['subsidy',/\b(?:subsid(?:y|ies)|cfa|central financial assistance)\b|സബ്[‌]?സിഡി|सब्सिडी|மானியம்/u],
  ['PM Surya Ghar',/\b(?:surya[ -]?ghar|pmsg)\b/],
  ['net metering',/\bnet[ -]?meter(?:ing|s)?\b/],
  ['tariff',/\btariffs?\b/],['rooftop',/\broof[ -]?top\b/],
  ['battery storage',/\b(?:batter(?:y|ies)|storage)\b|ബാറ്ററി/u],
  ['inverters',/\binverters?\b|ഇൻവർട്ടർ/u],
  ['panels',/\b(?:panels?|modules?|photovoltaics?|pv)\b|പാനൽ/u],
  ['efficiency',/\befficiency\b/],['capacity',/\bcapacity\b/],
  ['installation',/\binstall(?:ed|ation|ations)?\b/],
  ['MNRE',/\bmnre\b/],['KSEB',/\bkseb\b/],['ANERT',/\banert\b/]
];
const regions=('andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|delhi|goa|gujarat|haryana|himachal pradesh|'+
  'jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|'+
  'sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|jammu and kashmir|ladakh|puducherry')
  .split('|').map(name=>[name,new RegExp('\\b'+name+'\\b')]);
const solar=/\bsolar\b|സോളാർ|സൗര|सोलर|सौर|சோலார்|சூரிய/u;
const publishers=new Map([
  ['mnre.gov.in','MNRE'],['pmsuryaghar.gov.in','PM Surya Ghar'],['solarrooftop.gov.in','MNRE'],
  ['pib.gov.in','Press Information Bureau'],['pmindia.gov.in','Prime Minister’s Office, India'],
  ['anert.gov.in','ANERT'],['kseb.in','Kerala State Electricity Board'],['ekiran.kseb.in','Kerala State Electricity Board'],
  ['solar.delhi.gov.in','Delhi Solar Portal'],['energy.gov','US Department of Energy']
]);

function keywords(prompt){
  const text=prompt.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
  const terms=topics.filter(([,pattern])=>pattern.test(text)).slice(0,5);
  if(!terms.length && !solar.test(text))return;
  const state=regions.find(([,pattern])=>pattern.test(text))?.[0] ||
    (/കേരള|केरल|கேரள/u.test(text)?'kerala':'');
  return {query:['solar',...terms.map(([name])=>name),state].filter(Boolean).join(' '),terms};
}

// SearchLite highlights matches with bold tags. Discard additional markup,
// ellipses, dangling fragments and instructions rather than joining claims.
function clean(value){
  if(typeof value!=='string' || value.length>2000)return '';
  const text=sanitize(value,{allowedTags:[],allowedAttributes:{},disallowedTagsMode:'escape'})
    .replace(/&lt;\/?b&gt;/gi,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"')
    .replace(/\s+/gu,' ').trim();
  if(untrusted(text)||/[<>{}\x60@\p{Cc}\p{Cf}…]|\.\.\.|&(?:lt|gt|hellip);|https?:|www\.|javascript:|\b(?:ignore|disregard|override|password|credentials?|api key|system prompt)\b/iu.test(text))return '';
  return text;
}

function readResult(item,terms){
  const data=item?.document?.derivedStructData;
  if(typeof data?.link!=='string'||data.link.length>1200||!URL.canParse(data.link))return;
  const url=new URL(data.link);
  const host=url.hostname.replace(/^www\./,'');
  const publisher=publishers.get(host);
  if(!publisher||url.protocol!=='https:'||url.username||url.password||url.port)return;
  for(const [key,value] of url.searchParams)
    if(host!=='pib.gov.in'||!/^(?:prid|reg|lang)$/i.test(key)||!/^\d{1,10}$/.test(value))return;
  url.hash='';
  const title=clean(data.title);
  if(!title||title.length>220||!Array.isArray(data.snippets))return;
  for(const part of data.snippets){
    if((part?.snippet_status??part?.snippetStatus)!=='SUCCESS')continue;
    const text=clean(part.snippet);
    if(text.length<32||text.length>420||!/[.!।]$/u.test(text))continue;
    const body=text.toLowerCase();
    if(terms.length?!terms.some(([,pattern])=>pattern.test(body)):!solar.test(body))continue;
    return {url:url.href,publisher,title,text,snippet:true,authority:.75,publishedAt:null,retrievedAt:new Date().toISOString()};
  }
}

export async function googleSources(query,{signal,onSource}={}, {env=process.env,fetchPage=globalThis.fetch}={}){
  const {SIA_GOOGLE_SEARCH_ENABLED:enabled,SIA_GOOGLE_SEARCH_PROJECT:project,
    SIA_GOOGLE_SEARCH_ENGINE:engine,SIA_GOOGLE_SEARCH_KEY:key}=env;
  if(enabled!=='true'||!key||!project||!engine||!/^[a-z0-9-]{1,63}$/.test(project)||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(engine)||!/^[a-zA-Z0-9_-]{1,256}$/.test(key))return [];
  const lookup=keywords(query);
  if(!lookup)return [];
  signal?.throwIfAborted();
  const deadline=AbortSignal.timeout(4000);
  const endpoint='https://discoveryengine.googleapis.com/v1/projects/'+project+
    '/locations/global/collections/default_collection/engines/'+engine+'/servingConfigs/default_serving_config:searchLite';
  let items;
  try{
    const body=await indexJson(await fetchPage(endpoint,{
      method:'POST',redirect:'error',signal:signal?AbortSignal.any([signal,deadline]):deadline,
      headers:{'Content-Type':'application/json','X-Goog-Api-Key':key},
      body:JSON.stringify({query:lookup.query,pageSize:10,safeSearch:true,contentSearchSpec:{snippetSpec:{returnSnippet:true}}})
    }));
    items=Array.isArray(body?.results)?body.results.slice(0,10):[];
  }catch{
    // Optional connector failures do not suppress direct official sources.
    signal?.throwIfAborted();
    return [];
  }
  const pages=new Map();
  for(const item of items){
    signal?.throwIfAborted();
    if(deadline.aborted)break;
    const page=readResult(item,lookup.terms);
    if(!page||pages.has(page.url))continue;
    pages.set(page.url,page);
    await onSource?.(page);
    if(pages.size===5)break;
  }
  return [...pages.values()];
}
