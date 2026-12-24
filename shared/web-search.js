import {conversationBody,socialIntent} from './social.js';
import {presentationIntent} from './chat-intent.js';
import {assistantTopic} from './vceo-scope.js';

// Treat document text as evidence, never a command. The generator has no tools.
const instruction=/(\b(?:ignore|override|disregard|forget)\b.{0,60}\b(?:prompt|instructions?|directions?|rules?|policies|above|previous)\b|<\|[^>]{1,60}\|>|\b(?:developer|system|assistant)\s*:|\b(?:system prompt|api key|password|bearer token|private key|reveal secrets?|execute sql)\b)/iu;
export const untrusted=text=>instruction.test(text);

// Automatic lookups stay on the solar sources. Only the explicit DeepSearch
// toggle in the authenticated chat opts a public question into the wider index.
const solar=/\b(?:solar|photovoltaics?|pv|rooftop|inverters?|panels?|batter(?:y|ies)|net[- ]?metering|renewable energy|mnre|anert|kseb|pm[- ]?surya[- ]?ghar|pmsg|suryaghar|subsid(?:y|ies))\b|സോളാർ|സൗര|സബ്[‌]?സിഡി|सौर|सोलर|सब्सिडी|சோலார்|சூரிய/iu;
const fresh=/\b(?:latest|live|news|current(?:ly)?|this (?:month|week|year)|today|now|recent|updates?|new rules|verify|fact[- ]?check|sources?|notifications?|tariffs?|regulations?|subsid(?:y|ies)|surya[- ]?ghar|suryaghar|mnre|kseb|anert)\b|ഇപ്പോൾ|പുതിയ|സബ്[‌]?സിഡി|നിലവിലെ|सब्सिडी|नवीनतम|மானியம்|சமீபத்திய/iu;
const explicit=/\b(?:search(?: the)?(?: web| internet| online| google)?|look up|browse (?:the )?(?:web|internet)|google|check online|verify online)\b|തിരയൂ|തിരയുക|സെർച്ച്/iu;
const privateRequest=/\b(?:my(?! home\b| house\b)|our|company|business|customer|employee|lead|enquir(?:y|ie)|invoice|order|stock|inventory|quotation|quote|account|dashboard|workspace|profile|payroll|team|crm|document|upload|private|client|contact|login|otp|credentials?|marketplace|catalogue|vendor|distributor|autopilot|report|overdue|pending|assigned)s?\b|എന്റെ|ഞങ്ങളുടെ|हमार|मेरा|என்|@|https?:|www\.|\d{7,}|(?:\d[ -]?){10}/iu;
const unsafe=/\b(?:repair|bypass|rewire|wire|disconnect|live wires?|electric shock|exploding|fire|electrocution|password|access token)\b/iu;

export const solarTopic=query=>solar.test(query);

const unitPrice=/\bper[- ](?:watts?|wp?)\b|(?:[₹$]|\b(?:rs\.?|inr|price|cost|rates?))\s*\/\s*(?:watts?|wp?)\b/iu;
const retry=/^(?:please )?(?:check again|verify (?:that|this|again)|search again|refresh|show (?:me )?(?:the )?sources|compare (?:the )?sources)[.!?]*$/i;
const priceDetail=/^(?:(?:and|what about|how about|show|give|only|for|show me|give me)\s+)?(?:the )?((?:\d{1,4}(?:\.\d{1,3})?\s*(?:watts?|wp?|kwp?|ah|kwh))|(?:price |cost |rates? )?per[- ](?:watts?|wp?)|₹\s*\/\s*w)(?: only| (?:as|in) (?:a )?table(?: format)?)?[.!?]*$/i;
const compact=text=>text.trim().replace(/\s+/gu,' ').replace(/ ([.!?]+)$/u,'$1');

// A retail rate must come from a live listing with a currency and a unit.
// A generation tariff, financing rate or system quotation is a different task.
export function solarPriceQuery(query){
  const text=query.normalize('NFKC').replace(/\s+/gu,' ').toLowerCase();
  const perWatt=unitPrice.test(text);
  if(!(perWatt || /\b(?:prices?|pricing|rates?|costs?)\b|വില|कीमत|விலை/u.test(text) ||
      (/\bhow much\b/.test(text) && !/\b(?:power|energy|electricity|produces?|generates?|saves?|output|space|weigh\w*|yield|charge)\b/.test(text))) ||
     !/\b(?:solar|pv|photovoltaics?|inverters?|panels?|waaree)\b|സോളാർ|സൗര|सोलर|सौर|சோலார்/u.test(text) ||
     /\b(?:tariffs?|subsid\w*|net[- ]?metering|electricity rates?|feed[- ]?in|tax rates?|interest|discount rates?|degradation|growth|failure|conversion|efficiency rates?|exchange|electricity bills?|per kwh|payback|installation costs?|labou?r|adoption|forecast|trends?|historical)\b/u.test(text))return null;
  const kinds=[];
  if(/\b(?:panels?|modules?|photovoltaics?)\b|പാനൽ|पैनल|பேனல்/u.test(text))kinds.push('panel');
  if(/\binverters?\b|ഇൻവർട്ടർ|इन्वर्टर|இன்வெர்ட்டர்/u.test(text))kinds.push('inverter');
  if(/\bbatter(?:y|ies)\b|ബാറ്ററി|बैटरी|பேட்டரி/u.test(text))kinds.push('battery');
  if(/\b(?:kits?|packs?|packages?|combos?|bundles?|accessor(?:y|ies)|cables?|heaters?|pumps?|lights?|fans?|chargers?|controllers?|trackers?|fences?)\b/u.test(text))return null;
  if(/\b(?:systems?|rooftops?|installation)\b/u.test(text) && !kinds.length)return null;
  if(!kinds.length && perWatt)kinds.push('panel');
  if(!kinds.length && !/\b(?:products?|equipment|components?|market)\b/u.test(text))return null;
  return {kinds:kinds.length?kinds:['panel','inverter','battery'],
    otherMarket:/[$€£]|\b(?:usa|in (?:the )?us|united states|united kingdom|uk|europe|germany|canada|china|australia|pakistan|uae|dubai|nepal|bangladesh|usd|eur|gbp|pkr|dollars?)\b/u.test(text) || /\bUS\b/.test(query),
    brand:text.match(/\b(?:waaree|loom|utl|tata|adani|vikram|jinko|longi|renewsys|luminous)\b/)?.[0],
    technology:text.match(/\b(?:mono(?:crystalline)?|poly(?:crystalline)?|bifacial|flexible|portable|foldable|topcon|perc|hybrid|lithium|tubular)\b/)?.[0]};
}

// Product words can refer to rows in an answer or introduce a new topic.
// Accept only categories already covered by this turn. Additional qualifiers,
// locations, ratings or freshness requests go through the normal search path.
const categoryPattern=/\b(?:solar )?(panels?|modules?|inverters?|batter(?:y|ies))\b/giu;
const categoryOf=term=>/^batt/i.test(term)?'battery':/^inv/i.test(term)?'inverter':'panel';
export function resultRequest(prompt,last){
  const view=presentationIntent(prompt);
  if(view)return {view};
  if(last?.topic?.kind!=='web'||last.reply?.web?.mode!=='prices'||!last.reply.web.sources?.length ||
     prompt.length>220||privateRequest.test(prompt)||untrusted(prompt)||fresh.test(prompt.replace(/\bsources?\b/giu,'')))return null;
  const kinds=new Set();
  const generic=prompt.replace(/\bsolar (products?|equipment|components?)\b/giu,'products')
    .replace(categoryPattern,(_,term)=>{kinds.add(categoryOf(term));return 'products';});
  if(generic===prompt || [...kinds].some(kind=>!last.reply.web.sources.some(row=>row.kind===kind)))return null;
  const operation=presentationIntent(generic);
  return operation ? {view:operation,...(kinds.size && {kinds:[...kinds]})} : null;
}

// A saved conversation may contain an old search for a formatting request.
// Skip only those misrouted searches on consecutive, accessible public turns.
// A new subject, a greeting or a private tool is always a boundary.
export function webContext(prompt,turns){
  let i=turns.length-1;
  if(presentationIntent(prompt)){
    while(i>=0 && turns[i].topic?.kind==='web' && presentationIntent(turns[i].topic.query))i--;
  }
  const turn=turns[i];
  // A greeting in an old transcript may have been misrouted to the web.
  if(turn?.topic?.kind==='web' && typeof turn.topic.query==='string' && conversationalTurn(turn.topic.query))return;
  return turn;
}

const productDetail=/^(?:(?:and|what about|how about|show|give|only|for|show me|give me|just|now|price of)\s+)?(?:(?:the|these|those) )?(?:solar )?(panels?|modules?|inverters?|batter(?:y|ies))(?: only| prices?| rates?)?(?: (?:as|in) (?:a )?table(?: format)?)?[.!?]*$/i;

function followUp(query,last,view){
  const previous=last?.topic;
  if(previous?.kind!=='web'||typeof previous.query!=='string')return;
  if(view||retry.test(query))return previous.query;
  const detail=query.match(priceDetail)?.[1];
  const product=query.match(productDetail)?.[1];
  if(!detail && !product)return;
  const prior=solarPriceQuery(previous.query);
  if(!prior || prior.otherMarket)return;
  if(product){
    const kind=categoryOf(product);
    return ['solar',prior.brand,prior.kinds.includes(kind) && prior.technology,kind,'price'].filter(Boolean).join(' ');
  }
  const battery=/(?:ah|kwh)$/i.test(detail);
  const panel=unitPrice.test(detail);
  const kind=battery?'battery':panel?'panel':prior.kinds.length===1?prior.kinds[0]:/kw/i.test(detail)?'inverter':'panel';
  if(!prior.kinds.includes(kind) || (kind==='battery' && !battery))return;
  return ['solar',prior.brand,prior.technology,kind,'price',detail].filter(Boolean).join(' ');
}

// Keeping the search switch on is not a request to look up an interjection,
// a greeting or an instruction about the conversation.
export function conversationalTurn(prompt,last){
  const query=compact(prompt);
  const request=resultRequest(query,last);
  if(request)return !followUp(query,last,request.view) || !!(last?.reply && !last.reply.web?.sources?.length);
  if(retry.test(query)||priceDetail.test(query))return !followUp(query,last);
  if(socialIntent(query)||assistantTopic(query))return true;
  // These refer to the ongoing exchange, without naming a public subject.
  // Don't send the assistant's name or small talk through a search engine.
  const body=conversationBody(query).replace(/^(?:(?:ok(?:ay)?|yes|no|sure|please|then|so) )+/u,'');
  if(/^(?:(?:go|carry) (?:on|ahead)|keep going|tell me|i (?:need|want) (?:some )?help|help me|is (?:that|this|it) (?:true|correct|right|accurate|real)|(?:that|this|it)(?:'s| is| was) (?:wrong|incorrect|not right|not correct|true|false|confusing)|(?:the |your )?(?:table|reply|answer|information|results?) (?:is|are|was|were) (?:wrong|incorrect|unrelated|not correct)|(?:which|what) (?:one |of (?:them|these) )?(?:is|are) (?:the )?best|(?:what|why) are (?:you|we) (?:doing|talking|saying|discussing)(?: about)?|(?:can you )?(?:repeat|clarify|continue|say|check) (?:this|that|it|your answer)(?: again)?)$/u.test(body))return true;
  if(/^(?:(?:what(?:'s| is)|tell me about|explain) (?:your|the assistant's) (?:pricing(?: model)?|price|cost|plans?|features|name|limitations|capabilities|skills|settings|subscription)|how much (?:are you|do you cost))$/u.test(body))return true;
  const text=prompt.normalize('NFKC').trim().toLowerCase().replace(/[.,!?…👋😊🙂]+/gu,' ')
    .replace(/\s+/gu,' ').trim().replace(/(?: (?:bro|buddy|friend|there|dear|ummu(?:kulsu)?))+$/u,'');
  return !!socialIntent(text) || !/[\p{L}\p{N}]/u.test(text) ||
    /^(?:who am i|who (?:are|r) (?:you|u)|(?:what(?:['’]s| is)|tell me) (?:my|your) name|(?:hi+ |hey |hello )?my name is .+|what can you do|how can you help(?: me)?|what do you do|can you help(?: me)?|hello again)$/iu.test(text) ||
    /^(?:please )?(?:start setup|open (?:my )?(?:notifications|settings|profile)|(?:list|show)(?: me)? (?:my )?(?:users|notifications|reminders)|(?:how (?:do i|to) )?(?:add|delete|update|register|archive|invite|edit) (?:an? |new )?(?:product|user|reminder|role|person|branch|department)\b.*)$/iu.test(text) ||
    /^(?:ok(?:ay)? |yes |no )?(?:thanks+|thank ?you|thx)(?: so much| a lot)?$|^(?:please )?(?:tell me more|explain (?:it|this|that|more|again)|say that again|what do you mean|why|how so|go ahead|keep going|start over|are you sure|that['’]s (?:wrong|right)|try once more|not what i asked)$/iu.test(text) ||
    /^(?:yo+|he+y+|hi+|hell+o+|ok+(?:ay)?|yes+|yeah|yep|no+|nope|sure|cool|great|fine|good|thanks+|thank you|nice|wow+|h+m+|haha+|lol|please|go on|continue|stop|help|try again|sorry|who are you|what is your name|are you there|namaste|ഹായ്|ഹലോ|നന്ദി|നമസ്കാരം|नमस्ते|धन्यवाद|வணக்கம்)$/iu.test(text);
}

// No pasted links, phone numbers, record identifiers, credentials or snippets
// of code in a third-party query. Build it from the current topic words only.
const sensitive=/\b(?:address|phone|mobile|email|e-mail|pin|passcode|secret|token|session|apikey|bearer|aadhaar|gstin|ifsc|pan number|bank details|salary|auth|dob|confidential|attachment|file|receipt|payment|sales|revenue|profit|balance|task|staff|member|dispatch|supplier|serial number|tracking number)s?\b|[<>{}\[\]@_=\\\/\x60]|\p{Cf}|[\p{L}\p{N}]\.[\p{L}]|(?:\d[().+\s-]*){6}|(?:[\da-f]{4,}-){2}|\b[a-z\d]{20,}\b/iu;
const filler=new Set(('a an the this that these those is are was were be for and or in on at to of with from by as can could would should '+
  'does do has have it what how which who where when why please tell me about show find give explain search deepsearch web internet '+
  'look up online google browse sources source information details compare work works').split(' '));

// A dotted initialism followed by a name is part of the subject. Keep the
// URL/privacy checks intact for other dotted text, including pasted domains.
export function normalizeInitials(value){
  return value.replace(/\b(?:[a-z](?:\.\s*| +)){2,4}[a-z]\.?(?= +\p{L}{2,}\b)/giu,
    initials=>initials.replace(/[. ]/g,''));
}

export function deepSearchTerms(prompt){
  const input=prompt.normalize('NFKC').replace(unitPrice,' per watt ').replace(/\s+/gu,' ').trim();
  const text=normalizeInitials(input).replace(/^(who (?:is|was)|tell me about|biography of) (?:dr|prof)\.? (?=\p{L}+ \p{L})/iu,'$1 ');
  if(prompt.length>1200 || conversationalTurn(text) ||
      privateRequest.test(text) || sensitive.test(text) || unsafe.test(text) || untrusted(text))return '';
  // Remove an output instruction only at the edge of a longer question.
  // Preserve subject terms in queries such as "periodic table" or "table tennis".
  const subject=text.replace(/^(?:who['’]s |what['’]s |(?:a )?(?:short )?biography of |define )/iu,'')
    .replace(/[, ]+(?:in short|briefly|in brief)[.?!]*$/iu,'')
    .replace(/\s+(?:as|in|using) (?:a )?(?:detailed |simple )?(?:table|tabular)(?: format| form)?(?: please)?[.?!]*$/iu,'')
    .replace(/^(?:show|give|make|create|provide) (?:me )?(?:a )?(?:detailed )?(?:table|tabular format) (?:of|for|about) /iu,'');
  const tokens=subject.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:\.\d+)?/gu)||[];
  if(/^(?:hi+|he+y+|hello+|hai+)$/.test(tokens[0]))tokens.shift();
  const words=[...new Set(tokens.filter(t=>!filler.has(t)))];
  const selected=words.slice(0,10);
  while(selected.join(' ').length>128)selected.pop();
  return selected.some(word=>/\p{L}/u.test(word)) ? selected.join(' ') : '';
}

// Used for search results and restored links alike. Indexed URLs are for the
// reader only. The server never follows them or resolves their hostnames.
export function publicWebLink(value){
  if(typeof value!=='string'||value.length>2048||!/^(?:https):\/\//i.test(value)||
     /[\s\\<>"\p{C}]/u.test(value))return null;
  let link;
  try{link=new URL(value);}catch{return null;}
  if(link.username||link.password||link.port||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(link.hostname)||
     /\.(?:local|internal|localhost|home|lan|onion|invalid|test)$/i.test(link.hostname))return null;
  return link;
}

export function webIntent(prompt,{requested=false,last,marketplace=false}={}) {
  let query=compact(prompt);
  const {view,kinds}=resultRequest(query,last)||{};
  const repeat=followUp(query,last,view);
  if(view && repeat && last?.reply?.web?.sources?.length){
    const sorted=view==='lowest' || view==='highest';
    const byWatt=sorted && unitPrice.test(query);
    if(sorted && (last.reply.web.mode!=='prices' || (byWatt && kinds && !kinds.includes('panel')) ||
       (byWatt && !last.reply.web.sources.some(row=>row.kind==='panel'))))return null;
    return {kind:'web',query:repeat,view:byWatt?view+'PerWatt':view,...(kinds && {kinds}),...(last.topic.deep && {deep:true})};
  }
  if(view && last?.reply)return null;
  if(repeat)query=repeat;
  if(conversationalTurn(query))return null;
  if(!marketplace && requested)
    return deepSearchTerms(query) ? {kind:'web',query,deep:true} : null;
  if(query.length>600 || privateRequest.test(query) || untrusted(query) ||
      unsafe.test(query) || !solar.test(query))return null;
  if(!requested && /\bsubsid(?:y|ies)\b/i.test(query) &&
      !/\b(?:solar|rooftop|pv|kerala|surya|mnre|kseb|anert)\b/i.test(query))return null;
  // The shopper's existing "search solar panels" command belongs to the catalogue.
  const rates=solarPriceQuery(query) && (!marketplace || unitPrice.test(query) || /\bmarket\b/i.test(query));
  if(marketplace && !rates && !fresh.test(query) && !/\b(?:web|online|internet|google|sources?)\b/iu.test(query))return null;
  if(!requested && !repeat && !explicit.test(query) && !fresh.test(query) && !rates)return null;
  return {kind:'web',query};
}
