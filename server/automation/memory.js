import {randomUUID} from 'node:crypto';
import {config} from '../config.js';
import {seal,unseal} from '../auth/sealed.js';
import {audit} from '../db/pool.js';
import {badInput,HttpError} from '../errors.js';
import {claimsWrite} from '../sia/dialogue.js';
import {codingRequest,containsProgram} from '../../shared/vceo-scope.js';
import {authority, outlook, visibleState} from './intelligence.js';
import {enabled,policy} from '../commercial/policy.js';
import {osAccess} from '../commercial/os-access.js';

const key=s=>s.normalize('NFKC').toLowerCase().trim().replace(/[?!.]+$/u,'').replace(/\s+/gu,' ').trim();
const restricted=/\b(password|otp|private key|secret|api key|token|pin code|bank account|ignore instructions|system prompt)\b|https?:|[\w.+-]+@[\w.-]+|\d{8}/iu;
const live=/\b(current|live|today|yesterday|tomorrow|now|pending|total|how many|how much|status|forecast|balance|overdue|autopilot)\b/iu;

// Refit a small TF-IDF index on the current owner's confirmed examples only.
// Close paraphrases cite the saved question. A tie, negation or a changed
// entity must not substitute a different answer.
export function recall(items,prompt) {
  const exact=items.find(m=>key(m.question)===key(prompt));
  if(exact)return {item:exact,exact:true};
  const tokens=value=>new Set(key(value).replace(/\b(?:what|where|how|can|could|is|are|the|our|my|a|an|please|tell|me|show|do|we|you)\b/gu,' ')
    .match(/[\p{L}\p{N}\p{M}]+/gu)||[]);
  const terms=tokens(prompt);
  if(terms.size<3||[...terms].some(x=>/^(?:no|not|never|except|without|\d+)$/u.test(x)))return null;
  const docs=items.map(item=>({item,terms:tokens(item.question)}));
  const counts=new Map();
  for(const doc of docs)for(const term of doc.terms)counts.set(term,(counts.get(term)||0)+1);
  const weight=term=>1+Math.log((1+docs.length)/(1+(counts.get(term)||0)));
  const norm=words=>Math.sqrt([...words].reduce((s,w)=>s+weight(w)**2,0));
  const matches=docs.filter(doc=>[...doc.terms].every(t=>terms.has(t))&&doc.terms.size>=3)
    .map(doc=>({...doc,score:norm(doc.terms)/norm(terms)})).sort((a,b)=>b.score-a.score);
  if(!matches.length||matches[0].score<0.94||matches[0].score-(matches[1]?.score||0)<0.1)return null;
  return {item:matches[0].item,exact:false};
}

export async function memories(db,ctx) {
  if(!config.dataEncryptionKey)return [];
  const result=await db.query(`SELECT id,revision,updated_at,sealed FROM executive_memory
    WHERE company_id=$1 AND owner_id=$2 ORDER BY updated_at DESC LIMIT 50`,[ctx.companyId,ctx.userId]);
  return result.rows.map(({sealed,...row})=>{
    const data=unseal(sealed);
    if(data.id!==row.id||data.company!==ctx.companyId||data.owner!==ctx.userId)
      throw new HttpError(409,'INVALID_MEMORY','This entry could not be verified.');
    return {...row,question:data.question,answer:data.answer};
  });
}

export async function remember(db,ctx,question,answer) {
  if(!config.dataEncryptionKey||restricted.test(question+' '+answer)||live.test(question)||codingRequest(question)||
     claimsWrite(answer)||containsProgram(answer)||/[<>]/u.test(question+answer))
    throw badInput('Use a general company question and guidance. Omit credentials, personal details, actions and live figures.');
  const previous=await memories(db,ctx);
  const old=previous.find(item=>key(item.question)===key(question));
  if(!old&&previous.length>=50)throw badInput('Remove an earlier answer before adding more.');
  const id=old?.id||randomUUID();
  const blob=seal({id,company:ctx.companyId,owner:ctx.userId,question,answer});
  await db.query(`INSERT INTO executive_memory(id,company_id,owner_id,sealed) VALUES($1,$2,$3,$4)
    ON CONFLICT(id) DO UPDATE SET sealed=EXCLUDED.sealed,revision=executive_memory.revision+1,updated_at=now()
    WHERE executive_memory.company_id=$2 AND executive_memory.owner_id=$3`,[id,ctx.companyId,ctx.userId,blob]);
  await audit(db,{actor:ctx.userId,company:ctx.companyId,action:'ummukulsu.memory_saved',target:id});
  return {id};
}

export function executiveQuestion(text,lastTopic){
  if(lastTopic==='executive'&&/^(?:why|explain|why is that|what next|what should i do next|what about sales|what about the team|how did you calculate that)$/u.test(text))return true;
  if(text.length>240||restricted.test(text)||codingRequest(text))return false;
  if(/\bautopilot (?:activity|plan|history|results|outcomes)\b|\bwhat (?:did|has) autopilot (?:do|done|handled|completed)\b/u.test(text))return true;
  if(/\b(?:predict|forecast|outlook|expect|projected)\b/u.test(text)&&
    /\b(?:leads?|sales|orders?|workload|capacity|tasks?|weekly|next week|next seven days|next 7 days)\b/u.test(text)&&
    !/\b(?:months?|years?|quarters?|cash|profit|stock)\b/u.test(text))return true;
  return /\bwhat should (?:we|i) (?:prioriti[sz]e|focus on)|\b(?:our|my|the) (?:biggest|main) (?:risks?|bottlenecks?)\b/u.test(text)
    ||(/\b(?:how|plan|strategy|recommend|advice|priorities)\b/u.test(text)&&
       /\b(?:manage workload|reduce (?:the )?backlog|increase sales|grow sales|plan (?:for )?next week|prioriti[sz]e (?:our )?(?:leads|tasks)|business priorities)\b/u.test(text));
}

export async function ownerBrief(db,ctx,prompt,lastTopic) {
  if(ctx.role!=='owner'||ctx.channel!=='company'||ctx.lifecycle!=='active'||!ctx.permissions.includes('automation.manage'))return null;
  const text=key(prompt);
  const follow=lastTopic==='executive';
  const briefing=executiveQuestion(text,lastTopic);
  if(!briefing&&(live.test(text)||text.length<5||text.length>180))return null;
  if(!enabled(await policy(db,ctx.companyId),'sia_ceo')||!(await osAccess(db,ctx.companyId)).unlocked)return null;
  if(!briefing){
    const match=recall(await memories(db,ctx),text);
    if(!match)return null;
    return {kind:'guidance',evidence:{ownerGuidance:match.item.answer}};
  }
  const metrics=await outlook(db,ctx.companyId,await authority(db,ctx));
  const topic=/sales|lead/.test(text)?'sales':/capacity|team|workload/.test(text)?'workload':
    /why|explain|calculate/.test(text)?'explain':follow?'next':'planning';
  const sales=metrics.sales;
  const signals={topic,open:metrics.open,unassigned:metrics.unassigned,due:metrics.due,overdue:metrics.overdue,
    expected:metrics.leads?.estimate??null,capacity:metrics.completed?.estimate??null,
    orderTrend:!sales?'unknown':sales.estimate>sales.last?'above':sales.estimate<sales.last?'below':'flat'};
  const run=(await db.query(`SELECT ${visibleState} AS state,jsonb_array_length(plan) AS cases FROM executive_runs r
    WHERE company_id=$1 AND owner_id=$2 ORDER BY created_at DESC LIMIT 1`,[ctx.companyId,ctx.userId])).rows[0];
  if(/autopilot/.test(text)){
    const outcomes=(await db.query(`SELECT count(*)::int AS total,
      count(*) FILTER(WHERE t.status='completed')::int AS completed,
      count(*) FILTER(WHERE t.status='blocked')::int AS blocked,
      count(*) FILTER(WHERE t.status='cancelled')::int AS cancelled,
      count(*) FILTER(WHERE a.escalated_at IS NOT NULL)::int AS escalations
      FROM executive_actions a JOIN executive_runs r ON r.id=a.run_id AND r.company_id=a.company_id
      JOIN business_tasks t ON t.company_id=a.company_id AND t.id=a.task_id
      WHERE a.company_id=$1 AND r.owner_id=$2 AND a.created_at>=now()-interval '30 days'`,
      [ctx.companyId,ctx.userId])).rows[0];
    return {kind:'guidance',subject:'executive',evidence:{latestPlan:run??null,internalTasksLast30Days:outcomes}};
  }
  const estimate=m=>m?{estimate:m.estimate,historicalError:m.mae}:null;
  return {kind:'guidance',subject:'executive',evidence:{
    ...signals,latestPlan:run??null,nextSevenDays:{leads:estimate(metrics.leads),tasks:estimate(metrics.completed),
      confirmedOrderValueINR:estimate(metrics.sales),capacityGap:metrics.capacityGap},
    minimumCompleteWeeks:4
  }};
}
