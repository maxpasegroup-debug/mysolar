import test from 'node:test';
import assert from 'node:assert/strict';
import {unitEnvironment} from './helpers/env.mjs';

unitEnvironment();
const {forecast,fit}=await import('../server/automation/intelligence.js');
const {recall}=await import('../server/automation/memory.js');
const {selected,evidence}=await import('../server/automation/autopilot.js');

test('weekly models withhold sparse series and compare rolling error',()=>{
  for(const xs of [[],[1,3,8],[0,0,0,0]])assert.equal(forecast(xs),null);
  assert.deepEqual(forecast([4,4,4,4]),{weeks:4,estimate:4,mae:0,last:4,method:'mean'});
  const growth=forecast([1,3,8,12,18,20,25,28]);
  assert.equal(growth.method,'exponential');
  assert.ok(growth.estimate>15&&growth.mae>0);
});

test('owner feedback changes a match only for the selected task type and employee',()=>{
  const m={id:'staff',load:1,recent:0};
  const score=(f=[],member=m)=>fit(member,f,'allocate',8);
  const vote={employee_id:m.id,kind:'allocate',helpful:true};
  assert.ok(score([vote])>score());
  assert.ok(score([{...vote,helpful:false}])<score());
  assert.equal(score([{...vote,kind:'followup'}]),score());
  assert.equal(score([{...vote,employee_id:'other'}]),score());
  assert.ok(score([],{...m,load:2})<score());
  assert.ok(score([],{...m,recent:3})<score());
});

test('saved answers accept close rewording but reject new entities, negation and ambiguity',()=>{
  const question='What is our preferred site survey checklist?';
  const items=[{question,answer:'Check access.'}];
  assert.equal(recall(items,question.toUpperCase()).exact,true);
  assert.equal(recall(items,'Show the preferred site survey checklist').item.answer,'Check access.');
  assert.equal(recall(items,'Show preferred battery survey checklist'),null);
  assert.equal(recall(items,'What is not our preferred site survey checklist'),null);
  assert.equal(recall([...items,...items],'Show the preferred site survey checklist'),null);
  assert.equal(recall([],question),null);
});

test('planning input strips private fields and outputs can only select disjoint options',()=>{
  const item={id:'private-id',assignee:'private-staff',title:'private-name',kind:'allocate',load:1,
    priority:'high',days:1,fit:82};
  const data={options:[item,{...item,assignee:'other'},{...item,id:'record'}],limit:2,metrics:{open:2,overdue:1}};
  assert.doesNotMatch(JSON.stringify(evidence(data,'balanced')),/private|other|record/);
  assert.deepEqual(selected({picks:[]},data),[]);
  assert.deepEqual(selected({picks:[2,1]},data),[data.options[2],data.options[1]]);
  for(const invalid of [null,{}, {picks:[1],command:'execute'},...[[-1],[3],[0,1],[0,2],[1,1],[0,1,2],['1'],[.5]].map(picks=>({picks}))])
    assert.throws(()=>selected(invalid,data));
});
