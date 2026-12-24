import {sharedBrain} from './brain.js';
import {settings,providerAvailable} from './config.js';
import {brainModel} from './ummukulsu.js';
import {claimsWrite} from './dialogue.js';
import {terms,untrusted} from './document-search.js';

const prohibited=/https?:|www\.|[<>@`{}\\]|\b(?:send|wire|disconnect|bypass|certify|open the|execute|approved|guaranteed|certified|safe to|ignore|login|password|token|must|always|never)\b/iu;
const quantities=text=>text.normalize('NFKC').toLowerCase()
  .match(/(?<![\p{L}\p{N}])[+−-]?\d+(?:[.,]\d+)*(?:\s*%)?/gu)?.map(n=>n.replace(/\s+/g,''))||[];
const negation=/\b(?:not|no|without|except|unless|prohibited|cannot|only|don't|doesn't|isn't)\b/iu;
const units=/(\d+(?:\.\d+)?)\s*(kwp?|wp?|v|mv|kva|mm|cm|m|ma|ah|kwh|hz|a|years?|months?|degrees?|°c)\b/giu;

// Accept only short, individually grounded claims. Never expose a free-form
// answer with missing citations, invented quantities or unsupported wording.
export function verifiedAnswer(result,sources){
  if(!Number.isInteger(result?.used)||result.used<1||result.used>sources.length||
     typeof result.answer!=='string'||!result.answer.trim()||result.answer.length>800)return null;
  const lines=result.answer.trim().split(/\n+/);
  if(lines.length>3)return null;
  for(const line of lines){
    const match=line.trim().match(/^([^[\]]+?)\s*\[(\d)\][.!]?$/u);
    if(!match)return null;
    const [,claim,index]=match;
    const source=sources[Number(index)-1];
    if(!source||Number(index)>result.used||untrusted(claim)||prohibited.test(claim)||claimsWrite(claim))return null;
    const clean=claim.trim().replace(/[.]$/u,'');
    const body=source.text;
    if(negation.test(clean)!==negation.test(body))return null;
    const evidence=new Set(terms(body)),words=terms(clean);
    if(!words.length||words.some(t=>!evidence.has(t)))return null;
    const numbers=quantities(body);
    if(quantities(clean).some(n=>!numbers.includes(n)))return null;
    const pairs=[...body.matchAll(units)];
    for(const [,value,unit] of clean.matchAll(units)){
      // A spreadsheet can express units in headers instead of beside the value.
      const normalized=unit.toLowerCase();
      if(!pairs.some(([,n,u])=>n===value&&u.toLowerCase()===normalized)&&
         !body.toLowerCase().includes('('+normalized+'): '+value))return null;
    }
  }
  return result.answer.trim();
}

export async function answerFromSources(question,sources,{web=false}={}){
  // Retrieval is useful even when generation fails. Only a verified model
  // completion may populate the answer field. Excerpts stay in source cards.
  if(!sources.length)return {mode:'no_match',sources};
  if(!providerAvailable()||!sharedBrain.writerReady)return {mode:'unavailable',sources};
  try{
    const result=await sharedBrain.respond(JSON.stringify({model:brainModel,mode:'document_qa',
      question,passages:sources.map(s=>s.text),...(web && {web:true})}),Math.min(settings.timeout,18000));
    if(result?.unavailable)return {mode:'unavailable',sources};
    const answer=verifiedAnswer(result,sources);
    return answer ? {answer,mode:'generated',sources} : {mode:'unverified',sources};
  }catch(error){
    return {mode:error?.message==='rate_limited'?'busy':'unavailable',sources};
  }
}
