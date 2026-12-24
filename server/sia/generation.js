import {HttpError,badInput} from '../errors.js';
import {limit} from '../auth/security.js';
import {pool} from '../db/pool.js';
import {policy} from '../commercial/policy.js';
import {body} from '../validation.js';
import {paragraph} from '../setup/validation.js';
import {findChatLanguage} from '../../shared/chat-languages.js';
import {socialIntent} from '../../shared/social.js';
import {requestedLanguage} from '../../shared/voice-language.js';
import {assistantTopic} from '../../shared/vceo-scope.js';
import {selectEvidence} from './provider.js';
import {providerAvailable} from './config.js';

export function languageCode(code){
  if(code===undefined)return undefined;
  const language=findChatLanguage(code);
  if(!language)throw badInput('Choose a supported language.');
  return language.code;
}

// The public route has no company, stored history, record selectors or tools.
// Optional previous text is an untrusted user utterance, never a source.
export function publicContext({prompt,previous,language}){
  const history=previous===undefined?[]:[{question:paragraph(previous,'previous question')}];
  if(history.length && (!history[0].question || history[0].question.length>1200))throw badInput();
  const target=requestedLanguage(prompt);
  const subject=assistantTopic(prompt,history.length ? assistantTopic(history[0].question) : undefined);
  return {customer:true,voiceLanguage:target || languageCode(language),history,
    social:socialIntent(prompt,language),intent:target?'language':subject||undefined};
}

export function requireAnswer(selection,req) {
  if(selection.mode==='ai_selection' && selection.answer)return selection.answer;
  const failure=selection.failure || (selection.event==='provider_unavailable'?'service_error':'invalid_chat');
  req.siaFailure=failure;
  if(failure==='rate_limited')throw new HttpError(429,'CHAT_BUSY','The assistant is busy. Try again shortly.',3);
  if(failure==='timeout')throw new HttpError(504,'CHAT_TIMEOUT','The reply took too long. Please try again.');
  if(['invalid_selection','invalid_chat','provider_output_limit','empty_selection'].includes(failure))
    throw new HttpError(502,'CHAT_REPLY_INVALID','The reply could not be verified. Try again.');
  throw new HttpError(503,'CHAT_UNAVAILABLE','The assistant is temporarily unavailable. Try again later.');
}

export async function generateGreeting(req,mode,language){
  const chat={welcome:true,customer:mode==='customer',setup:mode==='setup',voiceLanguage:language};
  return requireAnswer(await selectEvidence({chat,facts:[],questions:[]},true),req);
}

export async function publicAssistant(req,res){
  const welcome=req.body?.welcome===true;
  body(req.body,welcome?['welcome','language']:['prompt','previous','language'],welcome?['welcome']:['prompt']);
  const language=languageCode(req.body.language);
  await limit(req,'assistant-public',req.ip,12,60);
  if(!providerAvailable() || (await policy(pool,null)).customerAssistantEnabled!==true)
    throw new HttpError(503,'CHAT_UNAVAILABLE','The assistant is unavailable.');
  if(welcome)return res.json({answer:await generateGreeting(req,'customer',language)});
  const prompt=paragraph(req.body.prompt,'question');
  if(!prompt || prompt.length>1200)throw badInput();
  const chat=publicContext({prompt,language,previous:req.body.previous});
  const result=await selectEvidence({prompt,chat,facts:[],questions:[]},true);
  res.json({answer:requireAnswer(result,req)});
}
