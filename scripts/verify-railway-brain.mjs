// Exercise the same private Node → Python bridge as the API, without a database.
import {execFileSync} from 'node:child_process';
import {accessSync, constants} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {Brain} from '../server/sia/brain.js';
import {brainRequest} from '../server/sia/ummukulsu.js';

if (process.env.UMMUKULSU_LOCAL_LLM !== 'true') throw new Error('Local inference is disabled.');
for (const name of ['model.npz', 'solar-adapter.npz', 'solar-policy.npz', 'solar-knowledge.npz']) {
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
  if (!worker.writerReady || !worker.solarAdapterReady || !worker.solarKnowledgeReady) {
    throw new Error('Ummukulsu failed to load the local model and solar adapter.');
  }
  const request = brainRequest({prompt: 'Who are you?', chat: {intent: 'identity', voiceLanguage: 'en'}});
  const match=await worker.respond(JSON.stringify({
    model:request.model,mode:'solar_knowledge',question:'Who is the father of solar?'
  }),12000);
  if(match.article!=='origins')throw new Error('Solar library lookup failed.');
  const result = await worker.respond(JSON.stringify(request), 30000);
  if (typeof result.answer !== 'string' || !result.answer.trim()) {
    throw new Error('Ummukulsu did not generate an answer.');
  }
  const {translation} = await worker.respond(JSON.stringify({
    model:request.model, mode:'translate', code:'ml', language:'Malayalam',
    text:'You have completed 3 out of 7 company setup steps. [1]'
  }), 25000);
  if (!/\p{Script=Malayalam}{3,}/u.test(translation) ||
      translation.match(/\d+/g)?.join('|') !== '3|7|1' || !translation.includes('[1]')) {
    throw new Error('The local Malayalam translation check failed.');
  }
  console.log('Ummukulsu build check passed. Local inference, solar weights and Malayalam translation verified.');
} finally {
  worker.close();
}
