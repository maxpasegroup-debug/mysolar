// These answers come from the registration wizard and the owner setup guide.
// They also work before the workspace has access to saved conversations.
const setupLink = {label:'Company setup',path:'/distributor/setup'};
const readable = value => value.replaceAll('_',' ');

export const addTeamQuestions = {
  hi:'टीम में सदस्य जोड़ें', ml:'ടീമിൽ ഒരാളെ ചേർക്കൂ', ta:'குழுவில் உறுப்பினரைச் சேர்',
  te:'బృందానికి సభ్యుడిని జోడించండి', kn:'ತಂಡಕ್ಕೆ ಸದಸ್ಯರನ್ನು ಸೇರಿಸಿ', bn:'দলে একজন সদস্য যোগ করুন',
  mr:'टीममध्ये सदस्य जोडा', gu:'ટીમમાં સભ્ય ઉમેરો', or:'ଦଳରେ ଜଣେ ସଦସ୍ୟ ଯୋଡ଼ନ୍ତୁ',
  pa:'ਟੀਮ ਵਿੱਚ ਮੈਂਬਰ ਸ਼ਾਮਲ ਕਰੋ', as:'দলত এজন সদস্য যোগ কৰক', ur:'ٹیم میں رکن شامل کریں'
};

export const openTaskQuestions = {
  hi:'मेरे खुले कार्य दिखाएँ', ml:'എന്റെ പൂർത്തിയാകാത്ത ജോലികൾ കാണിക്കൂ', ta:'என் நிலுவைப் பணிகளைக் காட்டு',
  te:'నా పెండింగ్ పనులను చూపించు', kn:'ನನ್ನ ಬಾಕಿ ಇರುವ ಕೆಲಸಗಳನ್ನು ತೋರಿಸಿ', bn:'আমার অসমাপ্ত কাজগুলো দেখান',
  mr:'माझी प्रलंबित कामे दाखवा', gu:'મારા બાકી કાર્યો બતાવો', or:'ମୋର ବାକି ଥିବା କାମଗୁଡ଼ିକ ଦେଖାନ୍ତୁ',
  pa:'ਮੇਰੇ ਬਾਕੀ ਕੰਮ ਦਿਖਾਓ', as:'মোৰ বাকী থকা কামবোৰ দেখুৱাওক', ur:'میرے زیر التوا کام دکھائیں'
};

export const salesWeekQuestions = {
  hi:"बिक्री के पहले हफ़्ते की योजना बनाएँ", ml:"ആദ്യ ആഴ്‌ചയിലെ വിൽപ്പന ആസൂത്രണം ചെയ്യൂ", ta:"முதல் வார விற்பனையைத் திட்டமிடு",
  te:"మొదటి వారం అమ్మకాలకు ప్రణాళిక రూపొందించండి", kn:"ಮೊದಲ ವಾರದ ಮಾರಾಟ ಯೋಜಿಸಿ", bn:"প্রথম সপ্তাহের বিক্রির পরিকল্পনা করুন",
  mr:"पहिल्या आठवड्याचे विक्री नियोजन करा", gu:"પ્રથમ અઠવાડિયાના વેચાણની યોજના બનાવો", or:"ପ୍ରଥମ ସପ୍ତାହର ବିକ୍ରି ଯୋଜନା କରନ୍ତୁ",
  pa:"ਪਹਿਲੇ ਹਫ਼ਤੇ ਦੀ ਵਿਕਰੀ ਦੀ ਯੋਜਨਾ ਬਣਾਓ", as:"প্ৰথম সপ্তাহৰ বিক্ৰীৰ পৰিকল্পনা কৰক", ur:"پہلے ہفتے کی فروخت کا منصوبہ بنائیں"
};

export const dashboardQuestions = {
  hi:"मैं अपना डैशबोर्ड कैसे सेट करूँ?", ml:"ഡാഷ്‌ബോർഡ് എങ്ങനെ സജ്ജമാക്കാം?", ta:"எனது டாஷ்போர்டை எப்படி அமைப்பது?",
  te:"నా డ్యాష్‌బోర్డ్ ఎలా ఏర్పాటు చేయాలి?", kn:"ನನ್ನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಹೇಗೆ ಹೊಂದಿಸಲಿ?", bn:"ড্যাশবোর্ড কীভাবে সাজাব?",
  mr:"माझा डॅशबोर्ड कसा सेट करू?", gu:"મારું ડૅશબોર્ડ કેવી રીતે સેટ કરું?", or:"ମୋ ଡ୍ୟାସବୋର୍ଡ କିପରି ସେଟ୍ କରିବି?",
  pa:"ਡੈਸ਼ਬੋਰਡ ਕਿਵੇਂ ਸੈੱਟ ਕਰਾਂ?", as:"মোৰ ডেশ্বব’ৰ্ড কেনেকৈ সজাম?", ur:"اپنا ڈیش بورڈ کیسے ترتیب دوں؟"
};

export function setupPromptReply(prompt) {
  if (/^plan my first sales week[.!?]*$/i.test(prompt) || Object.values(salesWeekQuestions).includes(prompt))
    return {text:'Monday, choose a service area and one solar offer. Tuesday, prepare a sample quote and a list of people who asked for details. Wednesday and Thursday, follow up and schedule site visits. Friday, review each enquiry and agree on the next step.'};
  if (/^how do I set up my dashboard[.!?]*$/i.test(prompt) || Object.values(dashboardQuestions).includes(prompt))
    return {text:'Open Company setup and check your business details, branding and service areas. Review team access and opening records, then submit the company for review. If you’ve already submitted it, you can check its status there.',actions:[setupLink]};
  return null;
}

export const setupQuestions = {
  hi:'मेरे खाते का सेटअप अभी किस चरण में है?',
  ml:'എന്റെ അക്കൗണ്ട് സജ്ജീകരണം ഇപ്പോൾ ഏത് ഘട്ടത്തിലാണ്?',
  ta:'என் கணக்கு அமைப்பு இப்போது எந்த நிலையில் உள்ளது?',
  te:'నా ఖాతా సెటప్ ఇప్పుడు ఏ దశలో ఉంది?',
  kn:'ನನ್ನ ಖಾತೆಯ ಸೆಟಪ್ ಈಗ ಯಾವ ಹಂತದಲ್ಲಿದೆ?',
  bn:'আমার অ্যাকাউন্ট সেটআপ এখন কোন পর্যায়ে আছে?',
  mr:'माझ्या खात्याचे सेटअप आता कोणत्या टप्प्यावर आहे?',
  gu:'મારા એકાઉન્ટનું સેટઅપ અત્યારે કયા તબક્કે છે?',
  or:'ମୋ ଆକାଉଣ୍ଟ ସେଟଅପ୍ ବର୍ତ୍ତମାନ କେଉଁ ପର୍ଯ୍ୟାୟରେ ଅଛି?',
  pa:'ਮੇਰੇ ਖਾਤੇ ਦਾ ਸੈੱਟਅੱਪ ਹੁਣ ਕਿਸ ਪੜਾਅ ਉੱਤੇ ਹੈ?',
  as:'মোৰ একাউণ্টৰ ছেটআপ এতিয়া কোনটো পৰ্যায়ত আছে?',
  ur:'میرے اکاؤنٹ کا سیٹ اپ ابھی کس مرحلے میں ہے؟'
};

export function setupIntent(prompt) {
  if (Object.values(setupQuestions).includes(prompt.trim())) return {kind:'setup'};
  const text = prompt.trim().replace(/\s+/gu,' ').toLowerCase();
  if (/\b(?:employee|customer|product|device|panel|inverter|solar system|team|staff|installation)\s+(?:set[ -]?up|onboarding|registration)\b/.test(text)) return null;
  if (/\b(?:edit|change|set|update|save|complete|fill)\b/.test(text)) {
    if (/\b(?:company|business) (?:profile|name|address|phone|email|details)\b/.test(text)) return {kind:'setup',change:'profile'};
    if (/\b(?:branding|logo|public identity|public profile)\b/.test(text)) return {kind:'setup',change:'branding'};
    if (/\b(?:service areas?|services|coverage)\b/.test(text)) return {kind:'setup',change:'business'};
  }
  const subject = /\b(?:set[ -]?up|on[ -]?boarding|registration|activation|company profile|business profile)\b/.test(text);
  const account = /\b(?:ac+ount|company|business|workspace)\b/.test(text);
  if (subject && /\b(?:submit|withdraw)\b/.test(text)) return {kind:'setup',change:text.includes('withdraw')?'withdraw':'submit'};
  if (subject && /\b(?:edit|change|review|update)\b.*\b(?:choices|decisions|preferences)\b/.test(text))
    return {kind:'setup',change:'decisions'};
  if (subject && /\b(?:status|progress|what|where|current|check|completed?|finished|done|left|remaining|pending|next|missing|ready|saved|stage|step|show|how far|details|approved|submitted|active)\b/.test(text)
      || account && /\b(?:status|activated|verified|approved|registered|pending|active yet|created yet)\b/.test(text) && !/\b(?:team|orders?|customers?|employees?|leads?|invoices?|tasks?|projects?|payments?)\b/.test(text)
      || /\b(?:create|register|set up|start|resume|finish)\s+(?:(?:a|my|our|the|new) )*(?:company|business account|company profile|registration)\b/.test(text)
      || /^(?:(?:my|our|company|account) )*(?:setup|registration|onboarding)[?.!]*$/.test(text)
      || /(?:അക്കൗണ്ട്|കമ്പനി|സെറ്റപ്പ്|खात|अकाउंट|कंपनी|सेटअप|கணக்கு|நிறுவன|அமைப்பு).*(?:സ്ഥിതി|സ്റ്റാറ്റസ്|നില|ബാക്കി|स्थिति|स्टेटस|बाकी|நிலை|மீதம்|ஸ்டேட்டஸ்)/u.test(text))
    return {kind:'setup'};
  return null;
}

const identifier = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]{0,79}$/u;

// Recognize the name/role/shift format used by older chats. Never use the
// contact details or freeform notes to look up, create or identify an account.
export function rosterDraft(text) {
  const fields = text.split(/[,;\n]/u).map(value=>value.trim().replace(/\s+/gu,' '));
  const [name,role,shift] = fields.slice(0,3).map(value=>value.replace(/^(?:name|role|shift)\s*[:=-]\s*/i,''));
  const labelled = /^name\s*[:=-]/i.test(fields[0]) && /^role\s*[:=-]/i.test(fields[1] || '');
  if (!name || !role || !identifier.test(name) || !identifier.test(role)) return null;
  if (!labelled && !(/shift/i.test(shift) || /^(?:day|night|morning|evening|afternoon|full time|part time)$/i.test(shift))) return null;
  return {name,role,shift:shift && /^[\p{L}\p{M} /-]{1,40}$/u.test(shift) ? shift : ''};
}

// Shared by saved chats and the local setup assistant. Resolve employee
// commands before a conversational provider can guess at account access.
export function teamIntent(prompt) {
  if (Object.values(addTeamQuestions).includes(prompt.trim().replace(/[.।!۔]+$/u,''))) return {kind:'add',name:''};
  const text = normalizeCommand(prompt)
    .replace(/^(?:(?:ok(?:ay)?|now|then|and|so|alright|hey|hi|ummu\w*|please|kindly|can you|could you|would you|help me|i want to|i need to|i would like to|how do i|how can i|how to)[ ,]+)+/i,'')
    .replace(/\bteam[ -]?(?:memeber|memebr|mamber|member)(s?)\b/gi,'team member$1');
  const command = text.match(/^(?:add|create|register|invite|save|onboard|insert|new|make)\s+(.+)$/i);
  if (command && !/\b(?:plan|guide|template|draft|example|checklist|strategy|advice|sample|script)\b/i.test(text.replace(/\S+@\S+/g,''))) {
    const subject = command[1].replace(/^(?:(?:a|an|the|my|our|new|another|one|company|ഒരു|एक|ஒரு) )*/iu,'');
    const toTeam = subject.match(/^(.+?)\s+to (?:my |our |the )?team\b(.*)$/i);
    const member = subject.match(/^(?:employees?|staff(?: members?)?|team members?|workers?|members?|roster)\b(.*)$/i);
    if (member || toTeam && identifier.test(toTeam[1]) && !ownerIntent('add '+toTeam[1])) {
      const details = member ? member[1] : toTeam[1]+toTeam[2];
      const role = details.match(/\b(?:as (?:an? )?|role[ :=]+)([\p{L}\p{M} /-]+)/iu)?.[1].split(/\s+(?:with|email|phone|mobile)\b/i)[0].trim();
      const person = details.trim().replace(/\S+@\S+/g,'').replace(/^[,:-]?\s*name\b[\s:=]*/i,'')
        .replace(/(?:^|\s)(?:as|role|to|in|into|for (?:my|our|the) (?:company|business|team))\b.*/i,'');
      const name = ownerIntent('add employee '+person)?.value;
      return {kind:'add',name:name && identifier.test(name)?name:'',...role && {role}};
    }
  }
  const draft = rosterDraft(prompt);
  if (draft) return {kind:'draft',draft};
  if (/^(?:list|show|view|review|check) (?:my |the |our )?team plan$/i.test(text)) return {kind:'team'};
  if (/\b(?:employees?|staff|team members?|roster|workers?)\b/i.test(text) &&
      /\b(?:how many|count|headcount|available|availability|present|attendance|on duty|working now|total)\b/i.test(text) &&
      !/\b(?:yesterday|tomorrow|last|next|should|need|hire|forecast|target)\b/i.test(text))
    return {kind:'team'};
  return null;
}

export function employeeReview(companyId,intent) {
  return {companyId,resource:'employees',operation:'create',value:intent.draft?.name||intent.name||''};
}

export function registrationReply(draft,intent={}) {
  const steps = ['Company details','Location','Listing','Products','Team','Review'];
  const saved = draft?.fields?.name?.trim();
  const adding = intent.kind==='add' || intent.kind==='draft' ||
    (intent.resource==='employees' && intent.operation==='create');
  const showTeam = intent.kind==='team' || (intent.resource==='employees' && intent.operation==='read') ||
    (intent.kind==='section' && intent.path==='/distributor/team');
  if (adding || showTeam) {
    const count = draft?.team?.reduce((sum,row)=>sum+row.count,0)||0;
    const plan = saved ? saved+'’s private team plan' : 'Your private team plan';
    const name = intent.draft?.name || intent.name || intent.value || '';
    const text = adding
      ? 'Choose a role to add '+(name||'a member')+' to '+(saved?saved+'’s':'your')+' private team plan.'
      : plan+' has '+count+' planned '+(count===1?'position':'positions')+'.';
    return {source:'MY SOLAR',text:text+' You can create employee profiles and send invitations after registration.',
      review:{companyId:null,resource:'setup',operation:'draft',section:'team',value:adding?name:'',
        roleHint:intent.draft?.role||intent.role||''},
      actions:[{...setupLink,label:draft?'Resume registration':'Start registration'}]};
  }
  const step = draft?.flowVersion===3 ? steps[draft.step] : null;
  const progress = draft ? 'Your private registration draft'+(saved?' for '+saved:'')+' is saved.'+
    (step?' Resume at step '+(draft.step+1)+' of '+steps.length+' ('+step+').':' Open setup to review it.')
    : 'There’s no saved registration draft. Start with your company details.';
  return {source:'MY SOLAR',text:'Your business email is verified. No company has been created yet. '+progress,
    review:{companyId:null,resource:'setup',operation:'draft'},
    actions:[{...setupLink,label:draft?'Resume registration':'Start registration'}]};
}

export function guideReply({company,guide},change) {
  const remaining = guide.steps.filter(step=>['todo','later','pending'].includes(step.state));
  const next = remaining.find(step=>step.state==='todo') || remaining[0];
  const lines = [
    company.name+' · '+readable(company.lifecycle)+'. '+guide.completed+' of '+guide.total+' setup steps complete.',
    'Marketplace review · '+readable(company.marketplace_status)+'. The storefront is '+(company.storefront_published?'published':'unpublished')+'.'
  ];
  for (const [state,label] of [['todo','Still to do'],['pending','Pending'],['later','Deferred']]) {
    const names = remaining.filter(step=>step.state===state).map(step=>step.title);
    if (names.length) lines.push(label+' — '+names.join(', ')+'.');
  }
  if (company.lifecycle==='pending_review') lines.push('Your submission is awaiting review.');
  else if (company.lifecycle==='suspended') lines.push('Only a platform operator can reactivate this company.');
  else if (next) lines.push(next.detail);
  const actions = [setupLink];
  if (next) actions.push({path:next.url,label:next.title});
  const operation = change || 'decisions';
  const allowed = guide.canManage && (operation==='decisions' ||
    (['profile','branding','business'].includes(operation) && company.lifecycle!=='pending_review') ||
    (operation==='withdraw' && company.lifecycle==='pending_review') ||
    (operation==='submit' && ['draft','onboarding'].includes(company.lifecycle)));
  if (change && !allowed) lines.push('This action is unavailable at the current setup stage.');
  return {source:'Company records',text:lines.join('\n'),actions,
    ...(allowed && {review:{companyId:company.id,resource:'setup',operation}})};
}

// Closed set of destinations. No URL, HTTP method or permission comes from the model.
export const ownerResources = {
  purchases:['Purchase order','procurement',/\bpurchase orders?\b|\bpurchases?\b|\bprocurement\b/i],
  bills:['Supplier bill','payables',/\b(?:supplier )?bills?\b|\bpayables?\b/i],
  service:['Service request','service',/\b(?:service (?:requests?|tickets?)|tickets?)\b/i],
  employees:['Employee','team',/\b(?:employees?|team members?|staff|workers?)\b/i],
  tasks:['Task','tasks',/\btasks?\b/i],
  projects:['Project','projects',/\b(?:projects?|installations?)\b/i],
  leads:['Lead','crm',/\b(?:leads?|opportunit(?:y|ies)|crm)\b/i],
  orders:['Order','orders',/\borders?\b/i],
  inventory:['Stock item','inventory',/\b(?:inventory|stock)(?: items?)?\b/i],
  suppliers:['Supplier','suppliers',/\b(?:suppliers?|vendors?)\b/i],
  invoices:['Invoice','accounts',/\binvoices?\b/i],
  funding:['Funding application','funding',/\b(?:funding|loans?|subsid(?:y|ies))(?: applications?)?\b/i],
  contacts:['Customer','customers',/\b(?:customers?|contacts?|clients?)\b/i]
};

const destinations = [
  ['Quotation templates','templates',/quotation templates?/], ['Service areas','service-areas',/service areas?/],
  ['Business reports','reports',/business performance/], ['Audit log','audit',/activity history/],
  ['Automation','automation',/reminders?/], ['Service contracts','service-contracts',/maintenance plans?/],
  ['Work reports','work-reports',/work updates?/], ['Marketplace leads','marketplace-leads',/my solar enquiries/],
  ['Customer import','import',/import customers?/], ['Account security','account-security',/account security/],
  ['Quotations','quotations',/quotations?|quotes?/], ['Enquiries','leads',/enquir(?:y|ies)|inquir(?:y|ies)/],
  ['Team management','team',/team|roles?|permissions?|departments?|designations?|branches|attendance|payroll|invitations?/],
  ['Company setup','setup',/company|onboarding|setup/], ['Branding','branding',/branding|logo/],
  ['Catalogue','catalogue',/catalogue|catalog|products?/], ['Offers','offers',/offers?/],
  ['Business reports','reports',/reports?|analytics/], ['Automation','automation',/automation|workflows?/],
  ['Subscriptions','subscription',/subscription|plans?|billing/], ['Audit log','audit',/audit|activity log/],
  ['Service areas','service-areas',/coverage|service areas?/], ['Settings','settings',/settings|profile/],
  ['Notifications','notifications',/notifications?/], ['Partners','partners',/partners?/],
  ['Business overview','dashboard',/dashboard/], ['Sales booster','sales-booster',/sales booster/],
  ['Field work','field',/field work/], ['Work reports','work-reports',/work reports?/],
  ['Equipment','equipment',/equipment/], ['Service contracts','service-contracts',/service contracts?/],
  ['Customer import','import',/import/], ['Website','website',/website/], ['Templates','templates',/templates?/],
  ['Public profile','public-profile',/public profile/], ['White label','white-label',/white label|domains?/],
  ['Marketplace leads','marketplace-leads',/marketplace leads?/], ['Activation','activate',/activation/]
];

// Domain-specific actions only prepare a live review. Permissions are checked
// again on the domain endpoint when the user confirms.
export const recordActions = {
  adjustment:['inventory','Record stock movement','inventory.adjust',/\b(?:adjust|increase|decrease|opening stock|stock movement|stock adjustment)\b/i],
  collection:['invoices','Record invoice collection','finance.manage',/\b(?:payment|collection|receipt|received|collect)\b/i],
  payment:['bills','Record supplier payment','finance.manage',/\b(?:payment|paid|pay)\b/i],
  advance:['orders','Record order advance','finance.manage',/\badvance\b/i],
  expense:['projects','Record project expense','finance.manage',/\bexpense\b/i],
  creditNote:['invoices','Record credit note','finance.manage',/\bcredit note\b/i],
  credit:['contacts','Review customer credit','finance.manage',/\bcredit (?:hold|limit|status|terms)\b/i],
  milestone:['projects','Update milestone','projects.progress',/\bmilestone\b/i]
};

export function normalizeCommand(prompt) {
  let text=prompt.trim().replace(/\s+/gu,' ').replace(/[?.!]+$/,'');
  if (Object.values(openTaskQuestions).includes(text)) return 'List my open tasks';
  const translated=[
    [/^(?:എന്റെ |ഞങ്ങളുടെ |मेरे |என் )?/u,''],
    [/(?:കസ്റ്റമർ|ഉപഭോക്താ|ग्राहक|कस्टमर|வாடிக்கையாளர்)[\p{M}\p{L}]*/gu,'customer'],
    [/(?:ടാസ്ക്|ടാസ്ക|ടാസ്‌ക്|ജോലിക|टास्क|कार्य|பணிகள்|பணி)[\p{M}\p{L}]*/gu,'task'],
    [/(?:ഇൻവോയ്സ്|ഇൻവോയിസ|इनवॉइस|விலைப்பட்டியல்)[\p{M}\p{L}]*/gu,'invoice'],
    [/(?:സ്റ്റോക്ക്|स्टॉक|கையிருப்பு)[\p{M}\p{L}]*/gu,'stock'],
    [/(?:ഓർഡർ|ऑर्डर|ஆர்டர்)[\p{M}\p{L}]*/gu,'order'],
    [/(?:ജീവനക്കാ|कर्मचारी|ஊழியர்)[\p{M}\p{L}]*/gu,'employee']
  ];
  const verb=text.match(/\s+(കാണിക്കൂ|കാണിക്കുക|കാണിക്കാമോ|ദയവായി കാണിക്കുക|ചേർക്കുക|ചേർക്കൂ|दिखाओ|दिखाएं|दिखाइए|जोड़ो|जोड़ें|காட்டு|காண்பி|சேர்)$/u);
  if (verb) {
    let rest=text.slice(0,verb.index);
    for (const [pattern,value] of translated) rest=rest.replace(pattern,value);
    text=(/^(?:ചേർ|जोड़|சேர்)/u.test(verb[1])?'add ':'list ')+rest.trim();
  }
  return text.replace(/^(?:could you |please )?(?:remind me to|make a reminder to|create a reminder to)\s+/i,'create task ')
    .replace(/^(?:please )?(?:i need|i want|i would like) (?:a |an )?(?:new )?(task|customer|lead|invoice|order|project|supplier)\b/i,'create $1')
    .replace(/^(?:please )?(?:pull up|bring up|tell me about|give me a list of|let me see|what about)\s+/i,'show ');
}

// A short follow-up may refer only to one unambiguous result from this
// scoped conversation, or to a record explicitly referenced on the open page.
export function followUpRecord(text,previous,page) {
  const subject=text.match(/^(edit|rename|update|change|set|mark|complete|assign|cancel|delete|remove|issue|approve|show|add (?:a )?note to)\s+(it|him|her|his|its|their|them|that|this|the current)\b(.*)$/i);
  if (!subject) return null;
  const [,verb,reference,details]=subject;
  const match=/^(this|the current)$/i.test(reference) && page ? page : previous;
  if (!match || !Object.hasOwn(ownerResources,match.resource) || match.resource==='employees') return null;
  const label=ownerResources[match.resource][0];
  const named=ownerIntent(verb+' '+details);
  if (named?.resource && named.resource!==match.resource) return null;
  const action=ownerIntent(verb+' '+label+' '+details);
  if (action?.resource===match.resource && action.operation!=='create')
    return {...action,recordId:match.id,value:''};
  return null;
}

export function ownerIntent(prompt) {
  const text = normalizeCommand(prompt);
  if (/^(?:what (?:can you do|are your capabilities)|(?:show |list )?(?:owner actions|available commands|chat commands))\??$/i.test(text)) return {kind:'capabilities'};
  const command = text.match(/^(?:(?:hey|hi|ummu\w*|please|can you|could you|would you|help me|i want to|i need to|i need you to|i want you to|let me|i would like to|will you|kindly)[ ,]+)*(record|log|adjust|increase|decrease|collect|pay|rename|close|resolve|finish|add|create|register|new|make|save|invite|edit|update|change|set|mark|complete|assign|approve|issue|delete|remove|cancel|archive|void|revoke|show|list|get|fetch|find|search|open|view|display|check|how many|count|what are|what is|give me|read|look up|manage|import|send|publish)\b\s*(.*)$/i);
  if (!command) return null;
  const verb = command[1].toLowerCase(), rest = command[2];
  if (/\b(?:plan|strategy|example|checklist|summary|ideas|advice|sample|script|draft a)\b/i.test(rest)) return null;
  if (/^(what is|what are)$/.test(verb) && !/\b(?:my|our|current|saved|company)\b/i.test(rest)) return null;
  const create = /^(add|create|register|new|make|save)$/.test(verb);
  const section = destinations.map(([label,path,pattern])=>({label,path,index:rest.toLowerCase().search(new RegExp('\\b(?:'+pattern.source+')\\b'))}))
    .filter(item=>item.index>=0).sort((a,b)=>a.index-b.index)[0];
  const found = Object.entries(ownerResources).map(([key,[,,pattern]])=>({key,match:rest.match(pattern)}))
    .filter(entry=>entry.match).sort((a,b)=>a.match.index-b.match.index)[0];
  if (section && section.path==='account-security') return {kind:'section',path:'/account-security',label:section.label};
  if (section && (!found || section.index<found.match.index && !/^(my |our |the )?company /i.test(rest))) {
    const path = create && section.path==='quotations' ? 'quotation/new' : section.path;
    return {kind:'section',path:'/distributor/'+path,label:section.label};
  }
  if (!found) return null;
  const {key:resource,match} = found;
  const remove = /^(delete|remove|cancel|archive|void|revoke)$/.test(verb);
  const special=/^(?:record|log|adjust|increase|decrease|collect|pay|edit|set|change|update|issue|add|mark|complete|create)$/i.test(verb)
    && Object.entries(recordActions).find(([, [kind,,,match]])=>kind===resource && match.test(text))?.[0];
  const operation = special || (remove && /\b(?:files?|attachments?|documents?)\b/i.test(rest) ? 'deleteFile'
    : remove ? 'remove' : /\b(?:note|notes)\b/i.test(rest) && create ? 'note' : create ? 'create'
    : /^(edit|update|change|set|mark|complete|assign|approve|issue|rename|resolve|finish|close)$/.test(verb) ? 'update' : 'read');
  const value = rest.slice(match.index+match[0].length)
    .replace(/^(?:\s*(?:named|called|titled|for|with name|by name)\b)?[\s:=-]*/i,'')
    .replace(/['’]s\b/i,'')
    .replace(/\s+(?:high|low|normal|urgent) priority\b.*/i,'')
    .replace(special?/^(?:expense|milestone|advance|payment|collection|credit note|adjustment|movement|credit limit|credit status|credit hold)\s*(?:(?:on|for|of|from)\s+)?/i:/^$/, '')
    .replace(/(?:^|\s)(?:with\s+)?(?:phone|email|mobile|due|priority|status|file|attachment|document|sku|warehouse|threshold|quantity|reference|reason|notes?|billing address|service address|description|follow[ -]?up|next action|location|amount|interest|source|institution|programme)\b.*/i,'')
    .replace(special?/\s+(?:by|on|of|for|credit limit|milestone|expense|advance|payment|collection|credit note|via)\b.*/i:/^$/,'')
    .replace(operation==='read'?/^(?:that are |which are )?(?:open|pending|completed|overdue|in progress|blocked|active|inactive|cancelled|issued|draft|closed|outstanding|today|due today|low)\s*$/i:/^$/,'')
    .replace(operation==='create'?/\s+(?:\+?\d[\d ()-]{6,}|[^\s@]+@[^\s@]+\.[^\s@]+).*$/i:/\s+(?:to|as|with)\b.*/i,'')
    .split(/[,;]/)[0].replace(/\s+(?:with|and|with a|is|at|on|of)$/i,'').replace(/\s+(?:today|tomorrow)$/i,'').replace(/^(?:today|tomorrow|now|please|available|do (?:we|i) have.*)$/i,'').trim().slice(0,100);
  const status = resource==='inventory' && /\blow\b/i.test(rest) ? 'low'
    : operation==='read' && !['contacts','inventory','bills','suppliers'].includes(resource)
    ? rest.match(/\b(?:open|pending|completed|overdue|in progress|blocked|active|inactive|cancelled|issued|draft|closed|outstanding)\b/i)?.[0]?.toLowerCase().replace(' ','_') : undefined;
  const priority=operation==='read' && ['tasks','leads','service'].includes(resource) && rest.match(/\b(high|low|normal|urgent)(?: priority)?\b/i)?.[1]?.toLowerCase();
  const due=operation==='read' && rest.match(/\b(?:due |scheduled for |expected |follow up )?(today|tomorrow)\b/i)?.[1]?.toLowerCase();
  return {kind:'records',resource,operation,value,verb,status,...priority&&{priority},...due&&{due}};
}
