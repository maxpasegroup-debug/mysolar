// Exercise the same private Node → Python bridge as the API, without a database.
import {execFileSync} from 'node:child_process';
import {accessSync, constants} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {Brain} from '../server/sia/brain.js';
import {brainRequest} from '../server/sia/ummukulsu.js';

if (process.env.UMMUKULSU_LOCAL_LLM !== 'true') throw new Error('Local inference is disabled.');
for (const name of ['model.npz', 'solar-adapter.npz', 'solar-policy.npz']) {
  accessSync(new URL('../brain/' + name, import.meta.url), constants.R_OK);
}
execFileSync(process.env.UMMUKULSU_PYTHON || 'python3', ['-B', '-c', [
  'import pypdf, defusedxml',
  'from brain.prepare import WEIGHTS',
  'from brain.solar_math import policy',
  'with WEIGHTS.open("rb") as checkpoint:',
  '    if checkpoint.read(4) != b"GGUF": raise RuntimeError("Invalid model checkpoint")',
  'if policy() is None: raise RuntimeError("Invalid solar policy")'
].join('\n')], {cwd: new URL('../', import.meta.url), stdio: 'inherit', timeout: 30000});

const worker = new Brain();
try {
  worker.start();
  const deadline = Date.now() + 120000;
  while (worker.pid && !worker.writerReady && Date.now() < deadline) await delay(200);
  if (!worker.writerReady || !worker.solarAdapterReady) {
    throw new Error('Ummukulsu failed to load the local model and solar adapter.');
  }
  const request = brainRequest({prompt: 'Who are you?', chat: {intent: 'identity', voiceLanguage: 'en'}});
  const result = await worker.respond(JSON.stringify(request), 30000);
  if (typeof result.answer !== 'string' || !result.answer.trim()) {
    throw new Error('Ummukulsu did not generate an answer.');
  }
  console.log('Ummukulsu build check passed. Local inference and solar weights verified.');
} finally {
  worker.close();
}
