import {sharedBrain} from '../../server/sia/brain.js';

// Exercise the HTTP, permissions and persistence paths without loading model
// weights in UI-only tests. Live inference has its own integration suite.
export function mockChatModel(t,reply=()=> 'The workspace is ready for review.') {
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',SIA_REQUESTS_PER_MINUTE:'30',
    SIA_VOICE_ENABLED:'false',UMMUKULSU_LOCAL_LLM:'true'});
  t.mock.getter(sharedBrain,'writerReady',()=>true);
  const greetings=[];
  t.mock.method(sharedBrain,'respond',async raw=>{
    const request=JSON.parse(raw);
    if (request.welcome===true) {
      const answer='Hello from '+['Mercury','Venus','Mars'][greetings.length%3]+'.';
      greetings.push(answer);
      return {answer,factIds:[],questionIds:[]};
    }
    const result=await reply(request);
    return typeof result==='string'?{answer:result,factIds:[],questionIds:[]}:result;
  });
  return greetings;
}
