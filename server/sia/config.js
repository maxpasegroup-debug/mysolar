// Server-only configuration. A stored credential alone never enables inference.
const number=(key,fallback,min,max)=>{const n=Number(process.env[key]??fallback);if(!Number.isSafeInteger(n)||n<min||n>max)throw new Error('Invalid '+key);return n;};

export function providerSettings(env) {
  const adapter = env.SIA_PROVIDER || 'disabled';
  const model = env.SIA_MODEL || '';
  if (adapter === 'cohere') return {adapter, model, endpoint:'https://api.cohere.com/v2/chat', key:env.COHERE_API_KEY || ''};
  if (adapter === 'openai') return {adapter, model, endpoint:'https://api.openai.com/v1/chat/completions', key:env.OPENAI_API_KEY || ''};
  return {adapter, model, endpoint:env.SIA_PROVIDER_URL || '', key:env.SIA_API_KEY || ''};
}

export const settings=Object.freeze({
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
  if (!config.key || !config.model) return false;
  if (config.adapter === 'cohere' || config.adapter === 'openai') return true;
  if (config.adapter !== 'json-selector-v1') return false;
  try {
    const url = new URL(config.endpoint);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}
