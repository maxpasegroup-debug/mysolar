import {CHAT_LANGUAGES,findChatLanguage} from './chat-languages.js';
import {speechLanguage} from './speech-languages.js';

// The recognizer can return a locale, an ISO code or an English name.
// Only codes from our language catalogue can reach the chat and voice APIs.
export function voiceLanguage(text,detected) {
  const label=typeof detected==='string' ? detected.trim().toLowerCase() : '';
  const hint=(findChatLanguage(label) || findChatLanguage(label.split(/[-_]/)[0]) ||
    CHAT_LANGUAGES.find(({name})=>name.toLowerCase()===label))?.code;
  const script=speechLanguage(text,null,hint);
  // Latin text includes transliterated speech. The script alone cannot
  // distinguish, for example, a French question from an English one.
  if (script==='en' || script==='und') return hint || 'en';
  if (script==='ru' && ['bg','sr','uk','mk','be','kk','mn'].includes(hint)) return hint;
  if (script==='zh' && ['ja','zh-Hant','yue'].includes(hint)) return hint;
  return findChatLanguage(script)?.code || hint || 'en';
}

// Avoid another provider call when the answer is already in the target
// script. English and other Latin-script answers share the same script.
export function needsVoiceTranslation(text,target,providerAnswer) {
  if (!/\p{L}/u.test(text)) return false;
  const script=speechLanguage(text,null,target);
  if (script==='und' || script===target) return false;
  if (script!=='en') return voiceLanguage(text,target)!==target;
  return !providerAnswer || ['ml','hi','ta','te','kn','gu','or','pa','mr','ne','bn','as','ur','si',
    'ar','he','ru','uk','el','zh','zh-Hant','ja','ko','th','my','hy','ka','fa'].includes(target);
}
