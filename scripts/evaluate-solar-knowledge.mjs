// Run withheld questions through the private worker and API-side guards.
// No HTTP requests, company records, application credentials or model updates.
import {readFileSync} from 'node:fs';
import {sharedBrain} from '../server/sia/brain.js';
import {solarKnowledge} from '../server/sia/solar-knowledge.js';
import {brainModel} from '../server/sia/ummukulsu.js';

const read=file=>readFileSync(new URL('../brain/data/'+file,import.meta.url),'utf8');
const {articles}=JSON.parse(read('solar-library.json'));
const config={adapter:'ummukulsu',model:brainModel,timeout:25000};
const counts={correct:0,deferred:0,wrong:0,outsideDeferred:0,falseMatches:0};
const audit=process.argv.includes('--audit');
const rows=read(audit?'solar-library-audit.tsv':'solar-library-test.tsv').trim().split('\n');
process.env.UMMUKULSU_LOCAL_LLM='true';
try{
  for(const line of rows){
    const [expected,question]=line.split('\t');
    const result=await solarKnowledge(question,{config});
    const answer=articles.find(row=>row.title===result?.web?.title)?.id||'-';
    if(expected==='-')counts[answer==='-'?'outsideDeferred':'falseMatches']++;
    else counts[expected===answer?'correct':answer==='-'?'deferred':'wrong']++;
    if(answer!==expected)console.log(expected,'=>',answer,question);
  }
  if(!sharedBrain.solarKnowledgeReady)throw new Error('Solar knowledge unavailable');
  console.log(rows.length,audit?'audit prompts':'regression prompts',counts);
  if(counts.wrong || counts.falseMatches || counts.correct<.9*(counts.correct+counts.deferred))process.exitCode=1;
}finally{
  sharedBrain.close();
}
