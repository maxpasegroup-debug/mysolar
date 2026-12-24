// Only structured, server-calculated values can become business statements.
// Record bodies, links, user IDs, and previous generated answers stay in Node.
export const brainModel = 'ummukulsu-solar-v1';
const reportKinds = new Map([
  ['Business dashboard','dashboard'], ['Sales today','daily'], ['Sales','sales'],
  ['Automation','automation'], ['Workload','workload'], ['Delays','delays'], ['After-sales service','service']
]);
const aggregates = [
  ['contacts', /^Customer contacts: (\d+)\.$/, 'Customer contacts'],
  ['leads', /^New leads created in the last 7 days: (\d+)\.$/, 'Recent leads'],
  ['aged', /^Open leads created at least 14 days ago: (\d+)\.$/, 'Ageing leads'],
  ['projects', /^Projects past recorded schedule and not complete: (\d+)\.$/, 'Schedule delays'],
  ['quotes', /^Issued quotations with validity ending within 7 days: (\d+)\.$/, 'Expiring quotations'],
  ['enquiries', /^Open enquiries with no recorded distributor message: (\d+)\.$/, 'Unanswered enquiries'],
  ['purchases', /^Approved procurement lines with quantities still to receive: (\d+)\.$/, 'Incoming'],
  ['receivables', /^Outstanding issued invoice balances: (INR -?\d+\.\d{2})\./, 'Outstanding']
];
const aggregateLabels = new Set(['Current authorized application aggregate', 'Current application aggregate',
  'Application aggregate · quotations may exist', 'Application procurement record', 'Server-calculated financial aggregate']);

function describe({id, report, text, label}) {
  if (reportKinds.has(report?.title)) {
    const metrics = report.metrics.map(item=>({label:item.label,value:String(item.value)}));
    return {id,kind:reportKinds.get(report.title),metrics,start:report.period.from,end:report.period.to};
  }
  if (aggregateLabels.has(label)) {
    for (const [kind, pattern, name] of aggregates) {
      const value = pattern.exec(text)?.[1];
      if (value) return {id,kind,metrics:[{label:name,value}]};
    }
  }
  if (label === 'Owner dashboard team totals') {
    const match = /^Active employees excluding the owner: (\d+)\.(?: Overdue tasks: (\d+)\.)?$/.exec(text);
    if (match) {
      const metrics = [{label:'Employees excluding owner',value:match[1]}];
      if (match[2]) metrics.push({label:'Overdue tasks',value:match[2]});
      return {id,kind:'team',metrics};
    }
  }
  return null;
}

export function brainRequest({prompt, facts, questions, chat}) {
  if (!chat) return {model:brainModel,mode:'select',prompt,
    facts:facts.map(({id,text})=>({id,text,kind:'other',metrics:[]})),
    questions:questions.map(({id,text})=>({id,text}))};
  const mode = chat.customer ? 'customer' : chat.setup ? 'setup' : 'company';
  return {model:brainModel,mode,...(chat.welcome?{welcome:true}:{prompt}),language:chat.voiceLanguage || '',
    ...(chat.intent ? {intent:chat.intent}:{}),
    ...(chat.evidence ? {evidence:JSON.stringify(chat.evidence)}:{}),
    ...(chat.social ? {social:chat.social} : {}),
    ...(chat.voiceMode ? {live:true} : {}),
    history:chat.intent==='workspace'?[]:(chat.history || []).slice(-6).map(turn=>turn.question),
    facts:mode==='company' && !chat.social && !chat.evidence && !chat.intent ? facts.map(describe).filter(Boolean) : []};
}

// Avoid treating "balance" as an invoice name or a business health question
// as a registration check. Explicit record commands still go to the owner tools.
export function isBrainReport(prompt, intent) {
  if (intent?.kind==='section' && intent.path==='/distributor/automation')
    return /\b(?:failed|pending|status|summary|rules|autopilot)\b/i.test(prompt) && !/\b(?:open|navigate|go to)\b/i.test(prompt);
  if (intent?.kind==='setup' && !intent.change)
    return /\bbusiness (?:status|health)\b/i.test(prompt) && !/\b(?:setup|registration|approval|activation|account)\b/i.test(prompt);
  if (intent?.kind!=='records' || intent.operation!=='read') return false;
  if (intent.resource==='invoices') return /^(?:total )?balances?$/i.test(intent.value);
  return intent.resource==='leads' && intent.verb==='how many' && !/\bdue\b/i.test(prompt)
    && /\b(?:new|created|received|today)\b/i.test(prompt);
}
