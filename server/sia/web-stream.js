import {HttpError} from '../errors.js';

// Only search requests opt into a stream. All other clients keep receiving
// the usual JSON response, including early authorization and input errors.
export function searchStream(req,res) {
  const stream=req.get('Accept')==='application/x-ndjson';
  const controller=new AbortController();
  const write=frame=>{
    if(!res.destroyed && !res.writableEnded)res.write(JSON.stringify(frame)+'\n');
  };
  res.once('close',()=>{if(!res.writableEnded)controller.abort();});
  if(res.destroyed)controller.abort();
  if(stream)res.set({
    'Content-Type':'application/x-ndjson; charset=utf-8',
    'Cache-Control':'private, no-store, no-transform',
    'X-Accel-Buffering':'no'
  });
  return {
    signal:controller.signal,
    progress(stage,count){
      if(stream)write({type:'progress',stage,count});
    },
    finish(data){
      if(!stream)return res.json(data);
      write({type:'result',data});
      res.end();
    },
    fail(error){
      // HTTP status is already committed. Keep failure frames terminal and
      // never serialize an upstream exception, URL, stack or response body.
      const {status,code,message}=error instanceof HttpError ? error :
        new HttpError(503,'WEB_UNAVAILABLE','Web search is unavailable right now. Please try again.');
      write({type:'error',status,error:{code,message}});
      res.end();
    }
  };
}
