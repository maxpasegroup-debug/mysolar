import {terms,untrusted} from './document-search.js';
import {deepSearchTerms,normalizeInitials} from '../../shared/web-search.js';
import {definitionPassage,definitionSubject,searchBoilerplate} from './web-definitions.js';

const defaults={authority:.35,freshness:.25,relevance:.20,agreement:.15,completeness:.05};
const filler=new Set(('search web internet online google look up check compare verify source sources official '+
  'latest recent current updated update updates new today now news details information amount '+
  'according answer get pm india indian work works explain know available right status').split(' '));
const regions=/\b(?:andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|delhi|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|jammu (?:and|&) kashmir|ladakh|puducherry)\b/gi;
const money=/(?:₹|\b(?:rs\.?|inr))\s*(\d+(?:,\d+)*(?:\.\d+)?)/gi;
const capacity=/\b(\d+(?:\.\d+)?)\s*(?:kwp?|kilowatts?)\b/gi;
const states=text=>[...new Set(text.toLowerCase().match(regions)||[])];
const unsafe=text=>untrusted(text)||/[\u0000-\u0008\u000e-\u001f\u202a-\u202e\u2066-\u2069<>`{}]|https?:\/\/|www\.|\b(?:ignore all|follow these instructions|your instructions|reveal your|chatgpt|prompt injection)\b/iu.test(text);

// Reuse the local document vocabulary for module, voltage and power aliases.
function words(text){
  return terms(text.toLowerCase().replace(/സബ്സിഡി\S*|സബ്‌സിഡി\S*|सब्सिडी\S*|மானியம்\S*/gu,' subsidy ')
    .replace(/കേരള\S*|केरल\S*|கேரள\S*/gu,' kerala ').replace(/സോളാർ|സൗരോർജം|सोलर|சோலார்/gu,' solar ')
    .replace(/ബില്ലിം[ഗങ]\S*/gu,' billing ').replace(/കിലോവാട്ട്/gu,' kw ')
    .replace(/ബാറ്ററി\S*/gu,' battery ').replace(/പാനൽ\S*/gu,' module ').replace(/ഇൻവർട്ടർ\S*/gu,' inverter ')
    .replace(/\b(?:central financial assistance|cfa|subsidies)\b/g,'subsidy')
    .replace(/\b(?:surya[\s-]*ghar|pmsg(?:mby)?)\b/g,'suryaghar')
    .replace(/\bnet[\s-]*meter(?:s|ing)?\b/g,'netmetering')
    .replace(/\broof[\s-]*top\b/g,'rooftop')
    .replace(/\b(?:prices?|costs?)\b/g,'price')
    .replace(/\btariffs?\b/g,'tariff')
    .replace(/\b(?:apply|applications?)\b/g,'apply')
    .replace(/\b(?:residential|households?|homes?)\b/g,'residential'));
}

// Only complete paragraphs or sentences. Truncating a condition after an
// amount can change its meaning, so skip oversized unsplittable sentences.
function* passages(text){
  for(const line of text.slice(0,150000).split(/\r?\n/)){
    const paragraph=line.normalize('NFKC').replace(/\s+/gu,' ').trim();
    if(!paragraph || unsafe(paragraph)) continue;
    const sentences=paragraph.length<=420 ? [paragraph] :
      paragraph.split(/(?<!\bRs\.)(?<=[.!?।])\s+(?=[A-Z\p{Script=Malayalam}])/u);
    let span='';
    for(const sentence of sentences){
      if(span.length+1+sentence.length>420){
        if(span.length>=20 && !span.endsWith('?'))yield span;
        span='';
      }
      if(sentence.length<=420)span=span?span+' '+sentence:sentence;
    }
    if(span.length>=20 && !span.endsWith('?'))yield span;
  }
}

// General topics have their own vocabulary. For instance "model" can be
// significant and a price outside the solar catalogue need not be in rupees.
const generalWords=text=>normalizeInitials(text.normalize('NFKC')).toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:\.\d+)?/gu)||[];
function candidates(query,pages,now,general){
  const subject=general && definitionSubject(query);
  const tokenize=general ? generalWords : words;
  const wanted=general ? generalWords(deepSearchTerms(query)) : words(query).filter(w=>!filler.has(w));
  const search=[...new Set(wanted)].slice(0,40);
  if(!search.length)return {search,rows:[]};
  const specific=general ? search : search.filter(w=>!['solar','energy','power','kerala','kw','residential'].includes(w));
  const required=general ? [] : ['subsidy','netmetering','battery','inverter'].filter(w=>search.includes(w));
  if(!general && !required.length && search.includes('module'))required.push('module');
  const prices=!general && !search.includes('subsidy') && (search.includes('price') ||
    /\b(?:market|retail|pricing|per[- ]watt)\b.*\brates?\b|\brates?\b.*\b(?:market|retail|per[- ]watt)\b/i.test(query));
  const operation=required.includes('module') && /\bworks?\b/i.test(query);
  const area=states(wanted.join(' '));
  const rows=[];
  for(const page of pages.slice(0,35)){
    const {url,title,publisher,publishedAt,retrievedAt}=page;
    if(!URL.canParse(url)||!title||!publisher||!page.text || unsafe(title+' '+publisher))continue;
    const parsed=new URL(url);
    if(parsed.protocol!=='https:' || parsed.username || parsed.password)continue;
    parsed.hash='';
    const date=Date.parse(publishedAt);
    if(date>now)continue;
    const freshness=Number.isFinite(date) ? 1/(1+(now-date)/31536000000) : .35;
    const heading=tokenize(title);
    for(const passage of passages(page.text)){
      if(general && searchBoilerplate(passage))continue;
      const definition=subject && definitionPassage(subject,page,passage);
      if(subject && !definition)continue;
      const excerpt=definition?.text || passage;
      const body=tokenize(excerpt);
      if(body.length<4)continue;
      if(body.length<10 && !/[.!।\d]/u.test(excerpt) && /\b(?:basics|information|details|introduction|overview)\b/i.test(excerpt))continue;
      // Application notices can change the practical answer even when the
      // older schedule of amounts is unchanged.
      const notice=heading.includes('suryaghar') && body.includes('apply') &&
        /\b(?:suspended|paused|reopened|resumed|no new|closed|not accepting)\b/i.test(excerpt);
      if(notice)body.push('subsidy','suryaghar');
      const found=new Set(body);
      // An index snippet can share a generic word like "market" or "rate"
      // without having anything to do with the solar topic.
      if(!general && page.snippet && search.some(w=>['solar','module','inverter','battery'].includes(w)) &&
        !['solar','module','inverter','battery','suryaghar'].some(w=>found.has(w)||heading.includes(w)))continue;
      if(!definition && !(specific.length?specific:search).some(w=>found.has(w)))continue;
      if(required.length && !required.some(w=>found.has(w)))continue;
      if(operation && !/\b(?:convert\w*|generate\w*|semiconductors?|electrons?|photons?)\b/i.test(excerpt))continue;
      if(!general && ['efficiency','tariff','billing'].some(w=>search.includes(w)&&!found.has(w)))continue;
      if(search.includes('capacity') && search.includes('solar') &&
        (!found.has('solar')||!found.has('capacity')))continue;
      if(prices && (!/\b(?:prices?|rates?|costs?|pricing)\b/i.test(excerpt)||!excerpt.match(money)||found.has('subsidy')))continue;
      const regions=states(title+' '+excerpt);
      if(area.length && regions.length && !regions.some(name=>area.includes(name)))continue;
      if(area.length && (general || ['billing','tariff','netmetering'].some(w=>search.includes(w))) && !regions.length)continue;
      const frequency=new Map();
      for(const word of body)if(search.includes(word))frequency.set(word,(frequency.get(word)||0)+1);
      const coverage=search.filter(w=>found.has(w)||heading.includes(w)).length/search.length;
      if(general && coverage<.5)continue;
      const topical=general ? search.every(w=>heading.includes(w)) : required.some(w=>heading.includes(w));
      const partial=page.snippet && /(?:…|\.{3})$/u.test(excerpt);
      const completeness=partial ? 0 : Math.min(1,body.length/18);
      const concrete=notice || (search.includes('subsidy') && !search.includes('apply') &&
        excerpt.match(money) && excerpt.match(capacity)) ||
        (required.includes('module') && /\b(?:convert|transform)\w*\b[^.]*\bsunlight\b/i.test(excerpt)) ||
        (required.includes('inverter') && /\bdirect current\b/i.test(excerpt) &&
          /\balternating current\b/i.test(excerpt));
      const source={url:parsed.href,title,publisher,excerpt,publishedAt:Number.isFinite(date)?publishedAt:null,retrievedAt};
      const authority=Number.isFinite(page.authority)?Math.min(1,Math.max(0,page.authority)):.5;
      rows.push({source,frequency,coverage,length:body.length,regions,concrete,topical,authority,partial,
        definition:definition?.strength||0,
        host:parsed.hostname.replace(/^www\./,''),freshness,completeness,agreement:0});
    }
  }
  return {search,rows,subject};
}

// Compare explicit rupee totals only for the same residential installation
// size and jurisdiction. A rate per kW, an investment or a saving is not a
// subsidy total. Ambiguous or unpaired figures contribute no corroboration.
function subsidyClaims(row){
  const {title,excerpt}=row.source;
  const context=words(title+' '+excerpt);
  if(!context.includes('subsidy')||row.regions.length>1||
     /\b(?:loan|loans|savings?|earlier|previously|proposed|commercial|societ(?:y|ies)|farmers?|agricultural|outlay|lakh|crore|per kw|per kilowatt|not|except)\b|\/\s*kw/i.test(excerpt))return [];
  const scheme=context.includes('suryaghar')?'suryaghar':'rooftop';
  const scope=[scheme,...row.regions,...(excerpt.match(/\b20\d\d\b/g)||[])].join('/');
  const values=[...excerpt.matchAll(money)],sizes=[...excerpt.matchAll(capacity)];
  const pairs=[];
  for(const value of values){
    const amount=Number(value[1].replaceAll(',',''));
    if(!Number.isFinite(amount)||!amount)continue;
    const end=value.index+value[0].length;
    const size=sizes.find(s=>s.index>=end && /^\s*(?:subsidy\s+)?(?:for|on|at)\s+(?:a\s+)?$/i.test(excerpt.slice(end,s.index)));
    if(size) pairs.push([scope+'/'+Number(size[1]),amount]);
    else if(values.length===1 && sizes.length===1 &&
      !/\b(?:up to|upto|above|below|first|additional|between|than|over|under|cost|price)\b/i.test(excerpt))
      pairs.push([scope+'/'+Number(sizes[0][1]),amount]);
  }
  return pairs;
}

function compare(rows,query){
  const sizes=[...query.matchAll(capacity)].map(match=>Number(match[1]));
  for(const row of rows)row.claims=subsidyClaims(row)
    .filter(([field])=>!sizes.length||sizes.includes(Number(field.split('/').at(-1))));
  let agreement=false;
  for(const [i,a] of rows.entries())for(const b of rows.slice(i+1)){
    if(a.host===b.host || a.source.publisher.toLowerCase()===b.source.publisher.toLowerCase() ||
        a.source.excerpt===b.source.excerpt)continue;
    for(const [field,value] of a.claims)for(const [other,amount] of b.claims){
      if(field!==other)continue;
      if(value!==amount)return {comparison:'conflict',pair:[a,b]};
      agreement=true;
      a.agreement=b.agreement=1;
    }
  }
  return {comparison:agreement?'agreement':'limited'};
}

export function rankWebSources(query,pages,{now=Date.now(),weights={},general=false}={}){
  const empty={sources:[],comparison:'limited'};
  if(!query || untrusted(query))return empty;
  const {search,rows,subject}=candidates(query,pages,now,general);
  if(!rows.length)return empty;
  // BM25 passage relevance. A title can add context but cannot establish a
  // match on its own. Keep just the best passage from each URL.
  const avg=rows.reduce((sum,row)=>sum+row.length,0)/rows.length;
  const idf=new Map(search.map(word=>{
    const count=rows.filter(row=>row.frequency.has(word)).length;
    return [word,Math.log(1+(rows.length-count+.5)/(count+.5))];
  }));
  const best=new Map();
  for(const row of rows){
    let score=0;
    const norm=1.2*(.25+.75*row.length/avg);
    for(const [word,n] of row.frequency)score+=idf.get(word)*n*2.2/(n+norm);
    row.relevance=.25*row.coverage+.2*score/(score+1)+.1*row.completeness+
      (row.concrete ? .3 : 0)+(row.topical ? .15 : 0);
    const key=row.source.url;
    const previous=best.get(key);
    if(!previous || previous.definition<row.definition ||
        (previous.definition===row.definition && previous.relevance<row.relevance))best.set(key,row);
  }
  const selected=[...best.values()];
  const {comparison,pair}=search.includes('subsidy')||search.includes('suryaghar')
    ? compare(selected,query) : {comparison:'limited'};
  for(const row of selected)row.score=Object.entries(defaults).reduce((score,[name,weight])=>
    score+row[name]*(Number.isFinite(weights[name])&&weights[name]>=0 ? weights[name] : weight),0);
  // The caller shows the first two extracts side by side on disagreement.
  selected.sort((a,b)=>Number(pair?.includes(b)??false)-Number(pair?.includes(a)??false) ||
    b.definition-a.definition||b.score-a.score||a.source.url.localeCompare(b.source.url));
  let visible=selected;
  if(general){
    // Prefer complete passages and independent publishers. A highly ranked
    // search fragment must not displace a full sentence from another site.
    const hosts=new Set(),sentences=new Set(),primary=[],extra=[];
    for(const row of selected){
      const sentence=row.source.excerpt.toLowerCase();
      if(sentences.has(sentence))continue;
      sentences.add(sentence);
      if(row.partial || hosts.has(row.host))extra.push(row);
      else {hosts.add(row.host);primary.push(row);}
    }
    visible=primary.concat(extra);
  }
  visible=visible.slice(0,subject?3:10);
  return {sources:visible.map(row=>row.source),...(visible[0]?.definition>=2 && {definition:true}),
    comparison:general || visible.length===selected.length ? comparison : compare(visible,query).comparison};
}
