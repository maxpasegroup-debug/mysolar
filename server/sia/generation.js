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
import {providerAvailable,settings} from './config.js';
import {webIntent} from '../../shared/web-search.js';
import {searchWeb} from './web-search.js';
import {searchStream} from './web-stream.js';

export function languageCode(code){
  if(code===undefined)return undefined;
  const language=findChatLanguage(code);
  if(!language)throw badInput('Choose a supported language.');
  return language.code;
}

export function chatQuestion(value){
  const question=paragraph(value,'question',1200);
  if(!question)throw badInput('Write a question of up to 1200 characters.');
  return question;
}

// The public route has no company, stored history, record selectors or tools.
// Optional previous text is an untrusted user utterance, never a source.
export function publicContext({prompt,previous,language}){
  const history=previous===undefined?[]:[{question:chatQuestion(previous)}];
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
  const prompt=chatQuestion(req.body.prompt);
  const chat=publicContext({prompt,language,previous:req.body.previous});
  const search=settings.webSearch && webIntent(prompt,{marketplace:true});
  if(search){
    const stream=searchStream(req,res);
    try{
      const {answer,web}=await searchWeb(search.query,stream,{language:chat.voiceLanguage});
      if(!(await policy(pool,null)).customerAssistantEnabled)throw unavailable();
      return stream.finish({answer,web});
    }catch(error){
      if(!res.headersSent)throw error;
      return stream.fail(error);
    }
  }
  const result=await selectEvidence({prompt,chat,facts:[],questions:[]},true);
  res.json({answer:requireAnswer(result,req),...(result.web && {web:result.web})});
}
