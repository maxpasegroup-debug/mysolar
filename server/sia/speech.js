import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { settings } from './config.js';
import { ensureSpeechModel, speechLanguages, speechModelDir, speechModelReady } from './speech-models.js';
import { guideSpeech, guideTokens } from './pronunciation.js';
import { finishSpeech, joinSpeech, shortenSilence } from './speech-audio.js';
import { speechLanguage, splitSpeechText } from '../../shared/speech-languages.js';

export {splitSpeechText,ensureSpeechModel, speechLanguages, speechModelDir, speechModelReady};
const HUM_FILES = ['pause-hmm.wav','pause-hmm-soft.wav','pause-hmm-light.wav'];
let hums;

export function speechHums() {
  // These optional recordings are only used while waiting for more audio.
  return hums ??= HUM_FILES.flatMap(name=>{
    try {
      const samples = readReferenceWav(new URL('./assets/'+name,import.meta.url));
      return [encodeWav(samples).toString('base64')];
    } catch { return []; }
  });
}
export const SPEECH_REFERENCE = fileURLToPath(new URL('./assets/voice-reference.wav', import.meta.url));
export const SPEECH_SAMPLE_RATE = 24000;
const SILENCE_TOKEN = 4299;
const MAX_CACHE_ENTRIES = 16;
const MAX_CACHE_BYTES = 24 * 1024 * 1024;

export function speechAvailable(language = 'en') {
  if (!settings.voiceEnabled || !speechLanguages.includes(language) ||
      !existsSync(SPEECH_REFERENCE)) return false;
  return process.env.SIA_VOICE_DOWNLOAD !== 'false' || speechModelReady();
}

export function availableSpeechLanguages() {
  return speechAvailable() ? speechLanguages : [];
}

export function normalizeSpeechText(value) {
  let text = String(value ?? '').trim();
  if (!text) return '';
  if (text[0] !== text[0].toUpperCase()) text = text[0].toUpperCase() + text.slice(1);
  text = text.replace(/\s+/gu, ' ').trim();
  for (const [from, to] of [
    ['…', ', '], [':', ','], ['—', '-'], ['–', '-'], [' ,', ','],
    ['“', '"'], ['”', '"'], ['‘', "'"], ['’', "'"]
  ]) text = text.split(from).join(to);
  text = text.replace(/\s+/gu, ' ').trim();
  if (!/[.!?,-]$/u.test(text)) text += '.';
  return text;
}

export function encodeWav(samples, sampleRate = SPEECH_SAMPLE_RATE) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const amplitude = Math.abs(samples[i]);
    if (amplitude > peak) peak = amplitude;
  }
  const gain = peak > 0.98 ? 0.98 / peak : 1;
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i] * gain));
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(value * 32767))), 44 + i * 2);
  }
  return buffer;
}

function readReferenceWav(file) {
  const buffer = readFileSync(file);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('invalid_reference_audio');
  let offset = 12;
  let format;
  let data;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === 'fmt ') format = {
      encoding:buffer.readUInt16LE(offset + 8),
      channels:buffer.readUInt16LE(offset + 10),
      rate:buffer.readUInt32LE(offset + 12),
      bits:buffer.readUInt16LE(offset + 22)
    };
    if (id === 'data') data = buffer.subarray(offset + 8, offset + 8 + size);
    offset += 8 + size + (size & 1);
  }
  if (!format || !data || format.encoding !== 1 || format.bits !== 16 ||
      format.rate !== SPEECH_SAMPLE_RATE || format.channels !== 1)
    throw new Error('invalid_reference_audio');
  const samples = new Float32Array(data.length / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = data.readInt16LE(i * 2) / 32767;
  return samples;
}

let modelPromise;
// Loading and conditioning are shared by chat warm-up and foreground playback.
// The same audio tokenizer and conditioned decoder handle every language.
export function prepareSpeechModel() {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    await ensureSpeechModel();
    const dir = speechModelDir();
    const ort = await import('onnxruntime-node');
    const threads = Math.min(6, Math.max(1, (availableParallelism?.() ?? 4) - 1));
    const options = { intraOpNumThreads:threads, interOpNumThreads:1, graphOptimizationLevel:'all' };
    const encoder = await ort.InferenceSession.create(path.join(dir, 'speech_encoder_quantized.onnx'), options);
    let decoder;
    try {
      decoder = await ort.InferenceSession.create(path.join(dir, 'conditional_decoder_quantized.onnx'), options);
      // The name recording is short. Obtain the speaker and acoustic prompt
      // together, and let native pronunciation models supply sentence timing.
      const samples = nameAudio();
      const conditioning = await encoder.run({
        audio_values:new ort.Tensor('float32',samples,[1,samples.length])
      },['audio_tokens','speaker_features','speaker_embeddings']);
      return {ort,encoder,decoder,conditioning};
    } catch (error) {
      await Promise.allSettled([encoder.release(),decoder?.release()]);
      throw error;
    }
  })().catch(error => { modelPromise = undefined; throw error; });
  return modelPromise;
}

async function decodeVoice({ort,decoder,conditioning},speech) {
  if (!speech.length) throw new Error('empty_speech_audio');
  const promptTokens = conditioning.audio_tokens.data;
  const tokens = new BigInt64Array(promptTokens.length + speech.length + 3);
  tokens.set(promptTokens, 0);
  for (let i = 0; i < speech.length; i++) tokens[promptTokens.length + i] = BigInt(speech[i]);
  tokens[tokens.length - 3] = BigInt(SILENCE_TOKEN);
  tokens[tokens.length - 2] = BigInt(SILENCE_TOKEN);
  tokens[tokens.length - 1] = BigInt(SILENCE_TOKEN);
  const decoded = await decoder.run({
    speech_tokens:new ort.Tensor('int64', tokens, [1, tokens.length]),
    speaker_embeddings:conditioning.speaker_embeddings,
    speaker_features:conditioning.speaker_features
  });
  if (!decoded.waveform?.data?.length) throw new Error('empty_speech_audio');
  return new Float32Array(decoded.waveform.data);
}

const cache = new Map();
let cacheBytes = 0;
function recall(text) {
  const value = cache.get(text);
  if (!value) return undefined;
  cache.delete(text);
  cache.set(text, value);
  return value;
}
function remember(text, wav) {
  cache.set(text, wav);
  cacheBytes += wav.length;
  while (cache.size > MAX_CACHE_ENTRIES || cacheBytes > MAX_CACHE_BYTES) {
    const oldest = cache.entries().next().value;
    if (!oldest) break;
    cache.delete(oldest[0]);
    cacheBytes -= oldest[1].length;
  }
}

let tail = Promise.resolve();
const pending = new Map();

let recordedName;
function nameAudio() {
  return recordedName ??= readReferenceWav(SPEECH_REFERENCE);
}

// Use the recording for the whole name, including the spelling used in the UI.
// Match before transliteration, with Unicode word boundaries to avoid names
// embedded in unrelated words. Never change the displayed or stored text.
const nameForms = [
  'ummu[ -]?kulu?su', 'ഉമ്മു[ -]?കു(?:ൽ|ല്|ലു|ളു)സു', 'उम्मु[ -]?कुल(?:्|ु)सु',
  'உம்மு[ -]?குல(?:்|ு)சு', 'ಉಮ್ಮು[ -]?ಕುಲ(?:್|ು)ಸು', 'ఉమ్ము[ -]?కుల(?:్|ు)సు',
  'উম্মু[ -]?কুল(?:্|ু)[সছ]ু', 'ઉમ્મુ[ -]?કુલ(?:્|ુ)સુ', 'ଉମ୍ମୁ[ -]?କୁଲ(?:୍|ୁ)ସୁ',
  'ਉੱਮੁ[ -]?ਕੁਲਸੂ', 'ام کلثو'
];
const wordCharacter = String.raw`[\p{L}\p{M}\p{N}_]`;
const namePattern = new RegExp(`(?<!${wordCharacter})(?:${nameForms.join('|')})(?!${wordCharacter})`,'giu');

export function speechSegments(text) {
  const segments = [];
  let start=0;
  function phrase(end) {
    const value=text.slice(start,end).trim();
    if (/[\p{L}\p{N}]/u.test(value)) segments.push({text:value});
  }
  for (const match of text.matchAll(namePattern)) {
    phrase(match.index);
    start=match.index+match[0].length;
    const punctuation=text.slice(start).match(/^[\s,.:;?!।。！？؟…]*/u)[0];
    start+=punctuation.length;
    segments.push({name:true,stop:/[.!?।。！？؟…]/u.test(punctuation)});
  }
  phrase(text.length);
  return segments;
}

async function synthesize(text,language,checkActive) {
  checkActive();
  const clips=[];
  let model;
  let gap=0;
  for (const part of speechSegments(text)) {
    checkActive();
    if (part.name) {
      clips.push({samples:nameAudio(),gap});
      gap=part.stop ? 180 : 55;
      continue;
    }
    model ??= await prepareSpeechModel();
    checkActive();
    const words=language==='en' ? normalizeSpeechText(part.text) : part.text;
    for await (const guide of guideSpeech(model.ort,words,language,splitSpeechText)) {
      checkActive();
      const tokens=await guideTokens(model,guide);
      checkActive();
      const pcm=await decodeVoice(model,tokens);
      clips.push({samples:shortenSilence(finishSpeech(pcm)),gap});
      gap=125;
    }
    gap=/[.!?।。！？؟…]$/u.test(part.text) ? 180 : 55;
  }
  if (!clips.length) throw new Error('empty_speech_audio');
  return encodeWav(joinSpeech(clips));
}

export async function synthesizeSpeech(value,language = speechLanguage(value),signal,live = false) {
  signal?.throwIfAborted();
  if (!speechAvailable(language)) throw new Error('voice_unavailable');
  const text = String(value ?? '').trim();
  if (!text) throw new Error('empty_speech_text');
  const key = createHash('sha256').update(language + '\0' + text).digest('hex');
  const cached = recall(key);
  if (cached) return cached;
  // A stop followed by play may reconnect while inference is still running.
  // Join that job without consuming another slot in the bounded CPU queue.
  const existing = pending.get(key);
  if (existing) {
    existing.listeners.add(signal);
    return existing.run;
  }
  if (pending.size >= 3) {
    if (!live) throw Object.assign(new Error('voice_busy'), { code:'voice_busy' });
    // Keep the CPU queue bounded. A live turn waits for the oldest job
    // before checking the cache, cancellation and available slots again.
    await pending.values().next().value.run.catch(()=>{});
    return synthesizeSpeech(text,language,signal,live);
  }
  // Aborted preloads should not keep the CPU busy after switching messages.
  // A shared job is still needed if even one of its listeners is connected.
  const listeners = new Set([signal]);
  const checkActive = () => {
    for (const listener of listeners) if (!listener?.aborted) return;
    throw new DOMException('Cancelled','AbortError');
  };
  const run = tail.then(async () => {
    const wav = await synthesize(text,language,checkActive);
    remember(key, wav);
    return wav;
  }).finally(() => pending.delete(key));
  pending.set(key,{run,listeners});
  tail = run.then(() => {}, () => {});
  return run;
}
