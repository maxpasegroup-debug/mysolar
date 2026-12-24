import {settings, providerAvailable} from './config.js';
import {findChatLanguage} from '../../shared/chat-languages.js';
import {containsProgram} from '../../shared/vceo-scope.js';
import {brainRequest,brainModel} from './ummukulsu.js';
import {sharedBrain} from './brain.js';
import {resumeCalculation,solarProblem,verifiedAnswer} from './solar-math.js';
import {claimsWrite} from './dialogue.js';

const validText=(text,max)=>typeof text==='string' && text.length<=max &&
  !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|https?:\/\/|<\/?[a-z][^>]*>/iu.test(text);

function figures(text) {
  const values = text.replace(/(?<=\d),(?=\d)/g,'').match(/(?:INR\s*|₹\s*)?-?\d+(?:\.\d+)?%?/gi) || [];
  return values.map(value=>value.replace(/^(?:INR|₹)\s*/i,'₹')
    .replace(/(\.\d*?)0+(?=%?$)/,'$1').replace(/\.(?=%?$)/,''));
}

function validIds(ids, offered, limit) {
  const allowed=new Set(offered.map(item=>item.id));
  return Array.isArray(ids) && ids.length<=limit && new Set(ids).size===ids.length &&
    ids.every(id=>allowed.has(id));
}

// These are read-only chat turns. Saving setup choices and changing a policy
// use separate authenticated endpoints after an explicit owner confirmation.
function contradictsState(text,payload,evidence) {
  if(payload.intent==='setup' && evidence && text){
    // A number elsewhere in the dashboard is not proof of checklist progress.
    const progress=/\b(\d+)\s*(?:out of|of|\/)\s*(\d+)\b(?:\s+(?:setup |checklist )?(?:items?|steps?|tasks?))?(?:\s+(?:are |still )?(pending|remain(?:ing)?|left|incomplete))?/gi;
    if(Number.isInteger(evidence.completed) && evidence.goal!=='question'){
      for(const [,count,total,remaining] of text.matchAll(progress)){
        if(Number(count)!==(remaining?evidence.pending:evidence.completed) || Number(total)!==evidence.total)
          return true;
      }
    }
    if(/\b(?:setup choices|preferences|decisions|changes) (?:were |have been |are )?(?:successfully )?(?:saved|submitted|applied)\b/i.test(text))
      return true;
    if(evidence.companyCreated===false &&
       /\b(?:company|business) (?:has been |was |is )?(?:successfully )?(?:created|activated|registered)\b/i.test(text))
      return true;
    if(evidence.goal==='question' && !/[?؟？]$/u.test(text.trim()))return true;
  }
  if (payload.intent==='setup' && evidence?.pending>0 &&
      /\b(?:setup|set up|checklist|registration|onboarding) (?:is |has been )?(?:now |fully |successfully )?(?:complete[d]?|done|finished)\b|\b(?:no (?:more )?(?:steps|actions|items) (?:are )?(?:pending|left|remaining|required)|all steps (?:are |have been )?completed?)\b/i.test(text))
    return true;
  if (payload.intent==='autopilot' && evidence?.changed===false &&
      /\b(?:i|we)(?:['’]ve| have| just| already| successfully)* (?:enabled|disabled|switched|activated|paused|started|turned (?:on|off))\b|\b(?:autopilot|copilot|mode) (?:has been|is now) (?:switched|enabled|activated|paused|disabled|on|off)\b/i.test(text))
    return true;
  return ['generation','correction','training'].includes(payload.intent) &&
    /\b(?:i (?:am |do )?(?:use|talk(?:ing)?|rely|respond|reply|read)|my (?:answers|replies|responses) are) (?:entirely |only |with you |based |on |from |using |in |a )*(?:scripted|canned|predefined|prewritten|hardcoded|script\b)/i.test(text);
}

// The child may select supplied IDs and return prose. It has no write contract.
function validate(data, payload) {
  if (data?.unavailable===true) throw new Error('service_error');
  const chat=payload.mode!=='select';
  const keys=chat?['factIds','questionIds','answer','followUp']:['factIds','questionIds'];
  if (!data || typeof data!=='object' || Object.keys(data).some(k=>!keys.includes(k)) ||
      !validIds(data.factIds,payload.facts,4) || !validIds(data.questionIds,payload.questions||[],2))
    throw new Error('invalid_selection');
  const {factIds,questionIds}=data;
  const result={mode:'ai_selection',factIds,questionIds,usage:null};
  if (!chat) {
    if (payload.facts.length && !factIds.length) throw new Error('empty_selection');
    return {...result,reason:'Ummukulsu selected the relevant records.'};
  }
  const {answer,followUp=''}=data;
  if (!validText(answer,4000) || !answer.trim() || !validText(followUp,180) || figures(followUp).length)
    throw new Error('invalid_chat');
  if (containsProgram(answer) || containsProgram(followUp)) return {mode:'rules',coding:true};
  const evidence=payload.evidence && JSON.parse(payload.evidence);
  if (claimsWrite(answer) || contradictsState(answer,payload,evidence) ||
      contradictsState(followUp,payload,evidence)) return {mode:'rules',event:'unsupported_action'};
  // Only values from the cited projection may appear in an answer. The original
  // record may contain unrelated dates and numbers that Python never saw.
  const supported=new Set(payload.facts.filter(f=>factIds.includes(f.id)).flatMap(f=>
    [f.start,f.end,...f.metrics.map(m=>m.value)].filter(Boolean).flatMap(figures)));
  if (evidence) {
    const values = item => typeof item==='object' && item!==null
      ? Object.values(item).flatMap(values) : figures(String(item));
    for(const value of values(evidence))supported.add(value);
  }
  if (figures(answer).some(value=>!supported.has(value))) {
    return {mode:'rules',event:'unverified_figure',factIds,reason:'Check the figures in the source records.'};
  }
  return {...result,answer:answer.trim(),followUp:claimsWrite(followUp)?'':followUp.trim()};
}

async function ask(payload,config) {
  if (!providerAvailable(config)) throw new Error('service_error');
  const body=JSON.stringify(payload);
  if (Buffer.byteLength(body)>65536) throw new Error('provider_input_limit');
  return sharedBrain.respond(body,config.timeout);
}

const failures=new Set(['rate_limited','service_error','request_rejected','provider_input_limit',
  'provider_output_limit','invalid_selection','invalid_chat','empty_selection']);

export async function selectEvidence(context,consent,config=settings) {
  if (!consent) return {mode:'rules',reason:'Showing the requested records.'};
  if (!providerAvailable(config)) return {mode:'rules',reason:'Ummukulsu is unavailable.',event:'provider_unavailable'};
  try {
    // Only the server chooses the calculator. Never accept a calculation
    // envelope in response to prose or relax the figure check in validate().
    const task=context.chat && !context.chat.social && !context.chat.intent && !context.chat.welcome && !context.chat.evidence && ((context.chat.continuous &&
      resumeCalculation(context.prompt,context.chat.history.at(-1),context.chat.voiceLanguage)) ||
      solarProblem(context.prompt,context.chat.voiceLanguage));
    if (task) {
      const evidence=task.missing?{missing:task.quantity}:verifiedAnswer(task,await ask({
        mode:'solar_math',model:brainModel,problems:task.problems
      },config));
      const payload=brainRequest({prompt:context.prompt,facts:[],chat:{...context.chat,history:[],
        evidence,intent:task.missing?'clarification':'calculation'}});
      const checked=validate(await ask(payload,config),payload);
      if(!task.missing && checked.answer){
        const normalize=text=>text.toLowerCase().replace(/inr\s*/gu,'₹')
          .replace(/(?<=\d),(?=\d)/g,'').replace(/\s*\/\s*/gu,'/')
          .replace(/₹\s+/gu,'₹').replace(/(?<=\d)\s+(?=kw|panels|w\b)/gu,'');
        const answer=normalize(checked.answer);
        for(const {result} of evidence){
          const expected=normalize(result);
          const i=answer.indexOf(expected);
          if(i<0 || /[\d.]/.test(answer[i-1]||'') || /\d|[a-z]/.test(answer[i+expected.length]||''))
            throw new Error('invalid_chat');
        }
      }
      return {...checked,...(task.missing&&{missing:task.missing})};
    }
    const payload=brainRequest(context);
    return validate(await ask(payload,config),payload);
  } catch(error) {
    const timeout=error.name==='TimeoutError' || error.name==='AbortError';
    const failure=timeout?'timeout':failures.has(error.message)?error.message:'connection_failed';
    return {mode:'rules',reason:'Ummukulsu could not verify the reply.',event:timeout?'provider_timeout':'provider_failed',failure};
  }
}

export async function translateText(text,target,config=settings) {
  const language=findChatLanguage(target?.code);
  if(!language || !text.trim() || !validText(text,4000))throw new Error('invalid_translation');
  try {
    const result=await ask({model:brainModel,mode:'translate',text,code:language.code,language:language.name},config);
    const translation=result?.translation;
    if(!validText(translation,12000) || !translation.trim() || Object.keys(result).length!==1 ||
       figures(translation).join('|')!==figures(text).join('|')) throw new Error('invalid_translation');
    return translation.trim();
  } catch(error) {
    if(error.name==='TimeoutError')throw new Error('timeout');
    throw error;
  }
}

export async function generateCompanyDescription(details,language,config=settings) {
  const result=await ask({model:brainModel,mode:'description',details,language},config);
  const text=result?.description;
  if(!validText(text,500) || !text.startsWith(details.name) || Object.keys(result).length!==1)
    throw new Error('invalid_completion');
  return text.trim();
}
