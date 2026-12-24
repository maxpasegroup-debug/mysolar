import {HttpError} from '../errors.js';
import {answerFromSources,verifiedAnswer} from './document-answer.js';
import {deepSearchTerms,publicWebLink,solarPriceQuery,solarTopic,untrusted} from '../../shared/web-search.js';
import {claimsWrite} from './dialogue.js';
import {searchSources} from './web-sources.js';
import {googleSources} from './web-google.js';
import {indexSources} from './web-index.js';
import {priceAnswer} from './web-prices.js';
import {solarKnowledge} from './solar-knowledge.js';
import {rankWebSources} from './web-ranking.js';

function safeSource(source) {
  const {url,title,publisher,excerpt,retrievedAt}=source;
  return publicWebLink(url) &&
    [title,publisher,excerpt].every(value=>typeof value==='string' && value.trim() && !untrusted(value)) &&
    !claimsWrite(excerpt) && excerpt.length<=840 && Number.isFinite(Date.parse(retrievedAt));
}

// The direct page takes precedence over a search snippet for the same URL.
// Include both channels in the candidate set even when ten direct sites respond.
async function publicPages(query,{signal,onSource,allowGoogle}) {
  const urls=new Set();
  const options={signal,onSource:page=>{
    if(!urls.has(page.url)){
      urls.add(page.url);
      onSource(page);
    }
  }};
  const [direct,indexed]=await Promise.all([
    searchSources(query,options),allowGoogle ? googleSources(query,options) : []
  ]);
  const extra=indexed.filter(s=>!direct.some(page=>page.url===s.url));
  // Rank all the direct pages before picking which ones to retain. A fast
  // but irrelevant response must not displace a relevant official result.
  return direct.concat(extra);
}

// Keep conflicting claims side by side. If the local writer cannot cite its
// answer faithfully, the reader still gets the actual, labelled source text.
const restriction=/\b(?:paused|suspended|stopped|closed|no new applications|not accepting)\b/iu;
function extracts(sources,comparison,official) {
  const other=comparison==='conflict' || !official ? 1 : sources.findIndex((s,i)=>i>0 && restriction.test(s.excerpt));
  return [0,other>0?other:1].filter(i=>sources[i]).map(i=>'“'+sources[i].excerpt+'” ['+(i+1)+']').join('\n\n');
}

function grounded(answer,sources,official) {
  // Matching tokens alone cannot detect two amounts swapped between capacities.
  // Each selected sentence must be contiguous in its cited passage.
  if(!answer)return false;
  const normal=text=>text.replace(/\s+/g,' ').trim().replace(/[.]$/,'');
  const faithful=answer.split(/\n+/).every(line=>{
    const match=line.trim().match(/^(.+?)\s*\[(\d)\][.!]?$/u);
    if(!match)return false;
    const cited=sources[Number(match[2])-1]?.excerpt;
    const claim=normal(match[1]);
    if(!cited || !claim || /(?:…|\.{2})$/u.test(claim))return false;
    const body=normal(cited);
    const start=body.indexOf(claim);
    const end=start+claim.length;
    return start>=0 && (!start || /[.!?] $/.test(body.slice(0,start))) &&
      (end===body.length || /^[.!?] /.test(body.slice(end)));
  });
  return faithful && (!official || !sources.some(s=>restriction.test(s.excerpt)) || restriction.test(answer));
}

export async function searchWeb(query,{signal,progress}, {
  retrieve=publicPages, index=indexSources, retail, rank=rankWebSources, generate=answerFromSources, allowGoogle=false, deep=false, language
}={}) {
  signal.throwIfAborted();
  if(deep && !deepSearchTerms(query))
    throw new HttpError(400,'WEB_PRIVATE','Use public search terms without private details.');
  const prices=solarPriceQuery(query);
  if(!prices){
    const library=await solarKnowledge(query,{language,deep});
    signal.throwIfAborted();
    if(library)return library;
  }
  progress('searching',0);
  if(prices)return priceAnswer(query,prices,{signal,progress},{deep,retail});
  const seen=new Set();
  const onSource=page=>{
    if(!seen.has(page.url)){
      seen.add(page.url);
      progress('searching',seen.size);
    }
  };
  const official=!deep || solarTopic(query);
  const [direct,wide]=await Promise.all([
    official ? retrieve(query,{signal,allowGoogle,onSource}) : [],
    deep ? index(query,{signal,onSource}) : []
  ]);
  signal.throwIfAborted();
  const pages=direct.concat((wide||[]).filter(page=>!direct.some(s=>s.url===page.url)));
  if(!pages.length && (!deep || !wide))throw new HttpError(503,'WEB_UNAVAILABLE',deep
    ? 'DeepSearch could not reach the web index. Please try again.'
    : 'No official solar sites responded. Please try again.');
  progress('comparing',pages.length);
  const {sources,comparison,definition}=rank(query,pages,{general:!official});
  if(!sources.length || !sources.every(safeSource)){
    if(deep && !wide)throw new HttpError(503,'WEB_UNAVAILABLE','DeepSearch could not reach the web index. Please try again.');
    throw new HttpError(422,'WEB_NO_MATCH',deep
      ? 'DeepSearch found no matching public sources. Try shorter or more specific search terms.'
      : 'No reliable match on the solar sites checked. Try a more specific solar topic.');
  }
  progress('checking',sources.length);
  for(const source of sources) {
    if(pages.some(page=>page.snippet && page.url===source.url))source.snippet=true;
  }
  const checkedAt=new Date().toISOString();
  let answer,mode='extracts';
  if(comparison!=='conflict'){
    progress('writing',sources.length);
    // Reuse the private local QA worker and its claim, unit and citation
    // checks. Only public passages reach this call, never a company record.
    const passages=sources.slice(0,4).map(({excerpt})=>({text:excerpt}));
    const result=await generate(query.length>600?deepSearchTerms(query):query,passages,{web:true});
    signal.throwIfAborted();
    const introduction=definition && passages[0].text+' [1]';
    if(result.mode==='generated' && grounded(result.answer,sources,official) &&
        (!definition || result.answer.split('\n')[0].trim()===introduction)){
      answer=result.answer;
      mode='generated';
    }else if(definition){
      // A related fact alone does not answer "Who is ...?". The top passage
      // is one complete sentence, subject to the same checks as the writer.
      const line=verifiedAnswer({answer:introduction,used:1},passages);
      if(grounded(line,sources,official)){
        answer=line;
        mode='cited';
      }
    }
  }
  const regionUnsupported=official && /\b(?:kerala|kseb|anert)\b|കേരള|केरल|கேரள/iu.test(query) &&
    !sources.some(s=>/\b(?:kerala|kseb|anert)\b|കേരള/iu.test(s.excerpt));
  return {
    mode:'ai_selection',answer:answer||extracts(sources,comparison,official),factIds:[],questionIds:[],usage:null,
    web:{mode,comparison,checkedAt,sources,regionUnsupported,
      ...(deep && {deep:true,indexUnavailable:!wide})},
    event:answer?'web_answer_cited':'web_sources_returned'
  };
}
