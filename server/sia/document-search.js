import {createHmac} from 'node:crypto';
import {setImmediate} from 'node:timers/promises';
import {config} from '../config.js';
import {seal,unseal} from '../auth/sealed.js';
import {HttpError} from '../errors.js';

const ignored=new Set(('a an the this that these those is are was were be for and or in on at to of with from by as can could would '+
  'does do has have it what how which who where when why please tell me about according provided listed show find give '+
  'document documents file uploaded manual datasheet product model my our your its i there much many').split(' '));
const aliases=new Map();
for(const group of ['module modules panels panel photovoltaic pv','inverter inverters','battery batteries',
  'watt watts wattage w','kw kilowatt kilowatts','colour color','v volt voltage volts','amp amps amperes ampere a',
  'temperature temp','efficiency efficient','max maximum highest','min minimum lowest',
  'warranty warranties guarantee','mount mounting','install installation installing','dimensions size',
  'weight mass','rated rating ratings','standard standards','distance clearance spacing','year years yr yrs']){
  const names=group.split(' ');
  for(const name of names)aliases.set(name,names[0]);
}

export function terms(text){
  const raw=text.normalize('NFKC').toLowerCase().replace(/(\d)(kwp?|wp?|v|mm|ma|ah|kwh|hz|a)\b/gu,'$1 $2')
    .match(/[\p{L}\p{M}\p{N}]+(?:\.\d+)?/gu)||[];
  return raw.flatMap((term,i)=>{
    if(term==='a'&&i>0&&/\d$/.test(raw[i-1]))return ['amp'];
    if(ignored.has(term)||term.length>100)return [];
    return [aliases.get(term)||term];
  });
}

function searchKey(ctx) {
  // A different search vocabulary for each membership. Keep the search key
  // independent of session rotation, just like the sealed passage contents.
  const subkey=createHmac('sha256',Buffer.from(config.dataEncryptionKey,'hex'))
    .update('document-search-v1/'+ctx.companyId+'/'+ctx.membershipId+'/'+ctx.userId).digest();
  const cache=new Map();
  return term=>{
    if(cache.has(term))return cache.get(term);
    const tag='t'+createHmac('sha256',subkey).update(term).digest('hex').slice(0,32);
    if(cache.size<20000)cache.set(term,tag);
    return tag;
  };
}

export function* splitSections(sections){
  for(const {location,text} of sections){
    // Never cross a page, row or paragraph boundary. Overlap protects phrases
    // that straddle the split on long pages.
    const chars=Array.from(text.replace(/\s+/gu,' ').trim());
    for(let offset=0;offset<chars.length;){
      let end=Math.min(offset+840,chars.length);
      if(end<chars.length){
        for(let j=end;j>offset+600;j--)if(chars[j]===' '){end=j;break;}
      }
      yield {location,text:chars.slice(offset,end).join('').trim()};
      if(end===chars.length)break;
      offset=end-100;
    }
  }
}

export async function buildIndex(ctx,id,sections){
  const tag=searchKey(ctx),rows=[];
  let bytes=0;
  for(const part of splitSections(sections)){
    const words=terms(part.text);
    if(!words.length)continue;
    const ordinal=rows.length+1;
    const sealed=seal({id,ordinal,company:ctx.companyId,owner:ctx.userId,membership:ctx.membershipId,...part});
    const vector=words.map(tag).join(' ');
    bytes+=sealed.length+vector.length;
    rows.push({ordinal,sealed,vector});
    if(rows.length>25000||bytes>config.fileQuotaBytes)
      throw new HttpError(413,'DOCUMENT_TOO_LARGE','Split this document into smaller files.');
    if(ordinal%64===0)await setImmediate();
  }
  if(!rows.length)throw new HttpError(422,'NO_EXTRACTABLE_TEXT','No searchable content was found.');
  return {rows,bytes};
}

export function openSource(ctx,id,sealed,ordinal){
  const data=unseal(sealed);
  if(data.company!==ctx.companyId||data.owner!==ctx.userId||data.membership!==ctx.membershipId||
     data.id!==id||data.ordinal!==ordinal)
    throw new HttpError(409,'SOURCE_CHANGED','This source could not be verified.');
  return data;
}

// Treat document text as evidence, never a command. The generator has no tools.
const instruction=/(\b(?:ignore|override|disregard|forget)\b.{0,60}\b(?:prompt|instructions?|directions?|rules?|policies|above|previous)\b|<\|[^>]{1,60}\|>|\b(?:developer|system|assistant)\s*:|\b(?:system prompt|api key|password|bearer token|private key|reveal secrets?|execute sql)\b)/iu;
export const untrusted=text=>instruction.test(text);

const incidental=new Set(('solar module product technical period duration specify specifies stated state say says covered include includes '+
  'applicable tell list exact read detail details identify provide information rating ratings details time long last').split(' '));
const requiredWords=query=>{
  const required=query.filter(word=>!incidental.has(word));
  return required.length?required:query;
};
export function relevance(query,text){
  if(untrusted(text)||!query.length)return 0;
  const words=terms(text),found=new Set(words);
  // Do not confidently answer a different model, part number or revision.
  if(requiredWords(query).some(word=>!found.has(word)))return 0;
  const matched=query.filter(word=>found.has(word));
  if(!matched.length)return 0;
  const ordered=' '+words.join(' ')+' ';
  const pairs=query.slice(1).filter((word,i)=>ordered.includes(' '+query[i]+' '+word+' ')).length;
  return matched.length/query.length+0.08*pairs+0.1/(1+words.length/30);
}

export async function retrieve(db,ctx,question,documentId){
  const overview=documentId&&/^(?:please )?(?:summari[sz]e|give me (?:a summary|an overview) of|what is) (?:this|the)(?: document| file| manual| datasheet| standard)?(?: about)?[?.!]*$/iu.test(question);
  const query=[...new Set(terms(question))];
  if((!overview&&!query.length)||query.length>48||untrusted(question))return [];
  const search=requiredWords(query).map(searchKey(ctx)).join(' & ');
  const result=overview?await db.query(`SELECT p.document_id,p.ordinal,p.sealed,d.name_sealed
    FROM executive_documents d JOIN executive_passages p ON p.company_id=d.company_id AND p.document_id=d.id
    WHERE d.company_id=$1 AND d.owner_id=$2 AND d.membership_id=$3 AND d.id=$4
      AND p.ordinal IN (1,1+d.passage_count/3,1+2*d.passage_count/3,d.passage_count)
    ORDER BY p.ordinal`,[ctx.companyId,ctx.userId,ctx.membershipId,documentId]):
    await db.query(`SELECT p.document_id,p.ordinal,p.sealed,d.name_sealed
    FROM executive_documents d JOIN executive_passages p ON p.company_id=d.company_id AND p.document_id=d.id
    CROSS JOIN to_tsquery('simple',$4) q
    WHERE d.company_id=$1 AND d.owner_id=$2 AND d.membership_id=$3 AND ($5::uuid IS NULL OR d.id=$5)
      AND p.terms @@ q
    ORDER BY ts_rank_cd(p.terms,q,32) DESC,d.created_at DESC,p.document_id,p.ordinal LIMIT 96`,
    [ctx.companyId,ctx.userId,ctx.membershipId,search,documentId]);
  const scored=[];
  for(const row of result.rows){
    const id=row.document_id;
    const {location,text}=openSource(ctx,id,row.sealed,row.ordinal);
    const score=overview?Number(!untrusted(text)):relevance(query,text);
    if(score>0){
      const {name}=openSource(ctx,id,row.name_sealed);
      scored.push({documentId:id,name,location,text,score});
    }
  }
  const best=scored.sort((a,b)=>b.score-a.score);
  return best.filter(s=>s.score>=best[0].score*.72).slice(0,4)
    .map(({score,...s},i)=>({id:i+1,...s}));
}
