// Supertonic 3 supplies a pronunciation track. As with Indic Tiny, the final
// waveform is always produced by the reference-conditioned speech decoder.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { initialNoise } from './indic-speech.js';
import { resample } from './speech-audio.js';
import { speechModelDir } from './speech-models.js';

let loaded;
async function load(ort) {
  const dir = speechModelDir('multilingual');
  const json = async file => JSON.parse(await readFile(path.join(dir,file + '.json'),'utf8'));
  const [index,config,style] = await Promise.all([json('unicode_indexer'),json('tts'),json('F1')]);
  const sessions = {};
  const options = {intraOpNumThreads:3,interOpNumThreads:1,graphOptimizationLevel:'all'};
  try {
    for (const name of ['duration_predictor','text_encoder','vector_estimator','vocoder']) {
      sessions[name] = await ort.InferenceSession.create(path.join(dir,name + '.onnx'),options);
    }
    const tensor = ({data,dims}) => new ort.Tensor('float32',Float32Array.from(data.flat(2)),dims);
    return {
      ...sessions,index,config,
      style_dp:tensor(style.style_dp),style_ttl:tensor(style.style_ttl)
    };
  } catch (error) {
    await Promise.allSettled(Object.values(sessions).map(s => s.release()));
    throw error;
  }
}

export async function multilingualPronunciation(ort,code,value) {
  loaded ??= await load(ort);
  const {duration_predictor,text_encoder,vector_estimator,vocoder,index,config,style_dp,style_ttl} = loaded;
  let text = value.normalize('NFKD').replace(/[<>]/gu,' ').replace(/[–—]/gu,', ')
    .replace(/[“”]/gu,'"').replace(/[‘’]/gu,"'").replace(/\s+/gu,' ').trim();
  if (!/[.!?。！？؟]$/u.test(text)) text += '.';
  const tagged = '<' + code + '>' + text + '</' + code + '>';
  const tokens = Array.from(tagged,ch => index[ch.codePointAt(0)]).filter(id => id >= 0);
  const float = (values,dims) => new ort.Tensor('float32',values,dims);
  const scalar = n => float(Float32Array.of(n),[1]);
  const mask = n => float(new Float32Array(n).fill(1),[1,1,n]);
  const text_ids = new ort.Tensor('int64',BigInt64Array.from(tokens,BigInt),[1,tokens.length]);
  const text_mask = mask(tokens.length);
  const {duration} = await duration_predictor.run({text_ids,text_mask,style_dp});
  // Give the English guide a little more time for short words, particularly
  // the lead-in to the recorded name. This changes timing before synthesis.
  const seconds = duration.data[0] * (code==='en' ? 1.09 : 1);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 40) throw new Error('invalid_speech_duration');
  const {text_emb} = await text_encoder.run({text_ids,text_mask,style_ttl});
  const {sample_rate,base_chunk_size} = config.ae;
  const {chunk_compress_factor,latent_dim} = config.ttl;
  const length = Math.floor(sample_rate * seconds);
  const frames = Math.ceil(length / (base_chunk_size * chunk_compress_factor));
  const channels = latent_dim * chunk_compress_factor;
  const steps = 5;
  const context = {text_emb,style_ttl,text_mask,latent_mask:mask(frames),total_step:scalar(steps)};
  let latent = float(initialNoise(frames*channels,1),[1,channels,frames]);
  for (let step = 0; step < steps; step++) {
    const result = await vector_estimator.run({...context,noisy_latent:latent,current_step:scalar(step)});
    latent = result.denoised_latent;
  }
  const {wav_tts} = await vocoder.run({latent});
  return resample(wav_tts.data.subarray(0,length),sample_rate,24000);
}
