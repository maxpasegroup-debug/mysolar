import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {pool} from './db/pool.js';
import {mailTick} from './mail-queue.js';
import {maintainAuthChallenges} from './auth/maintenance.js';

// Both entry points share the same queue leases, retry rules and cleanup schedule.
export async function runMailWorker({signal,once=false,quiet=false}){
 let lastCleanupAttempt=0;
 while(!signal.aborted){
  if(Date.now()-lastCleanupAttempt>=300000){
   lastCleanupAttempt=Date.now();
   try{
    const result=await maintainAuthChallenges();
    if(!quiet)console.log(JSON.stringify({event:'auth_cleanup',...result}));
   }catch{
    console.error(JSON.stringify({event:'auth_cleanup_failed'}));
    if(once)process.exitCode=1;
   }
  }
  if(signal.aborted)break;
  let state;
  try{
   const result=await mailTick();
   state=result.state;
   if(!quiet||state!=='idle')console.log(JSON.stringify({event:'mail_worker',...result}));
  }catch{
   console.error(JSON.stringify({event:'mail_worker_failed'}));
   if(once)process.exitCode=1;
  }
  if(once||signal.aborted)break;
  // Drain ready jobs immediately. Poll an empty queue without overlapping sends.
  if(state==='accepted')continue;
  try{await delay(quiet?2000:5000,undefined,{signal});}
  catch(error){if(!signal.aborted)throw error;}
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const controller=new AbortController();
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>controller.abort());
 try{await runMailWorker({signal:controller.signal,once:process.argv.includes('--once')});}
 finally{await pool.end();}
}
