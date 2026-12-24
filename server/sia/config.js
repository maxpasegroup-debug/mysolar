import {brainModel} from './ummukulsu.js';
// Only the embedded helper can run. Obsolete or unknown settings fail closed.
const number=(key,fallback,min,max)=>{const n=Number(process.env[key]??fallback);if(!Number.isSafeInteger(n)||n<min||n>max)throw new Error('Invalid '+key);return n;};

export function providerSettings(env) {
  return env.SIA_PROVIDER==='ummukulsu' ? {adapter:'ummukulsu',model:brainModel} : {adapter:'disabled'};
}

export const settings=Object.freeze({
 webSearch:process.env.SIA_WEB_SEARCH_ENABLED!=='false',
 setupChat:process.env.SIA_SETUP_CHAT_ENABLED==='true',
 enabled:process.env.SIA_ENABLED!=='false', ...providerSettings(process.env),
 timeout:number('SIA_TIMEOUT_MS',12000,1000,30000),perMinute:number('SIA_REQUESTS_PER_MINUTE',8,1,30),
 userDaily:number('SIA_USER_DAILY_LIMIT',30,1,10000),companyDaily:number('SIA_COMPANY_DAILY_LIMIT',150,1,100000),
 voiceEnabled:process.env.SIA_VOICE_ENABLED!=='false',voicePerMinute:number('SIA_VOICE_PER_MINUTE',12,1,60),
 voicePreload:process.env.NODE_ENV!=='test' && process.env.SIA_VOICE_PRELOAD!=='false',
 voiceMaxChars:number('SIA_VOICE_MAX_CHARS',2000,100,4000),
 translatePerMinute:number('SIA_TRANSLATE_PER_MINUTE',12,1,60),
 translateMaxChars:number('SIA_TRANSLATE_MAX_CHARS',4000,100,8000)
});

export function providerAvailable(config = settings) {
  return config.enabled!==false && config.adapter==='ummukulsu' && config.model===brainModel &&
    !config.endpoint && !config.key;
}
