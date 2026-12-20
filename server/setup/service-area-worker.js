import {Worker,parentPort,workerData} from 'node:worker_threads';
import {HttpError,badInput} from '../errors.js';
import {serviceAreas} from './service-areas.js';

// Large circles can include hundreds of thousands of points. Run the
// synchronous SQLite search off the HTTP thread, sharing one read-only index.
if(workerData==='service-areas'){
  parentPort.on('message',input=>{
    try{parentPort.postMessage({result:serviceAreas(input)});}
    catch(error){
      parentPort.postMessage(error.status===400?{invalid:error.message}:{failed:true});
    }
  });
}

const unavailable=()=>new HttpError(503,'AREA_SEARCH_UNAVAILABLE','Area search is unavailable. Enter areas manually or try again.');
let worker;
const pending=[];
function start(){
  const thread=new Worker(new URL(import.meta.url),{workerData:'service-areas'});
  // One synchronous handler replies in request order.
  thread.on('message',({result,invalid,failed})=>{
    const {resolve,reject}=pending.shift();
    if(!pending.length)thread.unref();
    if(invalid)reject(badInput(invalid));
    else if(failed)reject(unavailable());
    else resolve(result);
  });
  function stop(){
    if(worker!==thread)return;
    worker=null;
    for(const job of pending.splice(0))job.reject(unavailable());
  }
  thread.on('error',stop);
  thread.on('exit',stop);
  return thread;
}

export async function searchServiceAreas(input){
  if(pending.length>=32)throw unavailable();
  worker??=start();
  worker.ref();
  worker.postMessage(input);
  return new Promise((resolve,reject)=>pending.push({resolve,reject}));
}
