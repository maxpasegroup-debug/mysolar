import {panelSummary} from '../../shared/web-presentation.js';
import {publicWebLink,solarPriceQuery,untrusted} from '../../shared/web-search.js';
import {HttpError} from '../errors.js';
import {claimsWrite} from './dialogue.js';
import {createSourceSearch,readPublicHtml} from './web-sources.js';

// These are public collection pages. Product links below are only citations.
// Never use a destination, product or price supplied by the language model.
const stores=[
  {kind:'panel',publisher:'Waaree',url:'https://shop.waaree.com/solar-module/'},
  {kind:'inverter',publisher:'UTL',url:'https://www.upsinverter.com/utl/product-category/solar-pcu/on-grid-pcu/'},
  {kind:'battery',publisher:'UTL',url:'https://www.upsinverter.com/utl/product-category/batteries/solar-battery/'},
  {kind:'panel',publisher:'Loom Solar',url:'https://shop.loomsolar.com/collections/solar-panels'},
  {kind:'inverter',publisher:'Loom Solar',url:'https://shop.loomsolar.com/collections/solar-inverters'},
  {kind:'battery',publisher:'Loom Solar',url:'https://shop.loomsolar.com/collections/lithium-battery'}
];
const amount=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0});
const money=/^(?:₹|Rs\.?)\s*((?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?)$/iu;
const bundle=/\b(?:kits?|packs?|pallets?|packages?|sets?|pairs?|combos?|bundle|mounting|cables?)\b|\b\d+\s*(?:pcs|pieces|nos)\b/i;
const portable=/\b(?:foldable|flexible|portable|mobile charging)\b/i;

// Normalize like-for-like ratings only. An inverter's 5 kW rating is not
// evidence for a 5 kWh battery, and 100 Ah at 12 V differs from 100 Ah at 48 V.
function ratings(text){
  const found=new Map();
  for(const [,value,raw] of text.toLowerCase().matchAll(/\b(\d+(?:\.\d+)?)\s*[-‑]?\s*(kwp?|kwh|kilowatts?|wp?|watts?|wh|v|volts?|ah)\b/g)){
    const base=raw.replace('kilo','k').replace(/watts?|wp/,'w').replace(/volts?/,'v');
    const unit=base.replace(/^k/,'');
    if(!found.has(unit))found.set(unit,new Set());
    found.get(unit).add(Number(value)*(base.startsWith('k')?1000:1));
  }
  return found;
}

function matchesProduct(item,required,technology){
  if(required.size){
    const specs=ratings(item.title);
    for(const [unit,targets] of required){
      const actual=specs.get(unit);
      if(!actual || ![...targets].some(n=>actual.has(n)))return false;
    }
  }
  if(!technology)return true;
  if(technology.startsWith('mono'))return /\bmono(?:crystalline)?\b/i.test(item.title);
  if(technology.startsWith('poly'))return /\bpoly(?:crystalline)?\b/i.test(item.title);
  return item.title.toLowerCase().includes(technology);
}

function listing(store,name,href,value,retrievedAt){
  const title=name?.normalize('NFKC').replace(/&amp;/gi,'&').replace(/\s+/gu,' ').trim();
  const raw=value?.trim().match(money)?.[1];
  if(!title||title.length>220||!href||!raw||untrusted(title)||claimsWrite(title)||/^[=+-]/.test(title)||
     /[<>{}@\\\p{Cc}\p{Cf}]|https?:|www\.|javascript:|click here/iu.test(title))return;
  const pricePaise=Math.round(Number(raw.replaceAll(',',''))*100);
  if(!Number.isSafeInteger(pricePaise)||pricePaise<=0)return;
  const origin=new URL(store.url).origin;
  const link=publicWebLink(href.startsWith('/')?origin+href:href);
  if(!link||link.origin!==origin||link.search||link.hash||!/^\/[a-z0-9/-]+$/i.test(link.pathname)||
    bundle.test(title+' '+link.pathname))return;
  const {kind,publisher}=store;
  const product={title,url:link.href,publisher,kind,pricePaise,retrievedAt,publishedAt:null,
    excerpt:title+' · '+amount.format(pricePaise/100)};
  if(kind==='panel'){
    const watts=[...title.matchAll(/(?<![\d.])\b(\d{1,4})\s*(?:wp?|watts?)\b/gi)];
    if(watts.length!==1||!Number(watts[0][1])||!/\b(?:panels?|modules?)\b/i.test(title)||
      /\d\s*[-~–/×x]\s*\d+\s*w|\d\s*kw|\b(?:inverters?|batter(?:y|ies))\b/i.test(title))return;
    product.watts=Number(watts[0][1]);
    product.perWattPaise=Math.round(pricePaise/product.watts);
  }else if(kind==='inverter'?!/\binverters?\b/i.test(title):!/\bbatter(?:y|ies)\b/i.test(title))return;
  return product;
}

// Parse one card at a time. Never pair a price with a neighbouring product,
// a crossed-out comparison price, a range, or a sold-out variant.
function waaree(card){
  if(!/>\s*Add to Cart\s*</i.test(card))return;
  const name=card.match(/class="card-title">\s*<a href="([^"]+)"[^>]*>([^<]+)<\/a>/i);
  const prices=[...card.matchAll(/data-product-price-with-tax\b[^>]*>([^<]+)<\/span>/gi)];
  if(name&&prices.length===1)return [name[2],name[1],prices[0][1]];
}
function loom(card){
  if(!/data-action="add-to-cart"/i.test(card)||/>\s*Sold out\s*</i.test(card))return;
  const name=card.match(/<a href="(\/collections\/[a-z0-9-]+\/products\/[a-z0-9-]+)" class="product-item__title[^"]*">([^<]+)<\/a>/i);
  const prices=[...card.matchAll(/class="price price--highlight">\s*<span[^>]*>Sale price<\/span>\s*([^<]+)<\/span>/gi)];
  if(name&&prices.length===1)return [name[2],name[1],prices[0][1]];
}
function utl(card){
  if(!/^[^>]*\binstock\b/i.test(card))return;
  const name=card.match(/<a href="(https:\/\/www\.upsinverter\.com\/utl\/product\/[a-z0-9-]+\/)" class="ast-loop-product__link">\s*<h2 class="woocommerce-loop-product__title">([^<]+)<\/h2>/i);
  const prices=[...card.matchAll(/Current price is:\s*(?:&#8377;|₹)([\d,]+(?:\.\d{2})?)\.?<\/span>/gi)];
  if(name&&prices.length===1)return [name[2],name[1],'₹'+prices[0][1]];
}
async function readStore(store,fetchPage,signal){
  const html=await readPublicHtml(store,fetchPage,signal,768*1024);
  if(!html)return null;
  const retrievedAt=new Date().toISOString();
  const isLoom=store.publisher==='Loom Solar';
  if(isLoom&&!/Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"INR"/.test(html))return null;
  const isUtl=store.publisher==='UTL';
  const delimiter=isUtl?/<li class="(?=[^"]*\bproduct type-product\b)/i:
    isLoom?/product-item--vertical\b/:/<article\s+class="card\s*"\s*>/i;
  const cards=html.split(delimiter,61).slice(1);
  const listings=[];
  for(const raw of cards){
    const parts=isUtl?utl(raw.split('</li>')[0]):isLoom?loom(raw):waaree(raw.split('</article>')[0]);
    if(!parts)continue;
    const product=listing(store,...parts,retrievedAt);
    if(product)listings.push(product);
  }
  return {url:store.url,listings};
}

export function createPriceSearch(fetchPage){
  return createSourceSearch(fetchPage,{read:readStore,byHost:true,timeoutMs:10500,cacheMs:120000,failureCacheMs:60000,choose:query=>{
    const request=solarPriceQuery(query);
    return stores.filter(s=>request?.kinds.includes(s.kind) &&
      (!request.brand||s.publisher.toLowerCase().startsWith(request.brand)))
      .sort((a,b)=>Number(a.kind==='panel')-Number(b.kind==='panel'));
  }});
}
const readPrices=createPriceSearch();

function panelSample(group,limit){
  // Don't mix portable or flexible modules and fixed panels into one range.
  // Use larger modules first, followed by smaller modules if there is room.
  const fixed=group.filter(p=>!portable.test(p.title));
  const sorted=(fixed.length?fixed:group).sort((a,b)=>a.watts-b.watts||a.pricePaise-b.pricePaise);
  const large=sorted.filter(p=>p.watts>=400);
  if(large.length<=limit)return [...large,...sorted.filter(p=>p.watts<400).slice(0,limit-large.length)];
  return Array.from({length:limit},(_,i)=>large[Math.round(i*(large.length-1)/(limit-1))]);
}

export async function priceAnswer(query,request,{signal,progress},{deep,retail=readPrices}){
  if(request.otherMarket)throw new HttpError(422,'WEB_NO_MATCH','Current retail rates are available for India in INR. No matching prices were verified for that market.');
  let count=0;
  const pages=await retail(query,{signal,onSource:page=>{
    if(page.listings.length)progress('searching',++count);
  }});
  signal.throwIfAborted();
  if(!pages.length&&!request.brand)throw new HttpError(503,'WEB_UNAVAILABLE','Retail price lists are unavailable right now. Please try again.');
  const unique=new Map(),required=ratings(query);
  for(const item of pages.flatMap(page=>page.listings)){
    if(!matchesProduct(item,required,request.technology))continue;
    unique.set(item.url,item);
  }
  const items=[...unique.values()];
  if(!items.length)throw new HttpError(422,'WEB_NO_MATCH','No matching single-item prices were verified. Try another wattage, brand or product type.');
  progress('comparing',items.length);
  const panelsOnly=request.kinds.length===1 && request.kinds[0]==='panel';
  const sources=request.kinds.flatMap(kind=>{
    const group=items.filter(item=>item.kind===kind);
    const limit=request.kinds.length===1?10:3;
    if(kind!=='panel')return group.sort((a,b)=>a.pricePaise-b.pricePaise).slice(0,limit);
    return panelSample(group,limit);
  });
  progress('checking',sources.length);
  const answer=panelsOnly
    ? 'Individual solar panel prices in India\n'+panelSummary(sources)
    : 'Solar '+(request.kinds.length>1?'product':request.kinds[0])+' prices in India\n'+
      sources.length+' retail '+(sources.length===1?'listing':'listings')+' in INR.';
  return {mode:'ai_selection',answer,factIds:[],questionIds:[],usage:null,event:'web_sources_returned',
    web:{mode:'prices',deep,panelsOnly,comparison:'limited',checkedAt:new Date().toISOString(),sources,
      missingKinds:request.kinds.filter(kind=>!sources.some(row=>row.kind===kind))}};
}
