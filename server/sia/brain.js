// One private, long-lived child per API process. No network listener or API key.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {brainModel} from './ummukulsu.js';

const root = fileURLToPath(new URL('../../',import.meta.url));
const runtime = fileURLToPath(new URL('../../.brain-cache/python',import.meta.url));
// A translation may contain 12,000 three-byte Malayalam characters plus JSON.
const maxOutput = 40 * 1024;

export class Brain {
  #child;
  #nextId = 0;
  #pending = new Map();
  #retryAfter = 0;
  #backoff = 1500;
  #ready = false;
  #writerReady = false;
  #solarAdapterReady = false;
  #solarKnowledgeReady = false;
  #closed = false;

  get ready() { return this.#ready; }
  get writerReady() { return this.#writerReady; }
  get solarAdapterReady() { return this.#solarAdapterReady; }
  get solarKnowledgeReady() { return this.#solarKnowledgeReady; }
  get pid() { return this.#child?.pid; }

  start() {
    if (this.#closed || this.#child || Date.now()<this.#retryAfter) return;
    const env=process.env;
    const child=spawn(env.UMMUKULSU_PYTHON || 'python3',['-B','-u','-m','brain'],{
      cwd:root,windowsHide:true,stdio:['pipe','pipe','ignore'],
      // Never pass the application's database, mail, payment or cloud secrets.
      env:{PATH:env.PATH,SYSTEMROOT:env.SYSTEMROOT,LANG:'C.UTF-8',PYTHONUTF8:'1',PYTHONPATH:runtime,
        OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',
        UMMUKULSU_LOCAL_LLM:env.UMMUKULSU_LOCAL_LLM==='true'?'true':'false'}
    });
    this.#child=child;
    const fail=()=>this.#stop(child);
    const startup=setTimeout(fail,30000);
    child.once('close',()=>{clearTimeout(startup);fail();});
    child.once('error',fail);
    child.stdin.on('error',fail);
    child.stdout.on('error',fail);
    let buffered='';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{
      if(this.#child!==child)return;
      buffered+=chunk;
      for(let end;(end=buffered.indexOf('\n'))>=0;){
        const line=buffered.slice(0,end);
        buffered=buffered.slice(end+1);
        if(Buffer.byteLength(line)>maxOutput)return fail();
        let msg;
        try{msg=JSON.parse(line);}catch{return fail();}
        if(!this.#ready){
          if(msg?.ready!==brainModel)return fail();
          this.#ready=true;
          clearTimeout(startup);
          continue;
        }
        if (msg?.writer==='ready' || msg?.writer==='unavailable'){
          this.#writerReady=msg.writer==='ready';
          this.#solarAdapterReady=this.#writerReady && msg.solarAdapter===true;
          this.#solarKnowledgeReady=this.#writerReady && msg.solarKnowledge===true;
          if(this.#solarKnowledgeReady)console.info('Ummukulsu solar library loaded.');
          if(this.#solarAdapterReady)console.info('Ummukulsu solar adapter loaded.');
          if(!this.#writerReady)console.warn('Local language model unavailable. Chat generation is disabled.');
          continue;
        }
        const request=this.#pending.get(msg?.id);
        if(!request)return fail();
        clearTimeout(request.timer);
        this.#pending.delete(msg.id);
        if(request.expired)continue;
        if(msg.error || !msg.result)request.reject(new Error(msg.error==='busy'?'rate_limited':'request_rejected'));
        else {
          this.#backoff=1500;
          request.resolve(msg.result);
        }
      }
      if(Buffer.byteLength(buffered)>maxOutput)fail();
    });
  }

  async respond(body,timeout=12000) {
    if(typeof body!=='string' || /[\r\n]/.test(body) || !Number.isSafeInteger(timeout) || timeout<1 || timeout>30000)
      throw new Error('request_rejected');
    if(Buffer.byteLength(body)>65536)throw new Error('provider_input_limit');
    if(this.#pending.size>=16)throw new Error('rate_limited');
    this.start();
    const child=this.#child;
    if(!child)throw new Error('service_error');
    const id=++this.#nextId;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        // A slow turn must not cancel another caller's reply or unload the writer.
        // Keep its ID inside the 16-turn bound until the late reply or watchdog.
        const watchdog=setTimeout(()=>this.#stop(child),Math.max(5000,30000-timeout));
        this.#pending.set(id,{expired:true,timer:watchdog});
        reject(new DOMException('Inference deadline exceeded','TimeoutError'));
      },timeout);
      this.#pending.set(id,{resolve,reject,timer});
      child.stdin.write('{"id":'+id+',"timeout":'+timeout+',"data":'+body+'}\n');
    });
  }

  #stop(child) {
    if(!child || child!==this.#child)return;
    this.#child=undefined;
    this.#ready=false;
    this.#writerReady=false;
    this.#solarAdapterReady=false;
    this.#solarKnowledgeReady=false;
    this.#retryAfter=Date.now()+this.#backoff;
    this.#backoff=Math.min(30000,this.#backoff*2);
    if(!this.#closed)console.warn('Ummukulsu helper stopped. The next request can restart it.');
    if(child.exitCode===null && child.signalCode===null)child.kill('SIGKILL');
    for(const request of this.#pending.values()){
      clearTimeout(request.timer);
      if(!request.expired)request.reject(new Error('service_error'));
    }
    this.#pending.clear();
  }

  close() {
    this.#closed=true;
    this.#stop(this.#child);
  }
}

export const sharedBrain=new Brain();
