import test from 'node:test';
import assert from 'node:assert/strict';
import {autopilotGuide,autopilotIntent} from '../server/sia/autopilot-guide.js';
import {directIntent} from '../server/sia/dialogue.js';

const owner={
  userId:'private-owner',companyId:'private-company',channel:'company',role:'owner',lifecycle:'active',
  permissions:['workspace.read','sia.read','automation.manage','automation.read','members.read',
    'crm.read','crm.manage','tasks.manage','tasks.own','customers.read','hr.attendance.manage']
};

function records({mode,staff=false,writable=true,locked=false}={}) {
  return {async query(sql,args) {
    assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|MERGE|CALL)\b/iu);
    if(sql.includes('commercial_policy')) {
      assert.deepEqual(args,[owner.companyId]);
      return {rows:[{policy:{writable,features:{sia_ceo:true,crm:true,team:true,projects:true}}}]};
    }
    if(sql.includes('company_os_enrolment')) {
      assert.deepEqual(args,[owner.companyId]);
      return {rows:[{managed:locked}]};
    }
    if(!writable||locked)assert.fail('Policy and roster reads require an entitled workspace.');
    if(sql.includes('executive_policies')) {
      assert.match(sql,/WHERE company_id=\$1 AND owner_id=\$2/);
      assert.deepEqual(args,[owner.companyId,owner.userId]);
      return {rows:mode?[{mode}]:[]};
    }
    if(sql.includes('WITH directory')) {
      assert.deepEqual(args,[owner.companyId,null]);
      return {rows:staff?[{id:'private-staff',name:'private-name',role_id:'sales',attendance:'absent'}]:[]};
    }
    if(sql.includes('FROM role_permissions')) {
      assert.deepEqual(args,['sales']);
      return {rows:['crm.read','crm.manage','tasks.own'].map(permission_id=>({permission_id}))};
    }
    if(sql.includes('FROM company_memberships')) {
      assert.deepEqual(args,[owner.companyId,'private-staff']);
      return {rows:[{role_id:'sales',status:'active'}]};
    }
    assert.fail('Unexpected database read');
  }};
}

test('recognizes mode questions and scoped follow-ups without capturing unrelated reports',()=>{
  for(const prompt of ['can you switch to copilet mode', 'Switch to Co-Pilot', 'co pilot please'])
    assert.deepEqual(autopilotIntent(prompt),{kind:'autopilot',request:'copilot'});
  for(const prompt of ['how  can i automate  this dashboard  for  autopilot mode',
    'how do I automate my dashboard?', 'set up auto-pilot','enable autopilet','open automation centre'])
    assert.deepEqual(autopilotIntent(prompt),{kind:'autopilot',request:'configure'});
  assert.equal(autopilotIntent('How?', 'autopilot','copilot').request,'copilot');
  assert.equal(autopilotIntent('Is it running?', 'autopilot').request,'status');
  assert.equal(autopilotIntent('turn it off', 'autopilot').request,'pause');
  assert.equal(autopilotIntent('Is autopilot enabled?').request,'status');
  assert.equal(autopilotIntent('Pause automatic assignments').request,'pause');
  assert.equal(autopilotIntent('How?', 'setup'),null);
  for(const prompt of ['what needs attention in autopilot?', 'Review autopilot status', 'autopilot history',
    'What has autopilot done?', 'What about sales?', 'complete my account setup',
    'where from u talking with me', 'how do i use github copilot?', 'open my dashboard'])
    assert.equal(autopilotIntent(prompt,'autopilot'),null,prompt);
});

test('dashboard routing keeps review guidance through a follow-up and resets on a new topic',()=>{
  const first=directIntent('can you switch to copilet mode',[]);
  assert.deepEqual(first,{kind:'autopilot',request:'copilot'});
  const prior=[{topic:first,reply:{}}];
  assert.deepEqual(directIntent('How?',prior),first);
  assert.deepEqual(directIntent('how can i automate this dashboard for autopilot mode',prior),
    {kind:'autopilot',request:'configure'});
  assert.equal(directIntent('where from u talking with me',prior)?.kind,'assistant');
  assert.equal(directIntent('write a Python script for autopilot mode',prior)?.kind,'coding');
  assert.notEqual(directIntent('what needs attention in autopilot?',prior)?.kind,'autopilot');
});

test('eligible owners see the real policy controls with no changes or directory details',async()=>{
  const db=records({mode:'automatic',staff:true});
  const result=await autopilotGuide(db,owner,autopilotIntent('switch to copilet mode'));
  assert.deepEqual(result.evidence,{
    request:'copilot',changed:false,access:'available',screen:'Automation Centre',
    section:'Autopilot',mode:'Automatic assignments',control:'Edit policy',authority:'Review first',
    eligibleTeam:true,confirm:'Save policy'
  });
  assert.deepEqual(result.actions,[{label:'Automation Centre',path:'/distributor/vceo?view=automation'}]);
  assert.doesNotMatch(JSON.stringify(result),/private-|absent|attendance|reviewedBy|answer|reply/);
  const pause=await autopilotGuide(db,owner,autopilotIntent('pause autopilot'));
  assert.equal(pause.evidence.control,'Pause');
  assert.equal(pause.evidence.changed,false);
  const active=await autopilotGuide(records({mode:'review',staff:true}),owner,autopilotIntent('enable autopilot'));
  assert.equal(active.evidence.mode,'Review first');
  assert.equal(active.evidence.authority,'Automatic assignments');
});

test('fresh workspace without eligible employees can use review first',async()=>{
  const {evidence}=await autopilotGuide(records(),owner,autopilotIntent('set up autopilot'));
  assert.equal(evidence.mode,'Paused');
  assert.equal(evidence.control,'Set up');
  assert.equal(evidence.eligibleTeam,false);
  assert.equal(evidence.authority,'Review first');
  const paused=await autopilotGuide(records(),owner,autopilotIntent('pause autopilot'));
  assert.equal(paused.evidence.control,undefined);
});

test('setup and unauthorized requests never disclose status, controls or staffing',async()=>{
  const intent=autopilotIntent('turn on autopilot');
  const noReads={query(){assert.fail('Unexpected access to company data');}};
  const setup=await autopilotGuide(noReads,{...owner,channel:'setup'},intent);
  assert.deepEqual(setup,{evidence:{request:'configure',changed:false,access:'setup'}});
  for(const [db,ctx] of [[noReads,{...owner,role:'sales'}],[noReads,{...owner,permissions:[]}],
    [records({writable:false}),owner],[records({locked:true}),owner]]){
    assert.deepEqual(await autopilotGuide(db,ctx,intent),{
      evidence:{request:'configure',changed:false,access:'restricted'}
    });
  }
  const unavailable={query(){throw new Error('database unavailable');}};
  await assert.rejects(autopilotGuide(unavailable,owner,intent),/database unavailable/);
});
