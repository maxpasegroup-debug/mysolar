import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';

const cache=fileURLToPath(new URL('../../.voice-cache/whisper/',import.meta.url));
const script=fileURLToPath(new URL('../scripts/whisper.py',import.meta.url));
const python=process.env.SIA_WHISPER_PYTHON || join(cache,'venv/bin/python');
const model=process.env.SIA_WHISPER_MODEL_DIR || join(cache,'model');

export function whisperAvailable() {
  return process.env.SIA_WHISPER_ENABLED!=='false' &&
    (process.env.NODE_ENV!=='test' || process.env.SIA_WHISPER_ENABLED==='true') &&
    existsSync(python) && existsSync(script) &&
    ['model.bin','tokenizer.json','config.json'].every(file=>existsSync(join(model,file)));
}

// One CPU worker per server. Only one request owns its output at a time.
// Discard the whole worker on interruption so a late transcript can never
// be delivered to a different caller.
let worker, idle;
let tail=Promise.resolve();
function start() {
  const child=spawn(python,['-I','-u',script,model],{
    stdio:['pipe','pipe','ignore'],
    env:{PATH:process.env.PATH,HOME:process.env.HOME,HF_HUB_OFFLINE:'1',OPENBLAS_NUM_THREADS:'1'}
  });
  const lines=createInterface({input:child.stdout});
  function stop() {
    if (worker?.child===child) worker=null;
    child.kill();
    lines.close();
  }
  child.once('error',stop);
  child.once('exit',stop);
  child.stdin.on('error',stop);
  return {child,lines,stop};
}

function warm() {
  if (worker || !whisperAvailable()) return;
  worker=start();
  idle=setTimeout(worker.stop,180000);
  idle.unref();
}

async function recognize(pcm,signal,preference) {
  signal?.throwIfAborted();
  clearTimeout(idle);
  const {child,lines,stop}=worker??=start();
  const timer=setTimeout(stop,25000);
  signal?.addEventListener('abort',stop,{once:true});
  try {
    const result=await new Promise((resolve,reject)=>{
      function closed() {reject(new Error('transcription_stopped'));}
      lines.once('close',closed);
      lines.once('line',line=>{
        lines.off('close',closed);
        resolve(line);
      });
      const prefix=['auto','ml','en'].includes(preference) ? preference+':' : '';
      child.stdin.write(prefix+pcm.toString('base64')+'\n');
    });
    const {text,language}=JSON.parse(result);
    if (typeof text!=='string' || !text.trim() || text.length>4000) throw new Error('invalid_transcript');
    return {text:text.trim(),language};
  } finally {
    signal?.removeEventListener('abort',stop);
    clearTimeout(timer);
    idle=setTimeout(stop,180000);
    idle.unref();
  }
}

export function transcribeLocally(pcm,signal,preference) {
  if (!whisperAvailable()) throw new Error('voice_unavailable');
  const result=tail.then(()=>recognize(pcm,signal,preference));
  tail=result.catch(()=>{});
  return result;
}

// The API uses one local recognizer for manual recordings and hands-free turns.
export const speechInput={available:whisperAvailable,transcribe:transcribeLocally,warm};
