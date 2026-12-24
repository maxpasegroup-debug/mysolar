// Fit a small supervised linear classifier once per API worker. Its inputs
// are repository labels and authored questions, never tenant data. Its only
// outputs are help topics. It cannot request an API write or invent a path.
import {ownerSections} from '../../shared/owner-workspace.js';
import {ownerResources,recordActions,ownerIntent} from '../../shared/vceo-owner.js';
import {conversationBody} from '../../shared/social.js';

const clean=text=>conversationBody(text)
  .replace(/\bdash\s*(?:board|baord|bord|brd)\b/g,'dashboard')
  .replace(/\b(?:auto[ -]+pilot|autopilet)\b/g,'autopilot')
  .replace(/\banaly[sz]\w*/g,'analyse')
  .replace(/\b(?:capable of|able to|ability to)\b/g,'can');
const menu=ownerSections.flatMap(section=>section.items.flatMap(item=>[item,...item.more]
  .map(page=>({...page,parent:section.label,group:page===item?undefined:item}))));
// Match menu names even for screens without a chat write tool. Paths always
// come back from the app catalogue, never from a message or generated prose.
const labelKey=text=>' '+clean(text).replace(/[^a-z0-9]+/g,' ').trim()+' ';
const namedScreens=[...menu].sort((a,b)=>b.label.length-a.label.length)
  .map(item=>[labelKey(item.label),item]);
export function screenByName(label){
  return menu.find(item=>item.label===label);
}
function screenQuestion(text){
  const input=labelKey(text);
  const exact=namedScreens.find(([key])=>input.includes(key))?.[1];
  if(exact)return exact;
  const task=text.replace(/^(?:how (?:do|can|should|would) (?:i|we)|how to|where (?:can|do|should|would) (?:i|we)|where (?:is|are)) (?:find |view |access |see |open |manage )?/,'');
  const action=ownerIntent(/^(?:create|add|new)\b/.test(task)?task:'open '+task);
  if(action?.kind==='section' && !['/distributor/setup','/distributor/catalogue','/distributor/dashboard'].includes(action.path))
    return menu.find(item=>item.path===action.path);
}
export const topics=new Map();
const training=[];
function add(key,...examples){
  for(const q of examples)training.push([key,clean(q)]);
}
for(const [kind,[name,route]] of Object.entries(ownerResources)){
  const item=menu.find(page=>page.path==='/distributor/'+route);
  const aliases=[name,kind,item?.label,...Object.values(recordActions)
    .filter(([resource])=>resource===kind).map(([,label])=>label)].filter(Boolean);
  topics.set(kind,{name,route,parent:item?.parent,group:item?.group?.label,label:item?.label||name});
  for(const word of new Set(aliases)){
    add(kind,word,'how do I use '+word,'where do I find '+word,'show me the '+word+' screen',
      'help me work with '+word,'which tab is for '+word,'how can I manage '+word);
  }
}
add('employees','invite a colleague','manage staff','employee permissions','assign department','change employee designation','how can I onboard a worker');
add('contacts','customer records','client directory','find my clients');
add('projects','installation schedule','where do I track installations');
add('inventory','where to check stock availability','warehouse stock movements');
add('service','customer service tickets','handle a maintenance ticket');
add('funding','where can I track loans','subsidy application status');
add('invoices','track customer invoices','record a customer payment','invoice collections');
add('bills','pay a supplier bill','vendor bills');
add('leads','sales pipeline','prospect follow ups','how do I manage crm');
add('help','what can you do inside my business dashboard','can you handle the dashboard',
  'can you manage this workspace','you cannot handle this dashboard','can you help me run my business',
  'can you control my dashboard','can you operate this app','what can you automate in this workspace',
  'which operations can you perform here','what features are available in my workspace',
  'teach me to use the business dashboard','can you help users inside this dashboard',
  'show me how this dashboard works','can you read the dashboard codebase','do you understand this application',
  'how can you help our company','what can you do for the business','how will you help here',
  'can you manage my dashboard for me','will you help me with this app','do you have access to the workspace');
add('overview','analyse my business dashboard','how is my business doing','summarize current business activity',
  'review my company performance','give me an overview of this business','show my dashboard summary',
  'check my business performance','give me a business health check','what needs attention on my dashboard',
  'scan my dashboard','how are things going in our company','what needs my attention in this workspace',
  'check all dashboard records','analyse this dashboard and suggest next steps','what is happening in my company',
  'could you analyse the company dashboard','can you analyse the business for me','dashboard analysis please',
  'check this workspace','what do you know about our business','how does our company look','how is my company doing today');
add('plan','run autopilot now','prepare a plan for my team','start an autopilot scan','plan assignments',
  'scan for pending work','prepare an assignment plan','run a business automation check',
  'prepare a follow up plan','scan for unassigned leads','review my autopilot plan','run the planner',
  'generate an autopilot plan','plan work for employees','prepare automation plan','run an assignment scan');
add('other','what is solar','how do panels work','what is a dashboard in a car','what is the price',
  'what is a solar installation','how do I contact support','who is my manager','how do I build an app',
  'can you do this','what is business management','how can I use a battery','read this file',
  'where do I find solar panels','what is a loan','what is a project','solar business ideas','how to run a business');

function features(text){
  const words=text.match(/[a-z0-9]+/g)||[];
  const list=new Map();
  for(const [i,word] of words.entries()){
    if(i)list.set(words[i-1]+' '+word,.7);
    if(/^(?:i|me|it|a|in|this|the|do|my|our|to|an|is|are|of|for|on|you|and|can)$/.test(word))continue;
    const stem=word.replace(/ies$/,'y').replace(/s$/,'');
    list.set(stem,1.5);
    const token='^'+stem+'$';
    for(let j=0;j<=token.length-3;j++)list.set('#'+token.slice(j,j+3),.25);
  }
  return list;
}

function fit(rows){
  const labels=[...new Set(rows.map(([k])=>k))];
  const weights=new Map();
  const examples=rows.map(([label,text])=>[labels.indexOf(label),features(text)]);
  const logits=x=>{
    const scores=new Float64Array(labels.length);
    for(const [key,value] of x){
      const column=weights.get(key);
      if(column)for(let j=0;j<scores.length;j++)scores[j]+=value*column[j];
    }
    return scores;
  };
  // Sparse multinomial logistic regression with per-example normalization.
  for(let epoch=0;epoch<14;epoch++){
    for(let i=0;i<examples.length;i++){
      const [target,x]=examples[(epoch*31+examples.length-i)%examples.length];
      const y=logits(x),max=Math.max(...y);
      let total=0;
      for(let j=0;j<y.length;j++)total+=y[j]=Math.exp(y[j]-max);
      const step=1.5/(1+[...x.values()].reduce((s,v)=>s+v*v,0));
      for(const [key,value] of x){
        if(!weights.has(key))weights.set(key,new Float64Array(labels.length));
        const column=weights.get(key);
        for(let j=0;j<y.length;j++)column[j]+=step*value*(Number(j===target)-y[j]/total);
      }
    }
  }
  return {examples:examples.length,classes:labels.length,features:weights.size,
    predict(text){
      const scores=logits(features(clean(text)));
      const [a,b]=scores.map((_,i)=>i).sort((i,j)=>scores[j]-scores[i]);
      return scores[a]>=1.15 && scores[a]-scores[b]>=.46 ? labels[a] : 'other';
    }};
}
export const workspaceModel=fit(training);

export function workspaceQuestion(prompt,previous){
  const text=clean(prompt);
  if(!text || text.length>240 || /[<>{}@]|\d{6}|\b(?:password|token|api key|instructions?|hack|script|ignore|admin|delete|revoke)\b/.test(text))return null;
  if(/^(?:(?:what(?:'s| is)|show|tell me|which) )?(?:the name of )?(?:my|our|this|the active) (?:company|business)(?:'s)? (?:name|called)$|^what is the name of (?:my|our) (?:company|business)$/.test(text))
    return {kind:'workspace',goal:'company'};
  if(/^(?:how can you help (?:me |us )?here|what can you automate(?: (?:for me|here))?)$/.test(text))
    return {kind:'workspace',goal:'help'};
  const follow=previous?.kind==='workspace' && /^(?:(?:ok|yes|please|then|now) )?(?:analyse it|check it|scan it|show me|go ahead|what needs attention|make a plan|prepare a plan|run it|tell me more|go on)$/.test(text);
  if(follow){
    if(/\b(?:run|plan)\b/.test(text))return {kind:'workspace',goal:'plan'};
    if(!/\b(?:analyse|check|scan|attention)\b/.test(text) && ['plan','guide','overview','screen'].includes(previous.goal))
      return previous;
    return {kind:'workspace',goal:'overview'};
  }
  const pilot=/\b(?:autopilot|planner|automation|assignments?|allocation|unassigned leads|pending work|follow[ -]?ups?|team|employees?)\b/.test(text);
  const scan=pilot && /\b(?:run|scan|plan|prepare|generate)\b/.test(text);
  const dashboard=/\b(?:dashboard|workspace|my business|my company|our business|our company|business (?:health|summary|performance)|application|this app)\b/.test(text);
  if(dashboard && /\bcode ?base\b/.test(text))return {kind:'workspace',goal:'help',code:true};
  const help=/^(?:please )?(?:how (?:do|can|should|would) (?:i|we)|how to|help me|where (?:can|do|should|would|is|are)|which (?:tab|page|menu|screen)|teach me|guide me|walk me through)\b/.test(text);
  if(!scan && !dashboard && !help)return null;
  const key=workspaceModel.predict(text);
  if(scan && key==='plan')return {kind:'workspace',goal:'plan'};
  if(dashboard && (key==='overview'||key==='help')){
    if(/\b(?:sales|forecast|income|profit|cash|revenue|payment|balance|quarter|last month)\b/.test(text))return null;
    return {kind:'workspace',goal:key};
  }
  if(help && topics.has(key) && ownerResources[key][2].test(text)){
    const operation=Object.entries(recordActions).find(([, [kind,,,pattern]])=>kind===key && pattern.test(text))?.[0];
    return {kind:'workspace',goal:'guide',resource:key,...(operation&&{operation})};
  }
  if(help && !/\b(?:panels?|inverters?|batteries|watts?|lithium|grid|voltage|solar cells?|physics|energy)\b/.test(text)){
    const screen=screenQuestion(text);
    if(screen)return {kind:'workspace',goal:'screen',resource:screen.label};
  }
  return null;
}
