import {conversationBody} from './social.js';
import {localChatIntent} from './chat-intent.js';

// Match programming syntax separately from business uses of the word "code".
// This also catches examples in older replies and unexpected provider output.
export function containsProgram(text) {
  if (typeof text !== 'string') return false;
  return /(?:`{3,}|~{3,})[ \t]*(?:python\d*|py|js|jsx|ts|tsx|java(?:script)?|typescript|html|css|sql|bash|sh|php|ruby|cpp|c|go|rust|kotlin|swift)\b/iu.test(text)
    || /\b(?:def\s+\w+\s*\([^)]*\)\s*:|function\s+\w+\s*\([^)]*\)\s*\{|(?:const|let|var)\s+\w+\s*=)/u.test(text)
    || /\b(?:console\.log|print|printf)\s*\(\s*[^)]|#include\s*[<"]|public\s+static\s+void\s+main\b/u.test(text)
    || /\bSELECT\s+[\w.*, ]+\s+FROM\s+\w+|\bselect\s+\*\s+from\s+\w+/u.test(text);
}

export function codingRequest(prompt) {
  const text = prompt.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
  if (/\b(?:hack(?:ing)?|crack(?:ing)?|exploit|steal|brute[- ]?force|phishing|malware)\b/u.test(text) &&
      /\b(?:script|code|tool|tutorial|how|password|wi[- ]?fi|account|steps)\b/u.test(text))return true;
  if (containsProgram(prompt)) return true;
  if (/\b(?:you|u) (?:can(?:['’]?t|not| not) )?(?:code|program)(?: in (?:python|javascript|java))?[?!.]*$/u.test(text)) return true;
  if (/\b(?:source code|pseudocode|coding|programming|code snippet|sql query|shell script|bash script)\b/u.test(text)) return true;
  const language = /\b(?:python\d*|javascript|typescript|java|html|css|php|ruby|kotlin|node\.?js|sql|rust|golang|js|cpp)\b|\bc(?:\+\+|#)|പൈത്തൺ|പൈഥോൺ|പൈത്തോൺ|पायथन|பைதான்/u;
  const task = /\b(?:codes?|programs?|script|function|snippet|write|implement|debug|compile|using|learn|example|loop|algorithm)\b|കോഡ്|പ്രോഗ്രാം|എഴുത|कोड|प्रोग्राम|குறியீடு|கோடு/u;
  if (language.test(text) && (task.test(text) || /\bin (?:python|javascript|java|c\+\+|sql)\b/u.test(text))) return true;
  if (/\b(?:can you|please) code (?:a|an|this|it|me)\b|കോഡ് എഴുത|കോഡിങ്|കോഡിംഗ്|പ്രോഗ്രാം എഴുത|कोड लिख|प्रोग्राम लिख/u.test(text)) return true;
  if (/\bcodes? (?:of conduct|for (?:my |the )?(?:orders?|invoices?|accounts?|customers?|login|verification|discounts?|products?))\b/u.test(text)) return false;
  return /\b(?:write|generate|debug|rewrite|implement|run|fix|show me|give me|i need|i want) (?:me )?(?:(?:a|an|some|this|my|the|simple|sample|short|example|c) )*(?:codes?|programs?)\b/u.test(text);
}

// Only a short follow-up can inherit a subject. A new request must go through
// its own business, customer or solar checks, even when it contains "why".
export function assistantTopic(prompt,previous) {
  const text=conversationBody(prompt).replace(/^(?:(?:ok(?:ay)?|but|then|so|please|ummu\w*) )+/u,'')
    .replace(/ (?:please|ഉമ്മു)$/u,'');
  const aboutCode=previous==='coding' || previous==='codingReason';
  const why=/^(?:why(?: is that| not| (?:can't|cant|cannot|can not|won't|wont) you(?: do (?:that|it))?)?|how come|what do you mean|എന്തുകൊണ്ട്|എന്താ കാരണം|എന്താ പറ്റാത്തത്|enthukondu|enthukond|entha karanam)$/u.test(text);
  if (codingRequest(prompt)) {
    if (/^(?:why\b|how come\b|what stops you\b|enthukond)|എന്തുകൊണ്ട്|എന്താ പറ്റാത്തത്/u.test(text) && !containsProgram(prompt)) return 'codingReason';
    return 'coding';
  }
  if (aboutCode && (why || /^(?:why (?:no |not )?(?:python|codes?)|you can'?t|really|are you sure|എന്താ|എന്തേ)$/u.test(text)))
    return previous==='coding' ? 'codingReason' : 'purpose';
  const normalized=text.replace(/\bdash\s*(?:board|baord|bord|brd)\b/g,'dashboard');
  // Keep questions about this installation local, including leading or
  // contradictory questions. The writer receives runtime facts separately.
  if (/\b(?:qwen\w*|alibaba|chatgpt|openai|llama|gemini)\b/u.test(text) &&
      /\b(?:your?|u|ummu\w*|assistant|model|using|powered|run on|based on)\b/u.test(text) ||
      /\b(?:your|underlying|base|which|what|the|what type of) (?:actual |real |current )?(?:ai |language |base |underlying )?(?:model|llm|ai engine)\b/u.test(text) &&
      /\b(?:you|your|ummu\w*|assistant)\b/u.test(text) && !/\b(?:panel|inverter|product|battery|forecast|price)\b/u.test(text) ||
      /\b(?:you|ummu\w*)\b.*\b(?:custom (?:built|made|developed|trained|ai)|from scratch|fully custom|proprietary ai)\b/u.test(text) ||
      previous==='modelOrigin' && /^(?:really|are you sure|fully custom|which model|what model|how about qwen)$/u.test(text))return 'modelOrigin';
  if(/^(?:what(?:'s| is)|explain|tell me about) (?:the )?qwen(?: ai)?$/u.test(text))return 'baseModel';
  if (/\b(?:learn\w*|learnt|trained|training|sources?|know\w*|information|data|facts)\b/u.test(text) &&
      /\b(?:you|your|ummu\w*)\b/u.test(text) && /\b(?:solar|pv|photovoltaics?)\b/u.test(text) &&
      /\b(?:where|sources?|training data|learned|learnt|trained)\b/u.test(text))return 'solarSources';
  if (/^(?:(?:what|which) (?:business )?(?:dashboard|workspace|app|platform) am i (?:in|using|on)|what name is this (?:dashboard|workspace|app))$/u.test(normalized))return 'workspaceName';
  if (/\b(?:dashboard|workspace|platform|app)\b/u.test(normalized) &&
      /^(?:(?:tell me|what(?:'s| is)|which|name|where am i|can you tell me) )/.test(normalized) &&
      /^(?:.{0,22} )?(?:this|my|our|the|your) (?:business |owner |current )?(?:dashboard|workspace|platform|app)(?: name| called| named| am i (?:using|in|on))?$|(?:name of|call) (?:this|my|the) (?:business )?(?:dashboard|workspace|platform|app)$/u.test(normalized))return 'workspaceName';
  if (/^(?:what(?:'s| is| are)|explain|tell me about|define) (?:a |an |the )?(?:human )?(?:heart|anatomy|hacking|wifi hacking|medicine|cancer|diabetes|football|cricket|astrology)$/u.test(text))return 'outsideScope';
  // These tags describe the question, never the answer. Quoted claims about
  // training are untrusted, even when the user is quoting an older reply.
  const generation=/\b(?:pre[ -]?(?:defined|written|fed|programmed)|hard[ -]?coded|scripted|canned|fixed (?:answers?|replies)|trained intelligence|generat(?:e|ed|ing) (?:your )?(?:answers?|replies))\b/u;
  if (generation.test(text) && /\b(?:you|your|ummu\w*|replies|answers?)\b/u.test(text)
      && !/\b(?:products?|customers?|invoices?|orders?|leads?|templates?|campaigns?)\b/u.test(text))
    return /\b(?:said|sayed|told|earlier|previously|contradict\w*)\b/u.test(text) ? 'correction' : 'generation';
  if (['generation','correction'].includes(previous) && /^(?:why (?:did you say|you said|say) (?:that|so)|are you sure|really|is that true)$/u.test(text)) return 'correction';
  if (/^(?:what (?:are )?(?:the |your )?(?:limits|limitations|restrictions)(?: of you| do you have)?|what (?:can'?t|cannot|can not) you (?:do|access))$/u.test(text)) return 'limits';
  if (/^where (?:from )?(?:are )?you (?:talking|speaking|chatting|replying)(?: (?:to|with) me)?(?: from)?$/u.test(text)) return 'location';
  if (/^what (?:are |is )?(?:solar )?knowledge? (?:do )?you have (?:about|on) solar(?: energy)?$/u.test(text)) return 'solarKnowledge';
  if (/^why (?:developed|created|made|trained|built) you$/u.test(text)
    || (previous==='creator' && /^(?:for why|what for|for what(?: purpose)?|why so)$/u.test(text))) return 'purpose';
  if (/^why (?:(?:did|do|does|is|are|has|have) )?(?:(?:the |your )?(?:developers?|creators?|team|my solar)|they|people) (?:train(?:ed|ing)?|creat(?:e|ed|ing)|buil(?:d|t|ding)|made|make|design(?:ed)?|develop(?:ed)?) you(?: (?:for|like this|this way))?$/u.test(text)
      || /^(?:why (?:were|are) you (?:trained|created|built|made|designed|developed)|what (?:were|are) you (?:trained|created|built|made|designed|developed) (?:for|to do)|why (?:do you exist|are you here)|what(?:'s| is) your (?:purpose|role|job|mission))$/u.test(text)
      || /(?:എന്തിനാ|എന്തിന്).*(?:പരിശീലിപ്പി|ഉണ്ടാക്കി|നിർമ്മി|ട്രെയിൻ)|(?:നിന്റെ|നിങ്ങളുടെ) (?:ജോലി|ഉദ്ദേശം)|enthina.*(?:train|undaakki|undakki)/u.test(text)) return 'purpose';
  if (/^(?:who (?:trained|created|built|made|developed|designed) you|who(?:'s| is) your (?:developer|creator|maker))$/u.test(text)
      || /(?:ആരാ|aara).*(?:പരിശീലിപ്പി|ഉണ്ടാക്കി|നിർമ്മി|ട്രെയിൻ|train|undakki)/u.test(text)) return 'creator';
  if (/^(?:how (?:were you trained|did you learn|(?:did|do) .+ train you)|what (?:were you trained on|did you learn)|do you (?:learn from|train on) (?:my|our|these) (?:messages|chats|conversations))$/u.test(text)) return 'training';
  if (/^(?:are you (?:a |an )?(?:real person|human|bot|robot|ai|chatbot)|നീ മനുഷ്യനാണോ|നീ എഐ ആണോ)$/u.test(text)) return 'human';
  if (/^(?:(?:can|could|would) you (?:please )?)?(?:(?:tell me )?(?:who (?:are|r) you|who you are|what(?:'s| is) your name|what your name is)|introduce (?:yourself|your self)|tell me (?:a bit |more )?about yourself|what should i call you|what are you called|your name|നീ ആരാ(?:ണ്)?|നിന്റെ പേരെന്താ|nee aara)(?: exactly| again)?$/u.test(text)) return 'identity';
  if (/^(?:what (?:else |all )?(?:can|do|could) you (?:actually )?(?:do|help(?: me| us)? with)(?: then| for me| here)?|how can you help(?: me| us)?|what are your (?:skills|capabilities|abilities)|നിനക്ക് എന്തൊക്കെ ചെയ്യാൻ (?:കഴിയും|പറ്റും)|ninakk? entha cheyyan pattum)$/u.test(text)) return 'abilities';
  if(/^(?:(?:(?:can|could|would) you )?(?:tell me|explain|show me|help me understand) (?:more )?about your (?:abilities|features|capabilities|skills|functions)|(?:i (?:need|want)|can i (?:get|have)) (?:some |your )?help|what (?:are )?your (?:features|functions))$/u.test(text))return 'abilities';
  if(localChatIntent(prompt)==='identity')return 'identity';
  if (/^(?:i(?:'m| am) (?:good|fine|great|doing (?:well|good))|doing well|pretty good|sugham|സുഖമാണ്)(?:,? thanks)?$/u.test(text)) return 'doingWell';
  if (/^(?:you (?:didn'?t|don'?t) (?:get|understand) (?:it|me)|that'?s not what i (?:meant|asked)|wrong answer|you misunderstood(?: me)?|അങ്ങനെയല്ല|അതല്ല ചോദിച്ചത്)$/u.test(text)) return 'misunderstood';
  if (/^(?:bye(?: bye)?|goodbye|see you(?: later)?|good night|വീണ്ടും കാണാം|ശുഭരാത്രി)$/u.test(text)) return 'goodbye';
  if (previous==='creator' && why) return 'purpose';
  if (['purpose','abilities','identity','human','training'].includes(previous) &&
      (why || /^(?:like what|for example|such as|give me an example|tell me more|how so|how|ഉദാഹരണം|എങ്ങനെ)$/u.test(text))) return 'example';
  return null;
}
