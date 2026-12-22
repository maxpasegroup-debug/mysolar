import {CHAT_LANGUAGES,findChatLanguage} from './chat-languages.js';
import {speechLanguage} from './speech-languages.js';

export const voiceConfirmations={
  ml:'ശരി, നമുക്ക് മലയാളത്തിൽ സംസാരിക്കാം.',
  en:'Sure, let’s speak in English.',
  zh:'当然可以！我们可以用中文聊天。你想聊什么？',
  'zh-Hant':'當然可以！我們可以用中文聊天。你想聊什麼？',
  hi:'हाँ, हम हिंदी में बात कर सकते हैं। आप क्या जानना चाहेंगे?',
  ta:'ஆம், நாம் தமிழில் பேசலாம். என்ன தெரிந்துகொள்ள விரும்புகிறீர்கள்?',
  kn:'ಹೌದು, ನಾವು ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಬಹುದು. ನೀವು ಏನು ತಿಳಿಯಲು ಬಯಸುತ್ತೀರಿ?',
  te:'అవును, మనం తెలుగులో మాట్లాడుకోవచ్చు. మీరు ఏం తెలుసుకోవాలనుకుంటున్నారు?',
  ar:'نعم، يمكننا التحدث بالعربية. ما الذي تودّ معرفته؟',
  es:'¡Claro! Podemos hablar en español. ¿De qué te gustaría hablar?',
  fr:'Bien sûr ! On peut parler en français. De quoi aimeriez-vous parler ?',
  de:'Ja, wir können Deutsch sprechen. Worüber möchtest du sprechen?',
  it:'Certo, possiamo parlare in italiano. Di cosa vuoi parlare?',
  pt:'Claro, podemos conversar em português. Sobre o que gostaria de falar?',
  ja:'はい、日本語でお話しできます。何について話しましょうか？',
  ko:'네, 한국어로 대화할 수 있어요. 무엇이 궁금하세요?',
  ru:'Да, можем говорить по-русски. О чём вы хотите поговорить?'
};

const names=new Map();
for (const {name,native,code} of CHAT_LANGUAGES) {
  for (const label of [name,native]) names.set(label.normalize('NFKC').toLowerCase(),code);
}
for (const [code,aliases] of Object.entries({
  zh:['chinese','mandarin','mandarin chinese','simplified chinese','中文','汉语','普通话','简体中文'],
  'zh-Hant':['traditional chinese','繁體中文','繁體字'],
  ml:['malayala','malayalathil','മലയാളത്തിൽ'],en:['ഇംഗ്ലീഷിൽ','英语','英文'],
  hi:['हिंदी'],es:['espanol'],fr:['francais']
})) for (const alias of aliases) names.set(alias,code);

export function conversationText(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[’‘]/gu,"'")
    .replace(/[.,!?।…。，！？؟]+/gu,' ').trim().replace(/\s+/gu,' ')
    .replace(/^(?:(?:hey|hi|hello|okay|ok|ummu\w*|ഉമ്മു) )+/u,'')
    .replace(/ (?:ummu\w*|ഉമ്മു)$/u,'').replace(/\bu\b/gu,'you');
}

// Require a complete request. A product description such as "Chinese
// solar panels" and a follow-up like "explain that in Malayalam" retain
// their own subject. Never use the voice-only name correction on typed text.
export function requestedLanguage(text,followUp=false) {
  const phrase=conversationText(text).replace(/^please | please$/gu,'');
  const target=phrase
    .replace(/^(?:(?:can|could|would|will|do) you (?:also )?|(?:can|could) we |let's |i(?:'d like| want) (?:you )?to )?(?:please )?(?:speak|talk|chat|answer|reply|respond|switch|change|converse|understand|know|use|communicate)(?: back)?(?: (?:with|to) me)?(?: in| to)? /u,'')
    .replace(/^(?:你(?:会|能|可以)|可以|请)(?:用|说|讲)/u,'').replace(/(?:聊天|回答|交流|说话)?吗$/u,'');
  if (followUp && /^(?:what about|how about|and) /u.test(phrase))
    return names.get(phrase.replace(/^(?:what about|how about|and) /u,''));
  if (target===phrase && !Object.hasOwn(voiceConfirmations,names.get(target))) return;
  if (target==='malaya' && target!==phrase) return 'ml';
  return names.get(target.replace(/ language$/u,''));
}

// Only hands-free input may correct a recognizer's guess. Require the whole
// utterance to be a language request, never a question containing a name.
export function voiceCommand(text) {
  const phrase=text.normalize('NFKC').toLowerCase().replace(/[.,!?।…]+/gu,' ')
    .trim().replace(/\s+/gu,' ').replace(/^please | please$/gu,'');
  if (/^(?:can|could|would) you speak in my name$/u.test(phrase))
    return {language:'ml',text:'Can you speak in Malayalam?'};
  const language=requestedLanguage(text);
  if (Object.hasOwn(voiceConfirmations,language))
    return {language,text:language==='ml' && /\bmalaya(?:la)?$/u.test(phrase) ? 'Can you speak in Malayalam?' : text};
  if (/^(?:മലയാളത്തിൽ|ഇംഗ്ലീഷിൽ) (?:സംസാരിക്കാമോ|സംസാരിക്കൂ|പറയാമോ|പറയൂ|മറുപടി തരൂ)$/u.test(phrase))
    return {language:phrase.startsWith('മ') ? 'ml' : 'en',text};
  // Short Malayalam questions can come back in Latin or Tamil script.
  if (/^malayala(?:thil|m) (?:sama?sari ?k+i?y?am[ou]|parayamo)$/u.test(phrase) ||
      /^மலையா[லள]த்த(?:ு|ில்) சம்சாரிக்கி?ய?ாமோ$/u.test(phrase))
    return {language:'ml',text:'മലയാളത്തിൽ സംസാരിക്കാമോ?'};
  return null;
}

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
