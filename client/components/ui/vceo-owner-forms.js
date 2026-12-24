import {ownerResources,recordActions} from '../../../shared/vceo-owner.js';
import {checkStep} from './company-registration.js';

export const current = '/companies/current';
export const operations = current+'/operations';
const field = (name,label,value='',type='text',required=false)=>({name,label,value:value??'',type,required});
const required = (name,label,value='',type)=>field(name,label,value,type,true);
const date = (name,label,value='',mandatory=false)=>field(name,label,value?.slice(0,10),'date',mandatory);
const choice = (name,label,options,value='')=>({...required(name,label,value),options});
const pick = (name,label,resource)=>({...required(name,label),resource});
const priority = value=>choice('priority','Priority',['low','normal','high','urgent'],value||'normal');
const tax = choice('taxMode','Tax treatment',['unknown','inclusive','exclusive','exempt']);
const reason = required('reason','Reason (at least 10 characters)');
const notes = field('notes','Notes','','textarea');
const reference = required('reference','Reference');
const contact = pick('contactId','Customer','contacts');
const due = date('dueDate','Due date','',true);
const followUp = value=>date('followUp','Follow-up date',value);
const address = (name,label,value)=>field(name,label,value,'textarea');
const contactFields = (row={})=>[
  choice('kind','Customer type',['individual','business'],row.kind||'individual'),
  required('name','Customer name',row.name),field('email','Email',row.email,'email'),field('phone','Phone',row.phone,'tel'),
  address('billingAddress','Billing address',row.billing_address),address('serviceAddress','Service address',row.service_address)
];

// Relative days follow the same India calendar used by dashboard filters.
function calendarDay(day) {
  if (!/^(today|tomorrow|yesterday)$/i.test(day)) return day;
  const shift={today:0,tomorrow:1,yesterday:-1}[day.toLowerCase()];
  return new Date(Date.now()+19800000+86400000*shift).toISOString().slice(0,10);
}

export function reviewDefaults({resource,operation},text) {
  // These values never become IDs, endpoint names, approvals or permissions.
  const values={};
  function put(name,value){if(value)values[name]=value.trim();}
  const capture=pattern=>text.match(pattern)?.[1];
  if (['contacts','suppliers','employees','setup'].includes(resource)) {
    put('phone',capture(/\b(?:phone|mobile)(?: number)?(?: to| is)?[\s:=]+(\+?\d[\d ()-]{5,22}\d)\b/i));
    put('email',capture(/(?:^|\s|:)([^\s@,;]+@[^\s@,;]+\.[\w-]+)/i));
    if (operation==='update') put('name',capture(/\b(?:rename .+?|name)\s+to\s+([^,;]+)/i));
  }
  const priority=capture(/\bpriority(?: to)?[\s:=]+(low|normal|high|urgent)\b/i) || capture(/\b(low|normal|high|urgent) priority\b/i);
  put('priority',priority?.toLowerCase());
  const date=capture(/\b(?:due(?: date)?|on|dated|follow[ -]?up|scheduled)(?: to| on| for)?[\s:=]+(\d{4}-\d{2}-\d{2}|today|tomorrow|yesterday)\b/i);
  if (date) for (const field of ['dueDate','followUp','scheduledDate','expectedDate','postedOn','collectedOn']) values[field]=calendarDay(date);
  const status=capture(/\b(?:status(?: to)?|as|mark it|mark this task|progress to)\s+(in progress|open|completed|blocked|pending|active|on hold|done|resolved|closed|processing|fulfilled)\b/i);
  if (status) values.status=values.action=status.toLowerCase().replaceAll(' ','_');
  put('notes',capture(/\bnotes?[\s:=]+(?!to\b|for\b|on\b)(.+)$/i) || capture(/\bnote (?:to|on|for) .+?:\s*(.+)$/i));
  put('reason',capture(/\b(?:reason|because)[\s:=]+(.+)$/i));
  put('completionNotes',values.notes||values.reason);
  put('threshold',capture(/\bthreshold(?: to)?[\s:=]+(\d+(?:\.\d+)?)/i));
  put('quantity',capture(/\b(?:quantity|by)[\s:=]+(\d+(?:\.\d+)?)/i));
  put('limit',capture(/\bcredit limit(?: to| of)?[\s:=]+(?:₹|inr\s*)?(\d+(?:\.\d+)?)/i));
  put('amount',capture(/(?:\b(?:amount|payment|advance|expense|collect|paid|received)(?: of)?[\s:=]+(?:₹|inr\s*)?|₹|\bINR\s+)(\d+(?:\.\d+)?)(?![\d,])/i));
  put('method',capture(/\b(?:via|by|method|in)\s+(bank transfer|cash|cheque)\b/i)?.toLowerCase().replace(' ','_'));
  put('code',capture(/\bmilestone\s+([\w-]+)/i)?.toLowerCase());
  if (operation==='adjustment') {
    if (/\b(?:decrease|remove)\b/i.test(text)) values.direction='remove';
    if (/\b(?:increase|add|opening)\b/i.test(text)) values.direction='add';
    values.kind=/\bopening stock\b/i.test(text)?'opening':'adjustment';
  }
  if (operation==='milestone' && /\bcomplete(?:d)?\b/i.test(text)) values.status='done';
  // Explicit labelled fields may be supplied in the same turn, in any order.
  const labels={sku:'sku',warehouse:'warehouse',location:'location',description:'description',source:'source',interest:'interest',
    'next action':'nextAction','billing address':'billingAddress','service address':'serviceAddress',scope:'scope',
    reference:'reference','transaction reference':'externalReference','cost reference':'costReference','evidence reference':'evidenceReference',
    'unit cost':'unitCost','unit price':'unitPrice',institution:'institution',programme:'programme',category:'category'};
  for (const part of text.split(/[,;\n]/)) {
    for (const [label,name] of Object.entries(labels)) {
      if (part.trim().toLowerCase().startsWith(label+' ') || part.trim().toLowerCase().startsWith(label+':') ||
          part.trim().toLowerCase().startsWith(label+'=')) {
        put(name,part.trim().slice(label.length).replace(/^[\s:=]+/,''));
        break;
      }
    }
  }
  return values;
}

export function initialValues(form,review) {
  return Object.fromEntries(form.fields.map(f=>{
    const next=review.defaults?.[f.name];
    const eligible=next && !f.resource && !f.multiple && (!f.options || f.options.some(o=>(o.id??o)===next));
    return [f.name,eligible?next:f.value];
  }));
}

export function reviewLabel({resource,operation,section}) {
  if (resource==='setup' && operation==='draft' && section==='team') return 'Add to team plan';
  if (resource==='setup') return {draft:'Edit registration draft',profile:'Edit company details',
    branding:'Edit public identity',business:'Edit services and coverage',decisions:'Review setup choices',submit:'Submit for review',withdraw:'Withdraw submission'}[operation];
  if (!Object.hasOwn(ownerResources,resource)) return null;
  if (Object.hasOwn(recordActions,operation) && recordActions[operation][0]===resource) return recordActions[operation][1];
  if (operation==='deleteFile') return 'Delete attachment';
  if (operation==='note') return 'Add internal note';
  if (operation==='remove') return {contacts:'Delete customer',employees:'Archive employee',tasks:'Cancel task',projects:'Cancel project',
    orders:'Cancel order',purchases:'Cancel purchase',invoices:'Void invoice',funding:'Withdraw application'}[resource];
  if (operation==='create') return 'Create '+ownerResources[resource][0].toLowerCase();
  if (operation==='update') return 'Update '+ownerResources[resource][0].toLowerCase();
  return null;
}

function plannedMemberForm({draft,catalogue,revision},review){
  const roles=catalogue.departments.flatMap(d=>d.roles.map(([id,label])=>({id,label})));
  const hint=review.roleHint?.toLowerCase();
  const selected=roles.find(r=>r.id.replaceAll('_',' ')===hint || r.label.toLowerCase()===hint);
  const planned=draft.team.reduce((sum,row)=>sum+row.count,0);
  const company=draft.fields.name?.trim()||'Your business';
  const names=draft.flowVersion===3;
  return {
    path:'/auth/setup-draft',method:'PUT',confirm:'Save to team plan',
    description:company+' · '+planned+' planned '+(planned===1?'position':'positions')+'. '+
      (names?'Save a name for the employee form after registration, or leave it blank to plan a position.':'This registration saves positions only.')+' No invitation will be sent.',
    fields:[...(names?[field('name','Member name (optional)',review.value)]:[]),
      choice('role','Planned role',roles,selected?.id)],
    transform:({role,name})=>{
      const person=name?.trim();
      if (!roles.some(r=>r.id===role)) throw new Error('Choose a planned role.');
      if (new Set(draft.team.map(row=>row.role)).size!==draft.team.length)
        throw new Error('Review duplicate roles in Company setup before adding a member.');
      const current=draft.team.find(row=>row.role===role);
      if (person && current?.names?.some(n=>n.toLowerCase()===person.toLowerCase()))
        throw new Error('This name is already planned for that role.');
      const next={...current,role,count:(current?.count||0)+1};
      if (person) next.names=[...(current?.names||[]),person];
      const team=current?draft.team.map(row=>row===current?next:row):[...draft.team,next];
      const problem=checkStep({team},4);
      if (problem) throw new Error(problem);
      return {revision,draft:{...draft,fields:{...draft.fields,operationKey:draft.fields.operationKey||crypto.randomUUID()},team}};
    },
    receipt:({role,name})=>(name?.trim()||'One position')+' · '+roles.find(r=>r.id===role).label+
      ' saved to the private team plan. No invitation sent.'
  };
}

async function setupForm(read,review){
  const {operation}=review;
  if (operation==='draft') {
    const {draft,revision,catalogue}=await read('/auth/setup-draft');
    const base=draft||{step:0,flowVersion:3,products:[],team:[],fields:{operationKey:crypto.randomUUID()}};
    if (review.section==='team') return plannedMemberForm({draft:base,catalogue,revision},review);
    const f=base.fields;
    return {path:'/auth/setup-draft',method:'PUT',description:'Save private details and resume registration from Company setup.',
      fields:[required('name','Company name',f.name),field('email','Business email',f.email,'email'),
        field('emergencyContact','Business phone',f.emergencyContact,'tel'),field('website','Website',f.website)],
      transform:values=>({revision,draft:{...base,fields:{...f,...values}}})};
  }
  if (['profile','branding','business'].includes(operation)) {
    const {company,profile:p,brand:b,business:d}=await read(current+'/setup');
    const common={method:'PUT',fixed:{revision:company.revision},refresh:true,
      description:'Saving these details unpublishes the storefront and can trigger a new marketplace review.'};
    if(operation==='profile') return {...common,path:current+'/onboarding/profile',fields:[
      required('displayName','Company name',company.name),required('legalName','Legal name',p.legal_name),
      required('contactPerson','Contact person',p.primary_contact),required('email','Business email',company.business_email,'email'),
      required('phone','Business phone',company.phone,'tel'),required('address','Registered address',p.address),
      required('state','State or union territory',p.state),required('district','District',p.district),required('pin','Postal PIN',p.pin_code),
      choice('language','Language',['en','ml','ta'],p.language),field('website','Website',p.website)],
      fixed:{...common.fixed,businessType:p.business_type,businessPreset:p.business_preset||p.business_type,countryCode:'IN'}};
    if(operation==='branding') return {...common,path:current+'/branding',fields:[
      required('publicName','Public name',b.public_name),field('email','Public email',b.public_email,'email'),
      field('phone','Public phone',b.public_phone,'tel'),field('logoUrl','Logo URL',b.logo_url),
      field('welcome','Welcome message',b.welcome_text),field('description','Description',b.description,'textarea'),
      choice('appearance','Appearance',['warm','clean'],b.appearance)],
      fixed:{...common.fixed,primary:b.primary_color,secondary:b.secondary_color,accent:b.accent_color,requestedDomain:b.requested_domain}};
    const services=['solar_panels','inverters','batteries','rooftop_installation','maintenance','energy_consultation'];
    return {...common,path:current+'/onboarding/business',fields:[
      {...choice('services','Services',services,d.services),multiple:true},
      required('areas','Service areas, one per line',d.service_areas.join('\n'),'textarea'),
      choice('rooftop','Rooftop installation available',['yes','no'],d.rooftop_available?'yes':'no'),
      choice('contactMethod','Preferred contact',['email','phone'],d.preferred_contact),
      choice('marketplaceRequested','Request marketplace listing',['yes','no'],d.marketplace_requested?'yes':'no')],
      transform:values=>({...values,areas:values.areas.split(/[,\n]/).map(x=>x.trim()).filter(Boolean),
        rooftop:values.rooftop==='yes',marketplaceRequested:values.marketplaceRequested==='yes'})};
  }
  const {company,guide}=await read(current+'/setup/guide');
  if (!guide.canManage) throw new Error('Setup is read-only.');
  const fixed={revision:company.revision};
  if (operation==='submit'||operation==='withdraw') {
    return {path:current+'/onboarding/'+operation,fixed,fields:[],refresh:true,
      description:operation==='submit'?'Send the saved company profile for review. Editing will be paused during review.'
        :'Withdraw the current submission and return to editing.'};
  }
  return setupChoicesForm({company,guide});
}

export function setupChoicesForm({company,guide}) {
  const c=guide.choices;
  return {path:current+'/setup/decisions',method:'PUT',fixed:{revision:company.revision},fields:[
    choice('offers','Offers',['undecided','use_offers','not_needed','later'],c.offers_mode),
    choice('team','Team access',['undecided','invite_team','solo','later'],c.team_mode),
    choice('opening','Opening records',['undecided','start_fresh','reviewed','later'],c.opening_mode),
    choice('communicationsReviewed','Communication settings reviewed',['yes','no'],c.communications_reviewed?'yes':'no'),
    reason],transform:values=>({...values,communicationsReviewed:values.communicationsReviewed==='yes'})};
}

async function employeeForm(read,operation,row,value){
  const base=current+'/team/employees';
  if (operation==='remove') return {path:base+'/'+row.id+'/status',fields:[],fixed:{revision:row.revision,status:'archived'},
    description:'This ends access, cancels invitations and keeps past work on file.'};
  const create=operation==='create';
  const fields=[required('name','Employee name',create?value:row.name),required('email','Email',row.email,'email'),
    required('phone','Mobile number',row.phone,'tel')];
  if (!create) return {path:base+'/'+row.id,method:'PATCH',fixed:{revision:row.revision},fields};
  const directory=await read(current+'/team/directory?planned=1');
  const roles=directory.access.roles.map(r=>r.id);
  const jobs=directory.designations.filter(job=>job.status==='active' && roles.includes(job.defaultRole))
    .flatMap(job=>directory.departments.filter(d=>d.status==='active'&&d.id===job.departmentId)
      .map(d=>({...job,label:d.name+' · '+job.name+' · '+job.defaultRole})));
  if (!jobs.length) {
    const templates=directory.templates.filter(t=>!directory.departments.some(d=>d.code===t.code) &&
      t.designations.some(job=>roles.includes(job.defaultRole))).map(t=>({id:t.code,label:t.name}));
    if (!templates.length) throw new Error('Activate a department and designation in Team first.');
    return {path:current+'/team/departments',confirm:'Create department and continue',continueReview:true,
      description:'Your first employee needs a department. Create one with its standard job titles, then review the employee separately.',
      fields:[choice('templateCode','New department',templates)]};
  }
  const existing=new Set(directory.employees.map(person=>person.name?.toLowerCase()));
  fields[0].suggestions=directory.plannedMembers?.filter(p=>!existing.has(p.name.toLowerCase()));
  return {path:base,description:'Creates a pending profile with basic access to assigned records. No invitation will be sent.',
    fields:[...fields,choice('designationId','Department, designation and role',jobs)],
    transform:values=>{
      const job=jobs.find(job=>job.id===values.designationId);
      return {...values,departmentId:job.departmentId,role:job.defaultRole,scope:'records',permissions:[]};
    }};
}

function creation(resource,value,userId){
  switch (resource) {
    case 'contacts':return {fields:contactFields({name:value})};
    case 'suppliers':return {fields:[required('name','Supplier name',value),field('contact','Contact person'),
      field('email','Email','','email'),field('phone','Phone','','tel'),address('address','Address')]};
    case 'tasks':return {fields:[required('title','Task title',value),field('description','Instructions','','textarea'),
      priority(),date('dueDate','Due date')],fixed:{contactId:'',orderId:'',projectId:'',serviceId:'',assigneeId:userId},
      description:'This task will be assigned to you. Use the full form for linked work or another assignee.'};
    case 'leads':return {fields:[contact,required('title','Lead title',value),required('source','Source','manual'),
      required('interest','Customer interest'),required('location','Location'),priority(),field('nextAction','Next action'),followUp()],
      fixed:{enquiryId:'',assigneeId:''}};
    case 'inventory':return {fields:[required('name','Item name',value),required('sku','SKU'),
      choice('unit','Unit',['unit','panel','set','metre','kW','kWh','visit','project'],'unit'),
      required('warehouse','Warehouse'),required('threshold','Low stock threshold','0')],fixed:{productId:''}};
    case 'projects':return {fields:[contact,reference,required('name','Project name',value),required('location','Location'),
      required('scope','Agreed scope','','textarea'),field('equipment','Equipment'),field('capacity','Capacity'),
      date('scheduledDate','Scheduled date'),required('reason','Standalone project authorization (at least 10 characters)')],
      fixed:{orderId:'',leadId:'',managerId:userId},description:'Creates a standalone project managed by you.'};
    case 'service':return {fields:[contact,reference,required('issue','Reported issue',value,'textarea'),priority(),followUp()],
      fixed:{orderId:'',projectId:'',productId:'',assigneeId:'',warrantyTerms:'',warrantyReference:''}};
    case 'invoices':return {fields:[pick('orderId','Confirmed order','orders'),reference,due,
      field('amount','Gross INR (blank for full order)'),field('label','Invoice scope')]};
    case 'bills':return {fields:[pick('supplierId','Supplier','suppliers'),reference,required('amount','Gross bill in INR'),
      tax,field('taxAmount','Reported tax in INR'),due,required('evidenceReference','Document reference')],fixed:{purchaseId:''}};
    case 'orders':return {fields:[pick('quotationId','Issued quotation','quotes'),reference,
      required('billingAddress','Billing address'),required('serviceAddress','Service address'),date('expectedDate','Expected date'),
      choice('acceptanceMode','Acceptance method',['external','in_app'])],fixed:{ownerId:userId},
      description:'Create a draft order from an issued quotation. You will be the order owner.'};
    case 'purchases':return {fields:[pick('supplierId','Supplier','suppliers'),reference,field('supplierReference','Supplier reference'),
      date('expectedDate','Expected date'),tax,pick('itemId','Stock item','inventory'),required('quantity','Quantity'),
      required('unitPrice','Unit price in INR'),field('taxRate','Tax rate (%)')],
      transform:({itemId,quantity,unitPrice,taxRate,...rest})=>({...rest,items:[{itemId,quantity,unitPrice,taxRate}]})};
    case 'funding':return {fields:[contact,choice('kind','Type',['loan','subsidy']),reference,required('institution','Institution'),
      required('programme','Programme'),required('requestedAmount','Requested INR'),followUp(),field('nextAction','Next action'),notes],
      fixed:{projectId:'',customerVisible:false,assigneeId:userId},description:'Internal tracking only. No external application will be submitted.'};
  }
}

// Only fixed domain routes can be used here. The owner selects a record and
// reviews the form before a write. Each domain validates its own transitions.
export async function ownerForm(read,review,row,userId,key,details={}){
  const {operation,resource,value,verb}=review;
  if (!reviewLabel(review)) throw new Error('Unknown action.');
  if (resource==='setup') return setupForm(read,review);
  if (resource==='employees') return employeeForm(read,operation,row,value);
  const base=operations+'/'+resource;
  if (operation==='create') {
    const form=creation(resource,value,userId);
    return {...form,path:base,fixed:{operationKey:key,...form.fixed}};
  }
  const target=base+'/'+row.id;
  const fixed={revision:row.revision};
  if (operation==='adjustment') return {path:target+'/adjust',fixed:{operationKey:key},
    description:'Record a physical count change. Reserved stock is protected.',
    fields:[choice('kind','Movement',['opening','adjustment']),choice('direction','Direction',['add','remove']),
      required('quantity','Quantity'),field('unitCost','Unit cost excluding tax'),field('costReference','Cost reference'),reason]};
  if (operation==='credit') return {path:target+'/credit',fixed,
    fields:[field('limit','Credit limit in INR',row.credit_limit_paise==null?'':String(Number(row.credit_limit_paise)/100)),
      choice('status','Credit status',['open','hold'],row.credit_hold?'hold':'open'),reason]};
  if (operation==='milestone') {
    const stages=details.coordination?.stages || details.milestones || [];
    if (!stages.length) throw new Error('Open the project to check its current milestones.');
    return {path:target+'/milestones',fixed,fields:[
      choice('code','Milestone',stages.map(stage=>({id:stage.code,label:stage.title||stage.code.replaceAll('_',' ')}))),
      choice('status','Progress',['pending','in_progress','blocked','done','not_applicable']),
      {...notes,required:true},field('evidenceReference','Evidence reference')]};
  }
  if (['payment','collection','advance','creditNote','expense'].includes(operation)) {
    if (resource==='invoices' && row.status!=='issued') throw new Error('Issue this invoice before recording payments or credit notes.');
    if (operation==='advance' && !['confirmed','processing','partially_fulfilled','fulfilled'].includes(row.status))
      throw new Error('An advance requires a confirmed order.');
    const collection=operation==='collection';
    const suffix={payment:'payments',advance:'advances',creditNote:'credits',expense:'expenses'};
    const fields=[required('amount','Actual amount in INR'),date(collection?'collectedOn':'postedOn','Transaction date','',true)];
    if (operation==='creditNote') fields.push(reference);
    else {
      if (operation==='expense') fields.push(choice('category','Category',['labour','travel','materials','equipment','overhead','other']),
        field('taxAmount','Reported tax in INR'),required('evidenceReference','Supporting cost record'));
      else fields.push(choice('method','Recorded method',['cash','bank_transfer','cheque','other']));
      fields.push(field('externalReference','Transaction reference','','text',!collection));
    }
    fields.push(reason);
    return {path:collection?target+'/collections':operations+'/finance/'+resource+'/'+row.id+'/'+suffix[operation],
      fields,fixed:{operationKey:key,...!collection&&{confirmRecord:true}},
      description:'Confirm only an actual transaction. This saves a record and does not transfer money.'};
  }
  if (operation==='note') return {path:operations+'/record/'+resource+'/'+row.id+'/notes',fields:[{...notes,required:true}]};
  if (operation==='deleteFile') {
    const {items,canUpload}=await read(current+'/files?kind='+resource+'&recordId='+row.id);
    if (!canUpload || !items.length) throw new Error('There are no removable attachments on this record.');
    return {method:'DELETE',fields:[choice('id','File to permanently delete',items.map(f=>({id:f.id,
      label:f.filename+' · '+f.size+' bytes · '+new Date(f.created_at).toLocaleString()+' · '+f.id.slice(0,8)})))],
      description:'The selected file content will be permanently deleted. Audit metadata is retained.',
      path:({id})=>current+'/files/'+id,transform:()=>({confirm:true})};
  }
  const removing=operation==='remove';
  if (resource==='contacts' && removing) {
    if (row.user_id) throw new Error('Customers linked to registered accounts must be kept.');
    return {path:target,method:'DELETE',fixed:{...fixed,confirm:true},fields:[],
      description:'Permanently delete this unused customer contact? '+[row.name,row.phone,row.email].filter(Boolean).join(' · ')+
        '. Linked records are protected. Audit history stays on file.'};
  }
  const update={path:target+'/update',fixed};
  const actions={path:target+'/actions',fixed};
  if (verb==='assign' && resource==='tasks') return {...update,fixed:{...fixed,status:row.status,completionNotes:row.completion_notes||''},
    fields:[pick('assigneeId','New assignee','employees'),reason]};
  if (verb==='assign' && resource==='projects') return {path:target+'/assign',fixed:{...fixed,action:'assign'},
    fields:[pick('userId','Project team member','employees')]};
  switch(resource){
    case 'contacts':return {...update,fields:contactFields(row)};
    case 'tasks':{
      const transitions={open:['open','in_progress','blocked'],blocked:['blocked','in_progress'],in_progress:['in_progress','blocked','completed']};
      if (!transitions[row.status]) throw new Error('This task is closed. Its history is read-only.');
      const complete=['complete','finish','close'].includes(verb) || review.defaults?.status==='completed';
      if (complete && row.status!=='in_progress') throw new Error('Start this task before completing it. Ask me to mark it as in progress.');
      return {...update,fixed:{...fixed,assigneeId:row.assignee_id,...removing&&{status:'cancelled'}},
      fields:[...removing?[]:[choice('status','Progress',transitions[row.status],complete?'completed':row.status)],
        field('completionNotes',removing?'Cancellation reason':'Progress notes',removing?'':row.completion_notes,'textarea',removing),
        field('evidenceReference','Evidence reference',row.evidence_reference)]};
    }
    case 'leads':{
      const {pipeline}=await read(operations+'/list/leads');
      return {...update,fixed:{...fixed,...verb!=='assign'&&{assigneeId:row.assignee_id||''}},fields:[
        ...verb==='assign'?[pick('assigneeId','New assignee','employees')]:[],choice('stage','Stage',pipeline.map(step=>({id:step.code,label:step.label})),row.pipeline_step),
        priority(row.priority),field('nextAction','Next action',row.next_action),followUp(row.follow_up),notes]};
    }
    case 'inventory':return {path:target+'/threshold',fields:[required('threshold','Low stock threshold',String(Number(row.threshold_milli)/1000))]};
    case 'orders':case 'projects':{
      const project=resource==='projects';
      return {...actions,fixed:{...fixed,...removing&&{action:project?'cancelled':'cancel'}},
        fields:[...removing?[]:[choice('action','Change to',project?['active','on_hold','completed']:
          ['request_confirmation','confirm','processing','partially_fulfilled','fulfilled'])],field('reference','Supporting reference'),notes]};
    }
    case 'purchases':case 'invoices':{
      if (resource==='invoices' && !removing && verb!=='issue') return {path:target+'/due-date',fixed,fields:[due]};
      const action=resource==='invoices'?(removing?'void':'issue'):(removing?'cancel':'approve');
      return {...actions,fixed:{...fixed,action},fields:[reason],description:'This will '+action+' the selected record.'};
    }
    case 'funding':return {path:target+'/progress',fixed:{...fixed,operationKey:key,...removing&&{status:'withdrawn'}},
      fields:[...removing?[]:[choice('status','Progress',['preparing','submitted','under_review','more_information','closed'])],
        field('applicationReference','Application reference',row.application_reference),date('submittedOn','Submitted on',row.submitted_on),
        followUp(row.follow_up),field('nextAction','Next action',row.next_action),field('notes','Notes',row.notes,'textarea'),reason]};
    case 'service':{
      const transitions={received:['triaged'],triaged:['assigned','awaiting_customer'],assigned:['in_progress','awaiting_customer'],
        in_progress:['awaiting_customer','resolved'],awaiting_customer:['assigned','in_progress']};
      if (!transitions[row.status] || verb==='close')
        throw new Error('Open the service record to review confirmation, closure or reopening.');
      if (verb==='resolve' && row.status!=='in_progress')
        throw new Error('Move this request to in progress before recording a resolution.');
      return {...update,fixed:{...fixed,...verb!=='assign'&&{assigneeId:row.assignee_id||''}},
        fields:[...verb==='assign'?[pick('assigneeId','New assignee','employees')]:[],
          choice('status','Status',[row.status,...transitions[row.status]],verb==='resolve'?'resolved':row.status),
          followUp(row.follow_up),field('resolution','Resolution',row.resolution),field('internalNotes','Internal note','','textarea'),
          field('customerUpdate','Customer-visible update','','textarea'),field('resolutionReference','Resolution evidence reference')],
        description:'Resolving a request requires a customer-visible update, a resolution and an evidence reference.'};
    }
  }
  throw new Error('Use the full record for this change.');
}
