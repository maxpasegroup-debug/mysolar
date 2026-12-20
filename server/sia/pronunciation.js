import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import anyAscii from 'any-ascii';
import { indicLanguages, pronunciationCodes, ensureSpeechModel, multilingualLanguages, speechModelReady } from './speech-models.js';
import { prepareIndic, indicPronunciation } from './indic-speech.js';
import { indicText } from './indic-text.js';
import { multilingualPronunciation } from './multilingual-speech.js';
import { resample } from './speech-audio.js';
import { malayalamPhrases, speechLanguage } from '../../shared/speech-languages.js';

const helper = fileURLToPath(new URL('../scripts/pronounce.mjs',import.meta.url));

async function pronunciation(text,code) {
  const voice = pronunciationCodes[code] || (indicLanguages.includes(code) ? code : null);
  if (!voice) throw new Error('unsupported_voice');
  // Do not pass private text on the command line or expose the server's
  // database and API credentials to the standalone pronunciation helper.
  const bytes = await new Promise((resolve,reject) => {
    const child = execFile(process.execPath,[helper,voice],{
      env:{},encoding:'buffer',timeout:15000,maxBuffer:22050 * 60 * 2,
      windowsHide:true
    },(error,output) => error ? reject(new Error('pronunciation_failed')) : resolve(output));
    child.stdin.on('error',reject);
    child.stdin.end(text);
  });
  if (!bytes.length || bytes.length % 2) throw new Error('empty_speech_audio');
  const samples = new Float32Array(bytes.length / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i*2) / 32768;
  return resample(samples,22050,24000);
}

// Closely related orthographies help with the languages for which there is no
// dedicated frontend. These readings are explicitly marked approximate in chat.
const related = {
  gl:'pt',ast:'es',oc:'ca',br:'fr',co:'it',sc:'it',scn:'it',fur:'it',vec:'it',lmo:'it',
  gsw:'de',wae:'de',ksh:'de',nds:'de',fy:'nl',li:'nl',nn:'nb',dsb:'pl',hsb:'pl',
  jv:'id',su:'id',ace:'id',min:'id',mad:'id',ban:'id',bjn:'id',fil:'ms',tl:'ms',
  bal:'ur',ks:'ur',pnb:'ur',ps:'ur',ckb:'fa',mzn:'fa',lrc:'fa',ary:'ar',ars:'ar',
  yi:'he',tcy:'kn',wuu:'zh',mni:'bn',st:'tn',nso:'tn',nr:'tn',xh:'sw',zu:'sw'
};
export function pronunciationPlan(value,language) {
  if (language==='en' || indicLanguages.includes(language) || Object.hasOwn(pronunciationCodes,language))
    return {code:language,text:value};
  const script = speechLanguage(value);
  if (script !== 'und' && script !== 'en') {
    const code = related[language] || script;
    if (indicLanguages.includes(code) || Object.hasOwn(pronunciationCodes,code)) return {code,text:value};
  }
  // This is transliteration, never translation into a different language.
  const text = anyAscii(value).replace(/[^a-z0-9,.'?! -]/gi,' ').replace(/\s+/g,' ').trim();
  const code = (script === 'en' && related[language]) || 'eo';
  return {code,text};
}

export async function* guideSpeech(ort,value,language,split) {
  const {code,text} = pronunciationPlan(value,language);
  if (!text) throw new Error('empty_speech_text');
  const native = {arz:'ar','pt-BR':'pt','fr-CA':'fr'}[code] || code;
  const local = process.env.SIA_VOICE_DOWNLOAD !== 'false' || speechModelReady(native);
  if (local && multilingualLanguages.includes(native)) {
    await ensureSpeechModel(native);
    for (const chunk of split(text,['ja','ko'].includes(native) ? 65 : 130))
      yield await multilingualPronunciation(ort,native,chunk);
    return;
  }
  if (!local || !indicLanguages.includes(code)) {
    for (const chunk of split(text,code === 'zh' || code === 'yue' ? 56 : 120))
      yield await pronunciation(chunk,code);
    return;
  }
  await ensureSpeechModel(code);
  const model = await prepareIndic(ort,code);
  const normalized = indicText(text,model);
  if (!/\p{Letter}/u.test(normalized)) throw new Error('empty_speech_text');
  const phrases = code === 'ml' ? malayalamPhrases(normalized) : split(normalized,145);
  for (const chunk of phrases) {
    if (/\p{Letter}/u.test(chunk)) yield await indicPronunciation(model,chunk);
  }
}

// The Turbo reference encoder emits at most 250 tokens (10 seconds). Feeding
// longer audio in a single pass silently drops the end. Split on the quietest
// 40 ms boundary near the end of each window, then join the tokens for decoding.
export async function guideTokens(model,samples) {
  const {encoder,ort} = model;
  const rate = 24000;
  const frame = rate / 25;
  const tokens = [];
  let start = 0;
  while (start < samples.length) {
    let end = samples.length;
    if (end - start > 10 * rate) {
      let best = Infinity;
      for (let i = start + 7 * rate; i <= start + 9.6 * rate; i += frame) {
        let energy = 0;
        for (let j = i - frame / 2; j < i + frame / 2; j++) energy += samples[j] ** 2;
        if (energy <= best) { best = energy; end = i; }
      }
    }
    const part = samples.subarray(start,end);
    const input = new ort.Tensor('float32',part,[1,part.length]);
    const {audio_tokens} = await encoder.run({audio_values:input},['audio_tokens']);
    if (!audio_tokens?.data.length) throw new Error('empty_speech_audio');
    for (const id of audio_tokens.data) tokens.push(id);
    start = end;
  }
  return tokens;
}
