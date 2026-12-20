// The selected translation is authoritative, including for short numbers and
// Latin product names. For original answers, use the script of the reply.
const scripts = [
  ['ml',/\p{Script=Malayalam}/gu],['ta',/\p{Script=Tamil}/gu],
  ['te',/\p{Script=Telugu}/gu],['kn',/\p{Script=Kannada}/gu],
  ['gu',/\p{Script=Gujarati}/gu],['or',/\p{Script=Oriya}/gu],
  ['pa',/\p{Script=Gurmukhi}/gu],['hi',/\p{Script=Devanagari}/gu],
  ['bn',/\p{Script=Bengali}/gu],['si',/\p{Script=Sinhala}/gu],
  ['ar',/\p{Script=Arabic}/gu],['he',/\p{Script=Hebrew}/gu],
  ['ru',/\p{Script=Cyrillic}/gu],['el',/\p{Script=Greek}/gu],
  ['ko',/\p{Script=Hangul}/gu],['zh',/\p{Script=Han}/gu],
  ['ja',/[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['th',/\p{Script=Thai}/gu],['my',/\p{Script=Myanmar}/gu],
  ['hy',/\p{Script=Armenian}/gu],['ka',/\p{Script=Georgian}/gu]
];

export function speechLanguage(value,target,preferred = 'en') {
  if (target) return target;
  const text = String(value || '');
  const hint = String(preferred).split(/[-_]/)[0].toLowerCase();
  let best = 0, code = 'en';
  for (const [language,pattern] of scripts) {
    const count = text.match(pattern)?.length || 0;
    if (count > best) { best = count; code = language; }
  }
  if (code === 'hi') {
    if (/आहे|आणि|नाही|तुमच|तुम्ह|करू शक|आम्ह|साठी|मध्ये/u.test(text)) return 'mr';
    if (/हैं|हूँ|आपक|आपने|सकते|करें|चाहिए/u.test(text)) return 'hi';
    if (/तपाईं|छैन|गर्न|हामी/u.test(text)) return 'ne';
    if (['mr','ne','kok'].includes(hint)) return hint;
  }
  if (code === 'bn' && (/[ৰৱ]/u.test(text) || hint === 'as')) return 'as';
  if (code === 'ar') {
    if (/[ٹڈڑںھہے]/u.test(text) || hint === 'ur') return 'ur';
    if (/[پچژگ]/u.test(text) || hint === 'fa') return 'fa';
  }
  if (code === 'zh' && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja';
  if (code === 'ru' && /[іїєґ]/iu.test(text)) return 'uk';
  if (code === 'en' && /\p{Letter}/u.test(text) && !/\p{Script=Latin}/u.test(text)) return 'und';
  return code;
}

// Malayalam vowel signs and consonant clusters take several code units each.
// Keep a sentence together when it fits the pronunciation model. Use the same
// boundaries again after expanding numbers, currency and English loanwords.
export function malayalamPhrases(text) {
  const max = 145;
  const phrases = [];
  let rest = text;
  while (rest.length > max) {
    const prefix = rest.slice(0,max + 1);
    const last = pattern => Array.from(prefix.matchAll(pattern)).at(-1)?.index ?? -1;
    let cut = last(/(?<=[.!?।])\s/gu);
    if (cut < 0) {
      const clause = last(/(?<=[,;:–—])\s/gu);
      if (clause >= 35) cut = clause;
    }
    if (cut < 0) {
      // Keep ₹ 1,25,000 and 3.5 kW together. Avoid leaving a single
      // word on its own at the end of a long unpunctuated sentence.
      const end = Math.min(max,rest.length - 30);
      cut = Array.from(prefix.matchAll(/(?<![₹\d])\s/gu)).filter(m=>m.index <= end).at(-1)?.index ?? -1;
      if (cut < 0) cut = last(/\s/gu);
    }
    if (cut < 0) {
      const clusters = new Intl.Segmenter('ml',{granularity:'grapheme'}).segment(rest);
      cut = clusters.containing(max)?.index || max;
    }
    phrases.push(rest.slice(0,cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) phrases.push(rest);
  return phrases;
}

// The synthesis limit applies to a request, never to the complete reply.
// Prefer natural pauses. For long unspaced text split on a grapheme boundary.
export function splitSpeechText(value,max=280) {
  if (!Number.isSafeInteger(max) || max<1) throw new RangeError('Invalid speech batch length');
  const text=String(value ?? '').replace(/\s+/gu,' ').trim();
  const parts=[];
  let rest=text;
  while (rest.length>max) {
    const prefix=rest.slice(0,max+1);
    const last=pattern=>Array.from(prefix.matchAll(pattern)).filter(m=>m.index<=max).at(-1)?.index ?? -1;
    let end=last(/(?<=[.!?।॥؟])\s|(?<=[。！？])/gu);
    if (end<max*.35) end=last(/(?<=[,;:،，–—])\s/gu);
    if (end<max*.35) end=last(/(?<![₹\d])\s/gu);
    if (end<=0) end=last(/\s/gu);
    if (end<=0) {
      const cluster=new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(rest).containing(max);
      end=cluster?.index || max;
    }
    parts.push(rest.slice(0,end).trim());
    rest=rest.slice(end).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// Keep a complete answer in one request when practical. For longer answers
// allow cancellation between batches and keep the amount of speculative work small.
export function speechParts(value,language,limit=2000) {
  const dense=['zh','zh-Hant','yue','ja','ko'].includes(language);
  const cap=dense?280:640;
  return splitSpeechText(value,Number.isSafeInteger(limit) && limit>0 ? Math.min(cap,limit) : cap);
}
