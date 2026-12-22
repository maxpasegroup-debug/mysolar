import {speechLanguage} from './speech-languages.js';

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

export function codingReply(prompt,language) {
  const replies = {
    ml:'എനിക്ക് കോഡ് എഴുതാൻ കഴിയില്ല. മൈ സോളാറിൽ എന്താണ് ചെയ്യാൻ ഉദ്ദേശിച്ചത്? അതിന് മറ്റൊരു വഴി നോക്കാം.',
    hi:'मैं कोड नहीं लिख सकती। मैं माई सोलर में कोटेशन, ऑर्डर और सोलर इंस्टॉलेशन से जुड़े सवालों में मदद कर सकती हूँ।',
    ta:'என்னால் நிரல் எழுத முடியாது. மை சோலாரில் விலைப்புள்ளிகள், ஆர்டர்கள் மற்றும் சோலார் நிறுவல் குறித்து உதவ முடியும்.',
    en:'I can’t write or debug code here. What were you hoping to do? If it’s for MY SOLAR, we can work through it together.'
  };
  const code = speechLanguage(prompt,language);
  return {source:'MY SOLAR',text:Object.hasOwn(replies,code) ? replies[code] : replies.en};
}

// Only a short follow-up can inherit a subject. A new request must go through
// its own business, customer or solar checks, even when it contains "why".
export function assistantTopic(prompt,previous) {
  const text=prompt.normalize('NFKC').toLowerCase().replace(/[’‘]/gu,"'")
    .replace(/\s+/gu,' ').trim().replace(/[?.!…]+$/u,'').trim()
    .replace(/^(?:(?:ok(?:ay)?|but|then|so|hey|ummu\w*)[, ]+)+/u,'').replace(/,? (?:ummu\w*|ഉമ്മു)$/u,'')
    .replace(/\bu\b/gu,'you').replace(/\bur\b/gu,'your');
  const aboutCode=previous==='coding' || previous==='codingReason';
  const why=/^(?:why(?: is that| not| (?:can't|cant|cannot|can not|won't|wont) you(?: do (?:that|it))?)?|how come|what do you mean|എന്തുകൊണ്ട്|എന്താ കാരണം|എന്താ പറ്റാത്തത്|enthukondu|enthukond|entha karanam)$/u.test(text);
  if (codingRequest(prompt)) {
    if (/^(?:why\b|how come\b|what stops you\b|enthukond)|എന്തുകൊണ്ട്|എന്താ പറ്റാത്തത്/u.test(text) && !containsProgram(prompt)) return 'codingReason';
    return 'coding';
  }
  if (aboutCode && (why || /^(?:why (?:no |not )?(?:python|codes?)|you can'?t|really|are you sure|എന്താ|എന്തേ)$/u.test(text)))
    return previous==='coding' ? 'codingReason' : 'purpose';
  if (/^why (?:(?:did|do|does|is|are|has|have) )?(?:(?:the |your )?(?:developers?|creators?|team|my solar)|they|people) (?:train(?:ed|ing)?|creat(?:e|ed|ing)|buil(?:d|t|ding)|made|make|design(?:ed)?|develop(?:ed)?) you(?: (?:for|like this|this way))?$/u.test(text)
      || /^(?:why (?:were|are) you (?:trained|created|built|made|designed|developed)|what (?:were|are) you (?:trained|created|built|made|designed|developed) (?:for|to do)|why (?:do you exist|are you here)|what(?:'s| is) your (?:purpose|role|job|mission))$/u.test(text)
      || /(?:എന്തിനാ|എന്തിന്).*(?:പരിശീലിപ്പി|ഉണ്ടാക്കി|നിർമ്മി|ട്രെയിൻ)|(?:നിന്റെ|നിങ്ങളുടെ) (?:ജോലി|ഉദ്ദേശം)|enthina.*(?:train|undaakki|undakki)/u.test(text)) return 'purpose';
  if (/^(?:who (?:trained|created|built|made|developed|designed) you|who(?:'s| is) your (?:developer|creator|maker))$/u.test(text)
      || /(?:ആരാ|aara).*(?:പരിശീലിപ്പി|ഉണ്ടാക്കി|നിർമ്മി|ട്രെയിൻ|train|undakki)/u.test(text)) return 'creator';
  if (/^(?:how (?:were you trained|did you learn|(?:did|do) .+ train you)|what (?:were you trained on|did you learn)|do you (?:learn from|train on) (?:my|our|these) (?:messages|chats|conversations))$/u.test(text)) return 'training';
  if (/^(?:are you (?:a |an )?(?:real person|human|bot|robot|ai|chatbot)|നീ മനുഷ്യനാണോ|നീ എഐ ആണോ)$/u.test(text)) return 'human';
  if (/^(?:who are you|who r you|what(?:'s| is) your name|tell me about yourself|നീ ആരാ(?:ണ്)?|നിന്റെ പേരെന്താ|nee aara)$/u.test(text)) return 'identity';
  if (/^(?:what (?:else |all )?(?:can|do|could) you (?:actually )?(?:do|help(?: me| us)? with)(?: then| for me| here)?|how can you help(?: me| us)?|what are your (?:skills|capabilities)|നിനക്ക് എന്തൊക്കെ ചെയ്യാൻ (?:കഴിയും|പറ്റും)|ninakk? entha cheyyan pattum)$/u.test(text)) return 'abilities';
  if (/^(?:i(?:'m| am) (?:good|fine|great|doing (?:well|good))|doing well|pretty good|sugham|സുഖമാണ്)(?:,? thanks)?$/u.test(text)) return 'doingWell';
  if (/^(?:you (?:didn'?t|don'?t) (?:get|understand) (?:it|me)|that'?s not what i (?:meant|asked)|wrong answer|you misunderstood(?: me)?|അങ്ങനെയല്ല|അതല്ല ചോദിച്ചത്)$/u.test(text)) return 'misunderstood';
  if (/^(?:bye(?: bye)?|goodbye|see you(?: later)?|good night|വീണ്ടും കാണാം|ശുഭരാത്രി)$/u.test(text)) return 'goodbye';
  if (previous==='creator' && why) return 'purpose';
  if (['purpose','abilities','identity','human','training'].includes(previous) &&
      (why || /^(?:like what|for example|such as|give me an example|tell me more|how so|how|ഉദാഹരണം|എങ്ങനെ)$/u.test(text))) return 'example';
  return null;
}

export function smallTalk(prompt) {
  const text=prompt.trim().toLowerCase().replace(/[.!?,…]+/gu,'').replace(/\s+/gu,' ')
    .replace(/^(?:ummu\w*|ഉമ്മു(?:കുൽസു)?) /u,'').replace(/ (?:ummu\w*|ഉമ്മു(?:കുൽസു)?)$/u,'');
  if (/^(?:hi+|hey+|hello+|hai|good (?:morning|afternoon|evening))$/u.test(text)) return 'Hi, I’m Ummukulsu. What’s on your mind?';
  if (/^how (?:are|r) (?:you|u)(?: doing)?(?: today)?$/u.test(text)) return 'I’m doing well, thanks for asking! How’s your day going?';
  if (/^(?:thank you|thanks+|thank you so much)$/u.test(text)) return 'You’re welcome!';
  if (/^(?:ഹായ്|ഹലോ|നമസ്കാരം)$/u.test(text)) return 'ഹായ്! ഇന്ന് എന്താണ് സംസാരിക്കേണ്ടത്?';
  if (/^(?:സുഖമാണോ|എന്തൊക്കെയുണ്ട്|sughamano)$/u.test(text)) return 'സുഖം, നന്ദി! നിങ്ങൾക്ക് സുഖമാണോ?';
  if (/^(?:നന്ദി|വളരെ നന്ദി|nanni)$/u.test(text)) return 'സന്തോഷം!';
  return null;
}

// These replies explain the assistant itself and never need account records.
export function assistantReply(subject,prompt,language,customer=false) {
  if (subject==='coding') return codingReply(prompt,language);
  const ml=speechLanguage(prompt,language)==='ml' || (!language && /\b(?:enthina\w*|enthukond\w*|nee|ninakku?|aara|sugham)\b/iu.test(prompt));
  const replies={
    codingReason:[
      'My role is to help with solar decisions and day-to-day work in MY SOLAR. That’s why I don’t write programs. If you’re working on a solar calculation, I can explain the steps.',
      'സോളാറുമായി ബന്ധപ്പെട്ട കാര്യങ്ങളിൽ സഹായിക്കാനാണ് എനിക്ക് പരിശീലനം കിട്ടിയത്. പ്രോഗ്രാമിങ് എന്റെ ജോലിയുടെ ഭാഗമല്ല. എന്തെങ്കിലും കണക്കാക്കാനാണോ കോഡ് വേണ്ടത്?'],
    purpose:[
      'The MY SOLAR team trained me to make solar decisions easier. Say you have two quotes with different prices. I can help you work out what each one covers and what to ask before you choose.',
      'സോളാറിനെക്കുറിച്ച് തീരുമാനമെടുക്കാൻ നിങ്ങളെ സഹായിക്കാനാണ് മൈ സോളാർ ടീം എന്നെ പരിശീലിപ്പിച്ചത്. രണ്ട് ക്വട്ടേഷനുകളുടെ വില വ്യത്യസ്തമാണെങ്കിൽ, ഓരോന്നിലും എന്തൊക്കെ ഉൾപ്പെടുന്നെന്ന് നമുക്ക് ഒരുമിച്ച് നോക്കാം.'],
    creator:['The MY SOLAR team built me to help with solar questions. I don’t know the individual developers’ names.',
      'ഞാൻ മൈ സോളാറിനായി തയ്യാറാക്കിയ എഐ സഹായി ഉമ്മുകുൽസു. ഡെവലപ്പർമാരുടെ പേരുകൾ എനിക്കറിയില്ല.'],
    training:['I learned from example questions about solar equipment and MY SOLAR workflows. I use our conversation to follow what you mean, but I don’t retrain myself on your messages.',
      'സോളാർ ഉപകരണങ്ങളെയും മൈ സോളാറിലെ ജോലികളെയും കുറിച്ചുള്ള മാതൃകാ ചോദ്യങ്ങളിലൂടെയാണ് ഞാൻ പഠിച്ചത്. ഈ സംഭാഷണം മനസ്സിലാക്കാൻ പഴയ സന്ദേശങ്ങൾ ഉപയോഗിക്കും. അവയിൽ നിന്ന് ഞാൻ സ്വയം പരിശീലിക്കുന്നില്ല.'],
    human:['I’m an AI assistant. You can call me Ummu and chat with me in English or Malayalam.',
      'ഞാൻ ഒരു എഐ സഹായിയാണ്. ഉമ്മു എന്ന് വിളിച്ചോളൂ. നമുക്ക് മലയാളത്തിലോ ഇംഗ്ലീഷിലോ സംസാരിക്കാം.'],
    identity:['I’m Ummukulsu, MY SOLAR’s AI assistant. You can call me Ummu.',
      'ഞാൻ ഉമ്മുകുൽസു, മൈ സോളാറിലെ എഐ സഹായി. ഉമ്മു എന്ന് വിളിച്ചോളൂ.'],
    abilities:customer ? ['I can explain how solar works, help you compare quotes or find a distributor. Are you exploring solar or already looking at an offer?',
      'സോളാർ എങ്ങനെ പ്രവർത്തിക്കുന്നു എന്ന് വിശദീകരിക്കാനും ക്വട്ടേഷനുകൾ താരതമ്യം ചെയ്യാനും വിതരണക്കാരെ കണ്ടെത്താനും ഞാൻ സഹായിക്കാം. നിങ്ങൾക്ക് ഇതിനകം ക്വട്ടേഷൻ കിട്ടിയോ?']
      : ['I can help you compare solar quotes, understand equipment or review the work you have access to in MY SOLAR. What’s on your mind?',
        'സോളാർ ക്വട്ടേഷനുകൾ താരതമ്യം ചെയ്യാനും ഉപകരണങ്ങളെക്കുറിച്ച് മനസ്സിലാക്കാനും മൈ സോളാറിൽ നിങ്ങൾക്ക് കാണാവുന്ന ജോലികൾ പരിശോധിക്കാനും സഹായിക്കാം. എന്തിൽ നിന്ന് തുടങ്ങാം?'],
    doingWell:['Glad to hear it! What’s on your mind today?', 'സന്തോഷം! ഇന്ന് എന്താണ് സംസാരിക്കേണ്ടത്?'],
    misunderstood:['Sorry, I missed your point. Which part would you like me to focus on?', 'ക്ഷമിക്കണം, ഞാൻ തെറ്റിദ്ധരിച്ചു. ഏത് ഭാഗമാണ് വിശദീകരിക്കേണ്ടത്?'],
    goodbye:['Take care! I’ll be here when you need me.', 'ശരി, വീണ്ടും കാണാം!'],
    example:['Imagine one quote costs less, but the other includes installation. I’d check the equipment, installation charges and warranty in both before comparing the totals.',
      'ഒരു ക്വട്ടേഷനിൽ വില കുറവാണെങ്കിലും ഇൻസ്റ്റലേഷൻ ചെലവ് വേറെയാകാം. ആകെ തുക താരതമ്യം ചെയ്യുന്നതിന് മുമ്പ് രണ്ടിലെയും ഉപകരണങ്ങൾ, ഇൻസ്റ്റലേഷൻ ചെലവ്, വാറന്റി എന്നിവ നോക്കാം.']
  };
  return {source:'MY SOLAR',text:replies[subject][ml ? 1 : 0]};
}
