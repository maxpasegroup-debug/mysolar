import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, statSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import manifest from './speech-models.json' with { type:'json' };
import { CHAT_LANGUAGES } from '../../shared/chat-languages.js';

const root = fileURLToPath(new URL('../../',import.meta.url));
export const indicLanguages = Object.freeze(Object.keys(manifest).filter(code => manifest[code].directory.startsWith('indic-tiny/') && code !== 'vocoder'));
// Language identifiers supported by the pinned eSpeak NG pronunciation data.
// English and the eleven local neural voices take precedence over these.
const other = 'af am an ar az ba be bg bs ca cs cv cy da de el eo es et eu fa fi fo fr ga gd gn haw he hr ht hu hy ia id io is it ja ka kk kl ko kok ku ky la lb lt lv mi mk ms mt my nb ne nl no om pl pt qu ro ru sd shn si sk sl sq sr sv sw th ti tk tn tr tt ug uk ur uz vi yue zh'.split(' ');
const regional = {'zh-Hant':'zh','pt-BR':'pt-br','fr-CA':'fr',gom:'kok',arz:'ar'};
export const pronunciationCodes = Object.freeze({...Object.fromEntries(other.map(c => [c,c])),...regional});
export const multilingualLanguages = Object.freeze('en ar bg cs da de el es et fi fr hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi'.split(' '));
export const speechLanguages = Object.freeze(CHAT_LANGUAGES.map(item => item.code));
export const directLanguages = Object.freeze(['en',...indicLanguages,...Object.keys(pronunciationCodes)]);

export function speechModelDir(group = 'en') {
  if (!Object.hasOwn(manifest,group)) throw new Error('unsupported_voice');
  const override = process.env.SIA_VOICE_MODEL_DIR;
  const relative = manifest[group].directory;
  return path.resolve(root,override || '.voice-cache',relative || (override ? '.' : 'chatterbox-turbo-onnx'));
}

function groupsFor(language) {
  if (!speechLanguages.includes(language)) throw new Error('unsupported_voice');
  if (multilingualLanguages.includes(language) || ['fr-CA','pt-BR','arz'].includes(language))
    return ['en','multilingual'];
  if (indicLanguages.includes(language)) return ['en','vocoder',language];
  return ['en'];
}

export function speechModelReady(language = 'en') {
  try {
    return groupsFor(language).every(group => {
      const dir = speechModelDir(group);
      return manifest[group].files.every(file => statSync(path.join(dir,file.name)).size === file.bytes);
    });
  } catch { return false; }
}

const verified = new Map();
const inFlight = new Map();

async function isValid(target,file) {
  const info = await stat(target).catch(() => null);
  if (info?.size !== file.bytes) return false;
  const stamp = [info.ino,info.mtimeMs,info.ctimeMs,file.sha256].join('/');
  if (verified.get(target) === stamp) return true;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(target)) hash.update(chunk);
  if (hash.digest('hex') !== file.sha256) return false;
  verified.set(target,stamp);
  return true;
}

async function verifyOrInstall(model,file,target,install) {
  if (await isValid(target,file)) return;
  if (!install || process.env.SIA_VOICE_DOWNLOAD === 'false') throw new Error('voice_model_missing');
  await mkdir(path.dirname(target),{recursive:true});
  const headers = process.env.HF_TOKEN ? {Authorization:'Bearer ' + process.env.HF_TOKEN} : {};
  const url = 'https://huggingface.co/' + model.repo + '/resolve/' + model.revision + '/' + file.remote;
  const response = await fetch(url,{headers,signal:AbortSignal.timeout(300000)});
  if (!response.ok || !response.body) throw new Error('voice_model_download_failed');
  const temporary = target + '.part-' + randomUUID();
  try {
    const hash = createHash('sha256');
    let received = 0;
    await pipeline(Readable.fromWeb(response.body),async function* (stream) {
      for await (const chunk of stream) {
        received += chunk.length;
        if (received > file.bytes) throw new Error('voice_model_download_too_large');
        hash.update(chunk);
        yield chunk;
      }
    },createWriteStream(temporary,{flags:'wx'}));
    if (received !== file.bytes || hash.digest('hex') !== file.sha256)
      throw new Error('voice_model_download_invalid');
    await rename(temporary,target);
  } finally {
    await rm(temporary,{force:true}).catch(() => {});
  }
}

// Only the pinned manifest decides which files can be fetched. A language code
// from a request is never interpolated into a URL or a file path.
export async function ensureSpeechModel(language = 'en', {install=false}={}) {
  for (const group of groupsFor(language)) {
    const dir = speechModelDir(group);
    const model = manifest[group];
    for (const file of model.files) {
      const target = path.join(dir,file.name);
      if (!inFlight.has(target)) {
        inFlight.set(target,verifyOrInstall(model,file,target,install).finally(() => inFlight.delete(target)));
      }
      await inFlight.get(target);
    }
  }
}
