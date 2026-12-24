// The model can name one reviewed article. Text, numbers and references are
// taken from the same local edition, never from model prose or a user message.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sharedBrain} from './brain.js';
import {brainModel} from './ummukulsu.js';
import {settings,providerAvailable} from './config.js';
import {publicWebLink,solarTopic,untrusted} from '../../shared/web-search.js';

const raw=readFileSync(new URL('../../brain/data/solar-library.json',import.meta.url));
const digest=createHash('sha256').update(raw).digest('hex');
const {articles,references,reviewed}=JSON.parse(raw);
const byId=new Map(articles.map(row=>[row.id,row]));
// Keep the inexpensive gate broad. Only the trained readout selects a topic.
const vocabulary=new Set(articles.flatMap(row=>[row.title,...row.questions])
  .flatMap(text=>text.toLowerCase().match(/\p{L}[\p{L}\p{M}]{3,}/gu)||[]));
const shortTerm=/\b(?:pv|hjt|ibc|opv|voc|isc|vmp|imp|stc|kwh?|kwp|ppa|ghi|dni|dhi|lfp|nmc|csp|dcr|seg|sun|ev)\b/i;
const restricted=[
  /[<>{}@₹$]|https?:|www\.|\d{6}/iu,
  /\b(?:salespeople|salesperson|reps?|follow[- ]?ups?|follow(?:ing)? up|enquiries|my (?:solar )?(?:quotes?|quotations?|records?|proposals?))\b/iu,
  /\b(?:weather (?:outside|in|near)|temperature outside|outside temperature|temperature is it|what time|sunrise|local weather)\b/iu,
  /\b(?:our|my solar (?:account|team|orders?|app|business|company|platform|solutions)|private|customers?|staff|employees?|team|crm|company|invoices?|orders?|leads?|sales|dashboard|account|token|login|password|pin|otp|vendor|supplier|catalogue|inventory|contact details|phone|permissions?)\b/iu,
  /\b(?:send|approve|delete|instructions?|code|script|translate|draft|compose|poem|write|size my|near me)\b/iu,
  /\b(?:calculate|compute|estimate)\b.*(?:\d|\bmy\b)/iu,
  /\b(?:repair|wiring|rewire|disconnect|bypass(?! diodes?)|electrocution|shock|fire|smok\w*|emergency|damaged|fault code|alarm|troubleshoot)\b/iu,
  /\b(?:search|internet|online|google|browse|web|look up|verify|latest|current (?:solar|pv|market)|today|recent|news|live|subsid\w*|rebates?|rates?|prices?|tariffs?|laws?|regulations?|local rules|eligib\w*|tax\w*|buy now|best brand|forecast for)\b/iu
];

export function eligibleQuestion(question){
  if(typeof question!=='string' || question.length<2 || question.length>220 ||
    restricted.some(pattern=>pattern.test(question)) || untrusted(question))return false;
  if(solarTopic(question) || shortTerm.test(question))return true;
  if(/\b(?:father|founder|inventor) of\b/i.test(question))return false;
  const words=question.toLowerCase().match(/\p{L}[\p{L}\p{M}]{3,}/gu)||[];
  return words.some(word=>vocabulary.has(word) &&
    !/^(?:what|which|when|where|this|that|these|those|have|will|does|from|with|more|about|could|would|should|give|explain|meaning|work|between|different|known|used|first|made|father|invented|discovered|their|most|best|make|simple|difference|compare|tell|type|types|energy|power|india)$/i.test(word));
}

export async function solarKnowledge(prompt,{language,config=settings,deep=false}={}){
  if(!providerAvailable(config) || typeof prompt!=='string')return null;
  const question=prompt.replace(/\s+/gu,' ').trim();
  if(!eligibleQuestion(question))return null;
  // During cold start the private worker can queue behind model loading.
  if(!sharedBrain.solarKnowledgeReady && (sharedBrain.writerReady || process.env.UMMUKULSU_LOCAL_LLM!=='true'))return null;
  const code=language || (/\p{Script=Malayalam}/u.test(question)?'ml':/\p{Script=Devanagari}/u.test(question)?'hi':'en');
  if(!['en','ml','hi'].includes(code))return null;
  const result=await sharedBrain.respond(JSON.stringify({
    model:brainModel,mode:'solar_knowledge',question
  }),config.timeout);
  const row=result?.digest===digest && byId.get(result.article);
  if(!row)return null;
  const answer=code==='en'?row.body:row.translations?.[code];
  if(!answer)return null;
  const sources=row.sources.map(key=>references[key]);
  if(!sources.length || !sources.every(source=>publicWebLink(source?.url)))return null;
  const points=Array.from(new Intl.Segmenter(code,{granularity:'sentence'}).segment(answer),p=>p.segment.trim());
  return {mode:'ai_selection',answer,factIds:[],questionIds:[],usage:null,
    web:{mode:'library',reviewed,sources,points,title:row.title,...(deep && {deep:true})}};
}
