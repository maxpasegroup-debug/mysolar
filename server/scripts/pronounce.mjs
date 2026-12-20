// Standalone eSpeak NG pronunciation helper. It receives plain text over stdin
// and writes raw 22.05 kHz mono samples. It never receives reference audio.
import createEngine from '@echogarden/espeak-ng-emscripten';

const language = process.argv[2];
let text = '';
process.stdin.setEncoding('utf8');
for await (const part of process.stdin) {
  text += part;
  if (text.length > 1024) throw new Error('input_too_long');
}
text = text.replace(/[\[\]<>]/gu,' ').trim();
if (!text) throw new Error('empty_speech_text');
const engine = await createEngine({print(){},printErr(){}});
const worker = new engine.eSpeakNGWorker();
if (worker.get_samplerate() !== 22050 || worker.set_voice('',language) !== 0)
  throw new Error('unsupported_voice');
worker.set_rate(154);
worker.set_pitch(76);
let count = 0;
worker.synthesize(text,samples => {
  count += samples.length;
  if (count > 22050 * 60) return 1;
  if (samples.length) process.stdout.write(Buffer.from(samples.buffer,samples.byteOffset,samples.byteLength));
  return 0;
});
if (!count || count > 22050 * 60) throw new Error('invalid_speech_duration');
