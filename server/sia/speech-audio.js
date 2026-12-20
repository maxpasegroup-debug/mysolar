// Vocos uses a 1024-point periodic Hann window with 75% overlap.
// Keep the FFT local so no external executable or browser audio API is needed.
const SIZE = 1024;
const HOP = 256;
const BINS = SIZE / 2 + 1;
const phase = i => 2 * Math.PI * i / SIZE;
const cosine = Float64Array.from({length:SIZE}, (_, i) => Math.cos(phase(i)));
const sine = Float64Array.from({length:SIZE}, (_, i) => Math.sin(phase(i)));
const hann = cosine.map(x => (1 - x) / 2);
const reversed = Uint16Array.from({length:SIZE}, (_, i) => {
  let result = 0;
  for (let n = SIZE; n > 1; n >>= 1, i >>= 1) result = (result << 1) | (i & 1);
  return result;
});

function inverseFFT(real, imag) {
  for (let i = 0; i < SIZE; i++) {
    const j = reversed[i];
    if (j <= i) continue;
    const r = real[i], v = imag[i];
    real[i] = real[j]; imag[i] = imag[j];
    real[j] = r; imag[j] = v;
  }
  for (let half = 1; half < SIZE; half *= 2) {
    const step = SIZE / (2 * half);
    for (let base = 0; base < SIZE; base += 2 * half) {
      for (let i = base, k = 0; i < base + half; i++, k += step) {
        const j = i + half;
        const c = cosine[k], s = sine[k];
        const r = c * real[j] - s * imag[j];
        const v = s * real[j] + c * imag[j];
        real[j] = real[i] - r; imag[j] = imag[i] - v;
        real[i] += r; imag[i] += v;
      }
    }
  }
}

// Vocos returns real and imaginary half-spectra, not waveform samples.
export function synthesizeFrames(real, imag, frames) {
  if (frames < 2 || real.length !== BINS * frames || imag.length !== real.length)
    throw new Error('invalid_speech_spectrum');
  const length = (frames - 1) * HOP;
  const signal = new Float64Array(length + SIZE);
  const weights = new Float64Array(length + SIZE);
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  for (let frame = 0; frame < frames; frame++) {
    for (let k = 0; k < BINS; k++) {
      const at = k * frames + frame;
      re[k] = real[at];
      im[k] = k && k < BINS - 1 ? imag[at] : 0;
      if (k && k < BINS - 1) {
        re[SIZE - k] = re[k];
        im[SIZE - k] = -im[k];
      }
    }
    inverseFFT(re,im);
    for (let i = 0, offset = frame * HOP; i < SIZE; i++, offset++) {
      signal[offset] += re[i] * hann[i];
      weights[offset] += hann[i] * hann[i];
    }
  }
  // Remove the half-window of centered padding at each end.
  const result = new Float32Array(length);
  for (let i = 0, j = SIZE / 2; i < length; i++, j++)
    result[i] = signal[j] / (SIZE * weights[j]);
  return result;
}

// Windowed sinc with polyphase kernels for the fixed 24 kHz / 22.05 kHz
// conversion. Linear interpolation adds audible images to sibilants.
const kernels = new Map();
export function resample(samples, from, to) {
  if (from === to) return samples;
  const gcd = (a,b) => b ? gcd(b,a % b) : a;
  const phases = to / gcd(from,to);
  const radius = 24;
  const key = from + '/' + to;
  if (!kernels.has(key)) {
    const cutoff = Math.min(1, to / from) * 0.945;
    const bank = Array.from({length:phases}, (_, index) => {
      const weights = new Float64Array(2 * radius);
      let total = 0;
      for (let k = 0; k < weights.length; k++) {
        const d = k - radius + 1 - index / phases;
        const window = 0.5 + 0.5 * Math.cos(Math.PI * d / radius);
        const sinc = d === 0 ? cutoff : Math.sin(Math.PI * cutoff * d) / (Math.PI * d);
        total += weights[k] = sinc * window;
      }
      return weights.map(x => x / total);
    });
    kernels.set(key,bank);
  }
  const bank = kernels.get(key);
  const output = new Float32Array(Math.round(samples.length * to / from));
  for (let i = 0; i < output.length; i++) {
    const position = i * from;
    const start = Math.floor(position / to) - radius + 1;
    const weights = bank[Math.round((position % to) * phases / to)];
    let sum = 0;
    const end = Math.min(weights.length,samples.length - start);
    for (let j = Math.max(0,-start); j < end; j++) sum += samples[start+j] * weights[j];
    output[i] = sum;
  }
  return output;
}

// Remove low-frequency rumble and soften very quiet background noise without
// hard-gating consonants. Smooth both ends to avoid clicks between clips.
export function finishSpeech(samples) {
  const length = samples.length;
  const output = new Float32Array(length);
  // Second-order Butterworth high-pass at 85 Hz for 24 kHz PCM.
  const k = Math.tan(Math.PI * 85 / 24000);
  const a = 1 / (1 + Math.SQRT2 * k + k * k);
  const b = 2 * (k * k - 1) * a, c = (1 - Math.SQRT2 * k + k * k) * a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, power = 0, peak = 0;
  for (let i = 0; i < length; i++) {
    const x = samples[i];
    const y = a * (x - 2*x1 + x2) - b*y1 - c*y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    power += y * y;
    peak = Math.max(peak,Math.abs(y));
    output[i] = y;
  }
  if (!Number.isFinite(power) || peak < 0.0001) throw new Error('empty_speech_audio');
  const gain = Math.min(0.93 / peak,0.115 / Math.sqrt(power / length),2);
  let envelope = 0;
  for (let i = 0; i < length; i++) {
    const amplitude = Math.abs(output[i]);
    envelope += (amplitude - envelope) * (amplitude > envelope ? 0.025 : 0.001);
    const softGain = 0.35 + 0.65 * Math.min(1,envelope / 0.005);
    const fade = Math.min(1,i / 96,(length-i-1) / 168);
    output[i] *= gain * softGain * fade;
  }
  return output;
}

// Keep ordinary phrase breaks intact. A model can occasionally append seconds
// of silence or pause mid-utterance even though the whole WAV is ready.
export function shortenSilence(samples) {
  const frame = 240; // 10 ms at 24 kHz
  const quiet = 0.004 ** 2;
  const pieces = [];
  let start = -1, cursor = 0;
  for (let i = 0; i < samples.length + frame; i += frame) {
    const end = Math.min(i+frame,samples.length);
    let power = 0;
    for (let j = i; j < end; j++) power += samples[j] ** 2;
    if (i < samples.length && power < quiet * (end-i)) {
      if (start === -1) start = i;
      continue;
    }
    if (start === -1) continue;
    const stop = Math.min(i,samples.length);
    const gap = stop - start;
    if (start === 0 && stop < samples.length && gap > 16*frame) {
      cursor = stop - 6*frame;
    } else if (start > 0 && stop === samples.length && gap > 23*frame) {
      pieces.push(samples.subarray(cursor,start + 10*frame));
      cursor = stop;
    } else if (start > 0 && stop < samples.length && gap >= 100*frame) {
      const side = 20*frame;
      pieces.push(samples.subarray(cursor,start + side));
      cursor = stop - side;
    }
    start = -1;
  }
  if (!cursor) return samples;
  if (cursor < samples.length) pieces.push(samples.subarray(cursor));
  const result = new Float32Array(pieces.reduce((size,piece)=>size+piece.length,0));
  let offset = 0;
  for (const piece of pieces) {
    result.set(piece,offset);
    const fade = Math.min(120,Math.floor(piece.length/2));
    for (let i = 0; i < fade; i++) {
      result[offset+i] *= i / fade;
      result[offset+piece.length-1-i] *= i / fade;
    }
    offset += piece.length;
  }
  return result;
}

// Adjacent clips already include the decoder's silence. Keep a short guard
// around soft consonants and add only the remaining pause, in milliseconds.
export function joinSpeech(clips) {
  if (clips.length===1) return clips[0].samples;
  const frame=120; // 5 ms of 24 kHz PCM
  function quietEdge(samples,step) {
    let quiet=0;
    const start=step===1?0:samples.length-1;
    while (quiet+frame<samples.length) {
      let power=0;
      for (let i=0;i<frame;i++) power+=samples[start+step*(quiet+i)]**2;
      if (power>=frame*0.003**2) break;
      quiet+=frame;
    }
    return quiet;
  }
  let length=0;
  const sections=clips.map(({samples,gap},i)=>{
    const head=i ? Math.max(0,quietEdge(samples,1)-4*frame) : 0;
    const tail=i<clips.length-1 ? Math.max(0,quietEdge(samples,-1)-5*frame) : 0;
    const part=samples.subarray(head,samples.length-tail);
    if (i) length+=Math.max(0,gap-45)*24;
    const offset=length;
    length+=part.length;
    return {part,offset};
  });
  const pcm=new Float32Array(length);
  for (const {part,offset} of sections) {
    pcm.set(part,offset);
    const fade=Math.min(frame,Math.floor(part.length/2));
    for (let j=0;j<fade;j++) {
      pcm[offset+j]*=j/fade;
      pcm[offset+part.length-1-j]*=j/fade;
    }
  }
  return pcm;
}
