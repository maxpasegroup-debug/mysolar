// Indic Tiny TTS (Matcha + Vocos) supplies pronunciation and timing.
// The caller converts this intermediate waveform to the MY SOLAR reference.
// Model provenance and notices are in docs/VOICE_MODELS.md.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { speechModelDir } from './speech-models.js';
import { synthesizeFrames } from './speech-audio.js';

const languages = new Map();
let vocoder;
const sessionOptions = {intraOpNumThreads:3,interOpNumThreads:1,graphOptimizationLevel:'all'};
async function load(ort,code,name) {
  return ort.InferenceSession.create(path.join(speechModelDir(code),name + '.onnx'),sessionOptions);
}

// Called only from the serial inference queue. Keep one shared vocoder and at
// most two pronunciation models resident even when the picker changes often.
export async function prepareIndic(ort,code) {
  const cached = languages.get(code);
  if (cached) {
    languages.delete(code);
    languages.set(code,cached);
    return cached;
  }
  if (languages.size >= 2) {
    const [oldest,item] = languages.entries().next().value;
    languages.delete(oldest);
    await Promise.all([item.encoder.release(),item.flow.release()]);
  }
  const dir = speechModelDir(code);
  const config = JSON.parse(await readFile(path.join(dir,'config.json'),'utf8'));
  const vocab = new Map(config.vocab.symbols.map((value,index) => [value.slice(2),index]));
  const lexicon = new Map();
  const entries = gunzipSync(await readFile(path.join(dir,'lexicon.tsv.gz')),{maxOutputLength:4*1024*1024});
  for (const row of entries.toString('utf8').split('\n')) {
    const [key,value] = row.split('\t');
    if (key && value && !key.startsWith('#')) lexicon.set(key,value);
  }
  vocoder ??= await load(ort,'vocoder','vocoder');
  const encoder = await load(ort,code,'text_encoder');
  try {
    const flow = await load(ort,code,'flow_decoder');
    const model = {ort,encoder,flow,vocoder,config,vocab,lexicon,code};
    languages.set(code,model);
    return model;
  } catch (error) {
    await encoder.release();
    throw error;
  }
}

// The flow decoder starts from Gaussian noise. Seeding the sequence makes
// repeated synthesis consistent across cache evictions and server restarts.
export function initialNoise(size,temperature) {
  let seed = 0x25e42f89;
  const uniform = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) + 0.5) / 4294967296;
  };
  const values = new Float32Array(size);
  for (let i = 0; i < size; i += 2) {
    const scale = temperature * Math.sqrt(-2 * Math.log(uniform()));
    const angle = 2 * Math.PI * uniform();
    values[i] = scale * Math.cos(angle);
    values[i+1] = scale * Math.sin(angle);
  }
  return values;
}

function alignTokens(features,logDurations,speed) {
  const [,channels,n] = features.dims;
  let sum = 0;
  const boundaries = logDurations.map(log => {
    sum += Math.fround(Math.ceil(Math.fround(Math.exp(log))) * speed);
    return sum;
  });
  const frames = Math.trunc(Math.fround(sum));
  if (!Number.isFinite(frames) || frames < 2 || frames > 3000)
    throw new Error('invalid_speech_duration');
  const padded = frames + (frames % 2);
  const mu = new Float32Array(channels * padded);
  const mask = new Float32Array(padded).fill(1,0,frames);
  for (let t = 0, token = 0; t < frames; t++) {
    while (token < n - 1 && boundaries[token] <= t) token++;
    for (let c = 0; c < channels; c++) mu[c*padded+t] = features.data[c*n+token];
  }
  return {mu,mask,padded,frames,channels};
}

export async function indicPronunciation(model,text) {
  const {ort,encoder,flow,vocoder,config,vocab} = model;
  const speaker = config.voices.female;
  const {synthesis,ids} = config;
  const tokens = [0n];
  for (const ch of text) {
    const id = vocab.get(ch);
    if (id >= 2) tokens.push(BigInt(id),0n);
  }
  if (tokens.length < 3 || tokens.length > 2048) throw new Error('invalid_speech_text');
  const int = value => new ort.Tensor('int64',BigInt64Array.of(BigInt(value)),[1]);
  const float = (data,dims) => new ort.Tensor('float32',data,dims);
  const {mu_x,logw,cond} = await encoder.run({
    tokens:new ort.Tensor('int64',BigInt64Array.from(tokens),[1,tokens.length]),
    token_lengths:int(tokens.length),language:int(ids.language),speaker:int(ids.speakers[speaker]),
    style:int(ids.styles[synthesis.style])
  });
  // Give Malayalam clusters a little more time before the 25 Hz voice
  // tokenizer. Stretch predicted phone durations, keeping the original pitch.
  const malayalam = model.code === 'ml';
  const lengthScale = Math.fround((synthesis.length_scale[speaker] ?? 1) * (malayalam ? 1.05 : 1));
  const {mu,mask,padded,frames,channels} = alignTokens(mu_x,logw.data,lengthScale);
  const shape = [1,channels,padded];
  const x = initialNoise(mu.length,synthesis.temperature);
  const inputs = {x:float(x,shape),mu:float(mu,shape),mask:float(mask,[1,1,padded]),cond};
  const steps = malayalam ? Math.max(6,synthesis.n_timesteps) : synthesis.n_timesteps;
  for (let step = 0; step < steps; step++) {
    const {v} = await flow.run({...inputs,t:float(Float32Array.of(step / steps),[1])});
    for (let i = 0; i < x.length; i++) x[i] += v.data[i] / steps;
  }
  const [mean,std] = config.mel_stats;
  const mel = new Float32Array(channels * frames);
  for (let c = 0; c < channels; c++) {
    for (let t = 0; t < frames; t++) mel[c*frames+t] = x[c*padded+t] * std + mean;
  }
  const {real,imag} = await vocoder.run({mel:float(mel,[1,channels,frames])});
  return synthesizeFrames(real.data,imag.data,frames);
}
