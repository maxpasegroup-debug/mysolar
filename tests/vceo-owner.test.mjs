import test from 'node:test';
import assert from 'node:assert/strict';
import {directIntent,providerHistory} from '../server/sia/dialogue.js';
import {addTeamQuestions,dashboardQuestions,openTaskQuestions,setupQuestions,ownerResources,guideReply,registrationReply,teamIntent} from '../shared/vceo-owner.js';
import {initialValues,ownerForm,reviewDefaults,reviewLabel} from '../client/components/ui/vceo-owner-forms.js';
import {dashboardDestination,workspaceReply} from '../client/components/ui/vceo-workspace.js';

test('page commands resolve only destinations on the current dashboard menu',()=>{
  const items=[['/distributor/customers','All customers'],['/distributor/tasks','Tasks','ജോലികൾ']];
  assert.equal(dashboardDestination('Open the customers page',items)?.path,'/distributor/customers');
  assert.equal(dashboardDestination('ജോലികൾ തുറക്കൂ',items)?.path,'/distributor/tasks');
  assert.equal(dashboardDestination('Open audit log',items),null);
  assert.equal(dashboardDestination('Open https://other.example/customers',items),null);
});

test('typed and spoken team requests resolve locally without capturing unrelated commands',()=>{
  for (const text of ['okay now  add the team memeber','Add team member','OK, please add a new employee',
    'ഒരു ജീവനക്കാരനെ ചേർക്കൂ','कर्मचारी जोड़ें','ஒரு ஊழியர் சேர்',...Object.values(addTeamQuestions)]) {
    assert.deepEqual(teamIntent(text),{kind:'add',name:''},text);
    assert.deepEqual(directIntent(text,[]),teamIntent(text),text);
  }
  assert.deepEqual(teamIntent('Add Mira to my team as a technician'),{kind:'add',name:'Mira',role:'technician'});
  assert.equal(teamIntent('add team member Rahul phone 9876543210 email rahul@example.com').name,'Rahul');
  for (const text of ['Do not add a team member','Create a team member onboarding checklist',
    'Add a task to interview a team member','Add a customer named Team Member']) assert.equal(teamIntent(text),null,text);
  assert.equal(directIntent('Add a task to interview a team member',[]).resource,'tasks');
});

test('a team review preserves private registration data and validates the planned position',async()=>{
  const intent=teamIntent('Add team member Mira as a technician');
  const catalogue={departments:[{roles:[['technician','Installation technician'],['sales_manager','Sales manager']]}]};
  async function prepare(team,extra={}) {
    const draft=team && {flowVersion:3,step:1,fields:{operationKey:'unchanged',name:'Example'},products:['inverters'],team,...extra};
    const {review}=registrationReply(draft,intent);
    assert.equal(reviewLabel(review),'Add to team plan');
    const form=await ownerForm(async path=>{
      assert.equal(path,'/auth/setup-draft');
      return {draft,catalogue,revision:draft?'3':null};
    },review);
    return (values={})=>form.transform({...initialValues(form,review),...values});
  }
  const fresh=(await prepare(null))();
  assert.equal(fresh.revision,null);
  assert.equal(fresh.draft.step,0);
  assert.deepEqual(fresh.draft.team,[{role:'technician',count:1,names:['Mira']}]);
  const original=[{role:'technician',count:1,names:['Mira']}];
  const save=await prepare(original);
  assert.throws(()=>save(),/already planned/);
  assert.throws(()=>save({role:'owner'}),/Choose a planned role/);
  const next=save({name:'Anu'});
  assert.equal(next.draft.fields.operationKey,'unchanged');
  assert.equal(next.draft.step,1);
  assert.deepEqual(next.draft.team,[{role:'technician',count:2,names:['Mira','Anu']}]);
  assert.equal(original[0].count,1);
  assert.throws(await prepare([{role:'technician',count:100}]),/1–100/);
  assert.throws(await prepare([{role:'technician',count:50},{role:'sales_manager',count:100},{role:'engineer',count:100}]),/250/);
  assert.deepEqual((await prepare([],{flowVersion:2}))().draft.team,[{role:'technician',count:1}]);
});

test('a staff follow-up uses only scoped dashboard APIs and checks current permissions',async t=>{
  const previous=globalThis.window;
  t.after(()=>{if (previous===undefined) delete globalThis.window; else globalThis.window=previous;});
  globalThis.window={Operations:{canRead:kind=>kind==='tasks'}};
  const row={id:'task-1',title:'Call Anjali',status:'open',revision:7};
  const paths=[];
  const account={
    activeCompany:{id:'one',role:'staff'},session:{permissions:['tasks.own']},
    navAllowed:path=>path==='/distributor/tasks',
    api:async (path,method)=>{
      assert.equal(method,'GET');
      paths.push(path);
      return path.includes('/list/') ? {items:[row],total:1} : {record:row};
    }
  };
  const tasks=await workspaceReply(account,'List high priority tasks due tomorrow');
  const result=await workspaceReply(account,'Edit it',null,tasks.match);
  assert.equal(result.review.target.id,row.id);
  assert.equal(result.review.actorRole,'staff');
  assert.deepEqual(paths,[
    '/companies/current/operations/list/tasks?search=&priority=high&view=tomorrow',
    '/companies/current/operations/record/tasks/task-1'
  ]);
  account.session.permissions=[];
  assert.equal((await workspaceReply(account,'Edit this task',null,null,tasks.match)).review,undefined);
  const denied=await workspaceReply(account,'Show customers');
  assert.match(denied.text,/access/);
  assert.equal(await workspaceReply(account,'Hello, how are you today?'),null);
  assert.equal(await workspaceReply(account,'Can you speak Malayalam?'),null);
  assert.equal(paths.length,3);
});

test('read commands handle Indian language requests, task filters and a targeted follow-up',()=>{
  for(const question of ['എന്റെ കസ്റ്റമർമാരെ കാണിക്കൂ','मेरे ग्राहक दिखाओ','என் வாடிக்கையாளர்கள் காட்டு']){
    const intent=directIntent(question,[]);
    assert.equal(intent?.resource,'contacts',question);
    assert.equal(intent.operation,'read');
  }
  const tasks=directIntent('List my high priority tasks due tomorrow',[]);
  assert.equal(tasks.priority,'high');
  assert.equal(tasks.due,'tomorrow');
  for(const prompt of Object.values(openTaskQuestions))
    assert.deepEqual(directIntent(prompt,[]),directIntent('List my open tasks',[]),prompt);
  const question='Change their phone to 9898989898';
  const intent=directIntent(question,[{reply:{match:{id:'abc',resource:'contacts'}}}]);
  assert.equal(intent.recordId,'abc');
  assert.deepEqual(reviewDefaults(intent,question),{phone:'9898989898'});
});

test('specific record commands prepare the right review and prefill only editable fields',async()=>{
  for(const [question,operation,path,expected] of [
    ['increase stock Panel by 3','adjustment','inventory/row/adjust',{quantity:'3',direction:'add'}],
    ['record invoice payment for INV-9 amount 1200','collection','invoices/row/collections',{amount:'1200'}],
    ['record payment for bill B-012','payment','finance/bills/row/payments',{}],
    ['record advance for order ORD-1','advance','finance/orders/row/advances',{}],
    ['record project expense for Garden amount 1300','expense','finance/projects/row/expenses',{amount:'1300'}],
    ['record credit note for invoice INV-9','creditNote','finance/invoices/row/credits',{}],
    ['mark project Garden milestone survey as done','milestone','projects/row/milestones',{code:'survey',status:'done'}],
    ['set customer Anjali credit limit to 2500','credit','contacts/row/credit',{limit:'2500'}]
  ]){
    const intent=directIntent(question,[]);
    assert.equal(intent?.operation,operation,question);
    const record={id:'row',status:intent.resource==='orders'?'confirmed':'issued',revision:1};
    const form=await ownerForm(null,intent,record,'user','key',{milestones:[{code:'survey'}]});
    assert.equal(form.path,'/companies/current/operations/'+path);
    const draft=initialValues(form,{defaults:{...reviewDefaults(intent,question),operationKey:'other'}});
    assert.ok(!Object.hasOwn(draft,'operationKey'));
    for(const [key,value] of Object.entries(expected))assert.equal(draft[key],value,question);
  }
});

test('setup questions are answered from saved progress, independent of wording and prior claims',()=>{
  for(const text of [...Object.values(setupQuestions),'hey ummukulsu  what  id  current  acount setup status','Is my company approved?',
    'how far along is my registration?', 'What’s left in onboarding?', 'അക്കൗണ്ട് സെറ്റപ്പ് സ്റ്റാറ്റസ്',
    'कंपनी का स्टेटस', 'நிறுவனத்தின் நிலை']) assert.equal(directIntent(text,[])?.kind,'setup',text);
  assert.deepEqual(directIntent('Continue my setup',[]),{kind:'setup',goal:'guide'});
  const draft=registrationReply({fields:{name:'Maxpase',email:'secret'},step:2,flowVersion:3});
  assert.equal(draft.text,undefined);
  assert.equal(draft.actions[0].label,'Resume registration');
  assert.doesNotMatch(JSON.stringify(draft),/secret/);
  assert.equal(registrationReply(null).actions[0].label,'Start registration');
  const reply=guideReply({company:{id:'1',name:'Example',lifecycle:'pending_review',marketplace_status:'not_requested'},
    guide:{canManage:true,steps:[],completed:7,total:7}},'withdraw');
  assert.equal(reply.text,undefined);
  assert.equal(reply.review.operation,'withdraw');
  assert.deepEqual(providerHistory([{question:'setup status',reply,topic:{kind:'setup',provider:'ummukulsu'}}],'ummukulsu'),[]);
});

test('dashboard setup questions request live setup evidence without intercepting dashboard reports or Autopilot',()=>{
  for (const prompt of ['How do I set up my dashboard?', 'Please finish my dashboard setup', ...Object.values(dashboardQuestions)])
    assert.deepEqual(directIntent(prompt,[]),{kind:'setup',goal:'guide'},prompt);
  for (const prompt of ['Analyse my account setup', 'Analyze my dashboard setup', 'analays my accout setup', 'Review my company onboarding'])
    assert.deepEqual(directIntent(prompt,[]),{kind:'setup'},prompt);
  assert.deepEqual(directIntent('Review my setup choices',[]),{kind:'setup',change:'decisions'});
  for (const prompt of ['Analyze my dashboard', 'Analyse my dashboard'])
    assert.deepEqual(directIntent(prompt,[]),{kind:'workspace',goal:'overview'},prompt);
  assert.equal(directIntent('Review my solar panel setup',[]),null);
  assert.deepEqual(directIntent('How do I set up my dashboard for Autopilot?',[]),{kind:'autopilot',request:'configure'});
});

test('owner commands map only to known resources and review actions',async()=>{
  for(const [resource,[label]] of Object.entries(ownerResources)){
    const intent=directIntent('create a '+label,[]);
    if(resource==='employees') {assert.equal(intent.kind,'add');continue;}
    assert.equal(intent?.resource,resource,label);
    const form=await ownerForm(null,intent,{},'owner','key');
    assert.equal(form.path,'/companies/current/operations/'+resource);
    assert.equal(form.fixed.operationKey,'key');
    assert.ok(form.fields.length>0);
  }
  assert.equal(reviewLabel({resource:'../../auth',operation:'create'}),null);
  assert.equal(reviewLabel(directIntent('delete file from project Site A',[])),'Delete attachment');
  assert.equal(reviewLabel(directIntent('cancel task Call client',[])),'Cancel task');
  assert.equal(directIntent('please open my audit log',[]).path,'/distributor/audit');
  assert.equal(directIntent('can you create a quotation',[]).path,'/distributor/quotation/new');
  assert.equal(directIntent('create a sales plan for new customers',[]),null);
});
