// Resolve a user's words against the signed-in dashboard. A provider never
// supplies a selector, destination, API request or executable page action.
import {followUpRecord,ownerIntent,ownerResources} from '../../../shared/vceo-owner.js';
import {buildReply,dashboardSnapshot} from '../../../shared/vceo-briefing.js';
import {vceoCopy} from './vceo-copy.js';

const pageQuestions=new Set(Object.values(vceoCopy['What can I do here?']).map(text=>text.replace(/[?؟]$/,'')));

const words=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const command=text=>text.trim().replace(/^(?:(?:hey|hi|ummu\w*|please|can you|could you|would you|i want to|i need to)[ ,]+)+/i,'').replace(/[?.!]+$/,'');
const aliases={
  dashboard:['home','dashboard','business overview','overview'],crm:['crm','leads','pipeline'],
  leads:['enquiries','inquiries'],accounts:['accounts','invoices','collections','payments'],
  procurement:['purchase orders'],inventory:['stock','inventory'],projects:['projects'],service:['service','tickets'],
  branding:['branding','logo'],team:['team','staff','employees'],setup:['setup','onboarding'],settings:['settings'],
  reports:['reports','analytics'],audit:['audit','audit log'],automation:['automation','workflows'],
  'service-contracts':['service contracts'],catalogue:['catalog','catalogue','products'],templates:['templates'],
  'work-reports':['work reports'],payables:['payables','bills'],subscription:['plan','billing','subscriptions'],
  'white-label':['white label'],funding:['funding','loans','subsidies'],partners:['partners'],website:['website'],
  'marketplace-leads':['marketplace leads'],import:['import'],offers:['offers'],equipment:['equipment']
};

export function dashboardDestination(text,items) {
  const match=command(text).match(/^(?:open|go to|navigate to|take me to|switch to|bring up|visit)\s+(?:(?:my|our|the)\s+)?(.+?)(?:\s+(?:page|screen|tab|section))?$/i)
    || text.trim().match(/^(.+?)\s+(?:തുറക്കൂ|തുറക്കുക|തുറക്ക്|खोलो|खोलें|திறக்கவும்|திற)$/u);
  if (!match) return null;
  const name=words(match[1]);
  for (const [path,label,localized] of items) {
    const slug=path.split('/').pop();
    if (![slug,label,localized,...(aliases[slug]||[])].some(value=>value && words(value)===name)) continue;
    return {label:localized||label,path:path==='/distributor/dashboard'?path+'?view=business':path};
  }
  return null;
}

function menu(account) {
  const items=window.Workspace.navigation(url=>account.navAllowed(url),'',account.activeCompany.lifecycle==='active')
    .flatMap(group=>group.items);
  return [['/distributor/dashboard','Business overview'],...items].map(([path,label])=>[path,label,window.I18n.text(label)]);
}

const secret=/(?:password|passcode|secret|token|otp|verification code|recovery code|api key|card number|cvv|security code|one time|payment pin)/i;
const visible=node=>node.isConnected && !node.matches(':disabled,[aria-disabled=true],[readonly]')
  && !node.closest('[hidden],fieldset:disabled,[inert]') && node.getClientRects().length && getComputedStyle(node).visibility==='visible';
const compact=value=>String(value||'').replace(/\s+/g,' ').trim().slice(0,100);
function fieldLabel(node) {
  const label=node.labels?.[0];
  const text=label && Array.from(label.childNodes).find(n=>n.nodeType===3 && n.textContent.trim())?.textContent;
  return compact(node.getAttribute('aria-label') || text || node.placeholder || node.name?.replace(/([a-z])([A-Z])/g,'$1 $2')).replace(/\s*(?:\*|·.*)$/,'');
}
const controlLabel=node=>compact(node.getAttribute('aria-label') || node.innerText || node.title);

function fields(root) {
  return [...root.querySelectorAll('form input,form textarea,form select')].filter(el=>
    ['text','tel','email','number','search','date','url','time','datetime-local','textarea','select-one'].includes(el.type)
      && visible(el) && fieldLabel(el) && !secret.test([el.name,el.id,el.autocomplete,fieldLabel(el)].join(' '))
      && !el.form?.querySelector('input[type=password]'));
}

function controls(root) {
  return [...root.querySelectorAll('button,a[href],summary')].filter(el=>visible(el) && controlLabel(el)
    && !el.closest('.vc-chat-layout,form:has(input[type=password])') && !secret.test(controlLabel(el)));
}

function action(account,label,run) {
  const {user,activeCompany}=account;
  const page=window.location.href;
  return {label,apply(){
    if (page!==window.location.href || user.id!==account.user?.id || activeCompany.id!==account.activeCompany?.id)
      throw new Error('The workspace changed. Ask again on the current page.');
    run();
  }};
}

function submitAction(account,node) {
  const form=node.form;
  if (!form?.matches('form.ops-form') || form.dataset.company!==account.activeCompany.id ||
      form.dataset.user!==account.user.id || form.querySelector('[type=file],[type=password]')) return null;
  const filter=form.hasAttribute('data-filter') || form.hasAttribute('data-report-filter');
  const label=controlLabel(node);
  const invalid=[...form.elements].find(field=>field.willValidate && !field.validity.valid);
  if (invalid) return {text:'Check '+(fieldLabel(invalid)||'the required fields')+' before submitting.'};
  // The form owns its operation key, revision and submit handler. Keep the
  // snapshot in memory only and reject a changed form or repeated confirmation.
  const snapshot=()=>JSON.stringify([...new FormData(form)]);
  const before=snapshot();
  const summary=fields(form).filter(el=>el.value).map(el=>fieldLabel(el)+' — '+(el.selectedOptions?.[0]?.label||el.value));
  let used=false;
  const pageAction=action(account,label,()=>{
    if (used || !visible(node) || node.form!==form || before!==snapshot() || label!==controlLabel(node))
      throw new Error('The form changed. Check the current values and try again.');
    used=true;
    form.requestSubmit(node);
  });
  // Financial, access and destructive operations keep their complete original
  // review surface. Never run a generic submit during a spoken confirmation.
  if (!filter && /\b(pay|payment|credit|invoice|withdraw|delete|remove|revoke|invite|refund|reverse|approve|cancel|publish|archive|void|issue|send)\b/i.test(label)) return null;
  return {text:[label+'?',...summary].join('\n'),pageAction:{...pageAction,manual:!filter}};
}

function pageHelp(root) {
  const list=items=>[...new Set(items)].slice(0,15).join(', ');
  const inputs=list(fields(root).map(fieldLabel));
  const buttons=list(controls(root).map(controlLabel));
  return {text:[
    inputs && 'Fields on this page — '+inputs+'. Say “Set '+inputs.split(',')[0]+' to …”.',
    buttons && 'Actions — '+buttons+'. Say “Press” followed by the button name.',
    'You can also ask about your records or say “Open” followed by a sidebar item.'
  ].filter(Boolean).join('\n')};
}

// Resolve the whole instruction before changing any input. Refer only to live,
// visible fields, never hidden IDs, operation keys, consent or credentials.
function formCommand(account,root,text) {
  if (/^(?:set|change)\s+(?:it|their|them|his|her|its|that|this|the current)\b/i.test(text)) return null;
  const entries=text.match(/^(?:fill(?: in)?|set|enter|change)\s+(.+)$/i)?.[1];
  if (!entries) return null;
  const available=fields(root);
  const edits=[];
  for (const part of entries.split(/\s*(?:;|,|\band\b)\s*(?=(?:[\p{L}\p{M} ]{1,40})(?:\s+to\s+|[:=]))/iu)) {
    const match=part.match(/^(?:set\s+)?(.+?)(?:\s+to\s+|\s*[:=]\s*)(.+)$/i);
    if (!match) return null;
    const [,name,value]=match;
    if (secret.test(name)) return {text:'Enter confidential details directly in the secure form.'};
    const matches=available.filter(el=>[fieldLabel(el),el.name,el.name?.replace(/([a-z])([A-Z])/g,'$1 $2')].some(n=>words(n)===words(name)));
    if (!matches.length && !edits.length && ownerIntent(text)) return null;
    if (matches.length!==1) return {text:matches.length?'More than one field is named '+name+'. Open the specific record or use the field directly.':
      'I can’t find an editable field named '+name+'. Ask “What can I do here?” for the current fields.'};
    const [node]=matches;
    if (edits.some(edit=>edit.node===node || edit.node.form!==node.form)) return {text:'Give me each field once, for one form at a time.'};
    let next=value.trim();
    if (node.options) {
      const options=[...node.options].filter(o=>!o.disabled);
      const option=options.find(o=>words(o.label)===words(next)||words(o.value)===words(next));
      if (!option) return {text:'For '+name+', choose '+options.slice(0,10).map(o=>o.label).join(', ')+'.'};
      next=option.value;
    } else {
      const input=node.cloneNode(false);
      input.value=next;
      if (input.value!==next || !input.validity.valid || (node.maxLength>=0 && next.length>node.maxLength))
        return {text:'Check the format for '+name+' before continuing.'};
    }
    edits.push({node,next,previous:node.value});
  }
  const label=edits.map(({node})=>fieldLabel(node)).join(', ');
  return {text:'Fill '+label+' on this page? You can check the form before saving.',
    pageAction:action(account,'Fill form',()=>{
      if (edits.some(({node,previous})=>!visible(node)||node.value!==previous))
        throw new Error('This form changed. Check the current values and try again.');
      for (const {node,next} of edits) {
        const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node),'value').set;
        setter.call(node,next);
        node.dispatchEvent(new Event('input',{bubbles:true}));
        node.dispatchEvent(new Event('change',{bubbles:true}));
      }
      edits[0].node.scrollIntoView({block:'center'});
    })};
}

function pageCommand(account,text) {
  const root=document.getElementById('main');
  if (!root) return null;
  if (pageQuestions.has(text.replace(/؟$/,'')) ||
      /^(?:what can (?:i|you) do (?:here|on this page)|show (?:page actions|fields|controls)|help me here)$/i.test(text)) return pageHelp(root);
  const form=formCommand(account,root,text);
  if (form) return form;
  const button=text.match(/^(?:press|click(?: on)?|tap|select|expand|collapse|open)\s+(?:the\s+)?(.+?)(?: button)?$/i)
    || text.match(/^(apply filters|next page|previous page|next|continue|submit|save)$/i);
  if (!button) return null;
  const options=controls(root).filter(el=>words(controlLabel(el))===words(button[1]));
  if (!options.length && /^open /i.test(text)) return null;
  if (options.length!==1) return {text:options.length?'There’s more than one matching action. Choose the row on the page first.':
    'That action isn’t available here. Ask “What can I do here?” for the visible actions.'};
  const [node]=options;
  const label=controlLabel(node);
  if (node.type==='submit') {
    const submit=submitAction(account,node);
    if (submit) return submit;
  }
  // Use the real page button and its existing validation. For submissions and
  // consequential actions take the user to the original control for review.
  const review=node.type==='submit' || /\b(?:delete|remove|send|revoke|invite|save|activate|pay|confirm|cancel|approve|reject|publish|issue|submit|restore|disable|archive|void|assign)\b/i.test(label);
  return {text:review?'Check the details on the page and confirm “'+label+'” there.':'Use “'+label+'” on this page?',
    pageAction:{manual:!review && node.tagName==='BUTTON',...action(account,review?'Review on page':label,()=>{
      if (!visible(node) || controlLabel(node)!==label) throw new Error('That control changed. Ask again to check the page.');
      node.scrollIntoView({block:'center'});
      if (review || node.tagName==='A' && !node.getAttribute('href').startsWith('#/distributor/'))
        requestAnimationFrame(()=>node.focus({preventScroll:true}));
      else node.click();
    })}};
}

// Staff use the same scoped list and dashboard reads as their normal work
// screens. No owner history, team directory or owner credentials are needed.
export function scopedReviewAllowed(account,{resource,operation,verb,actorRole}) {
  if (!actorRole || actorRole!==account.activeCompany?.role || !Object.hasOwn(ownerResources,resource)
      || resource==='employees' || !window.Operations.canRead(resource)) return false;
  if (operation==='create') return window.Operations.canCreate(resource);
  if (operation!=='update' || verb==='assign') return false;
  const permission={tasks:'tasks.own',contacts:'customers.manage',leads:'crm.manage',service:'service.manage',
    inventory:'inventory.manage',projects:'projects.manage',funding:'funding.manage'}[resource];
  return account.session.permissions.includes(permission);
}

export async function workspaceReply(account,prompt,signal,previous,pageRecord) {
  const intent=followUpRecord(prompt,previous,pageRecord) || ownerIntent(prompt);
  const read=path=>account.api('/companies/current/operations/'+path,'GET',undefined,{signal});
  if (intent?.kind==='section') return account.navAllowed(intent.path.split('?')[0])
    ? {text:'Open '+intent.label+' to continue.',actions:[intent]} : {text:'Your role doesn’t have access to this page.'};
  if (intent?.kind==='records' && intent.resource!=='employees') {
    const {resource,operation,value,status}=intent;
    const [label,slug]=ownerResources[resource];
    const path='/distributor/'+slug;
    if (!account.navAllowed(path)) return {text:'Your role doesn’t have access to these records.'};
    const review={resource,operation,value,verb:intent.verb,actorRole:account.activeCompany.role,companyId:account.activeCompany.id};
    const editable=scopedReviewAllowed(account,review);
    if (operation==='create') return editable ? {text:'Review the new '+label.toLowerCase()+' before saving.',review,
      actions:[{label:'Full form',path:'/distributor/new?kind='+resource}]} : {text:'Your role cannot create this record.'};
    let data;
    if (intent.recordId) {
      const {record}=await read('record/'+resource+'/'+encodeURIComponent(intent.recordId));
      data={items:[record],total:1};
    } else {
      const query=new URLSearchParams({search:value});
      if (intent.priority) query.set('priority',intent.priority);
      const view=['overdue','low','outstanding'].includes(status) || resource==='orders' && status==='pending';
      if (status) query.set(view?'view':'status',status);
      if (intent.due && !view) query.set('view',intent.due);
      data=await read('list/'+resource+'?'+query);
    }
    const rows=data.items.slice(0,5).map(row=>({
      id:row.id,label:row.label||row.name||row.title||row.reference||label,status:row.status||row.stage,revision:row.revision
    }));
    const single=data.total===1 && rows.length===1;
    if (editable && single && (value || intent.recordId)) review.target=rows[0];
    if (operation!=='read' && !editable) {
      return {text:'Open '+label.toLowerCase()+' details to review the actions available to your role.',
        actions:[{label:'Open '+label.toLowerCase(),path:single?'/distributor/record?kind='+resource+'&id='+rows[0].id:path}]};
    }
    return {source:'Company records',...editable&&{review},...single&&{match:{resource,id:rows[0].id}},text:[data.total+' matching records.',...rows.map(row=>
      [row.label,row.status].filter(Boolean).join(' · '))].join('\n'),
      actions:rows.map(row=>({label:row.label,path:'/distributor/record?kind='+resource+'&id='+row.id}))};
  }
  if (intent?.resource==='employees') return {text:'Employee records are managed in Team Management.',
    actions:[{label:'Team Management',path:'/distributor/team'}]};
  if (Object.values(vceoCopy['What needs my attention today?']).includes(prompt)) prompt='What needs my attention today?';
  if (/\b(?:summary|overview|priorities|attention|business|today)\b/i.test(prompt)) {
    const snapshot=dashboardSnapshot(await read('dashboard'),window.I18n.money);
    return buildReply(prompt,snapshot);
  }
  return pageHelp(document.getElementById('main'));
}

export function dashboardCommand(account,prompt,inPage) {
  if (!account.activeCompany) return null;
  const text=command(prompt);
  const destination=/^(?:open|go to|navigate to|take me to|switch to|bring up|visit)\s|(?:തുറക്കൂ|തുറക്കുക|തുറക്ക്|खोलो|खोलें|திறக்கவும்|திற)$/iu.test(text)
    && dashboardDestination(text,menu(account));
  if (destination) return {text:'Open '+destination.label+'?',pageAction:action(account,destination.label,()=>{
    if (!account.navAllowed(destination.path.split('?')[0])) throw new Error('Access changed. Reopen the dashboard.');
    account.navigate(destination.path);
  })};
  return inPage ? pageCommand(account,text) : null;
}
