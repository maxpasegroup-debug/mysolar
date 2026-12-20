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
  if (/\b(?:source code|pseudocode|coding|programming|code snippet|sql query|shell script|bash script)\b/u.test(text)) return true;
  const language = /\b(?:python\d*|javascript|typescript|java|html|css|php|ruby|kotlin|node\.?js|sql|rust|golang|js|cpp)\b|\bc(?:\+\+|#)|പൈത്തൺ|പൈഥോൺ|പൈത്തോൺ|पायथन|பைதான்/u;
  const task = /\b(?:code|program|script|function|snippet|write|implement|debug|compile|using|learn|example|loop|algorithm)\b|കോഡ്|പ്രോഗ്രാം|എഴുത|कोड|प्रोग्राम|குறியீடு|கோடு/u;
  if (language.test(text) && (task.test(text) || /\bin (?:python|javascript|java|c\+\+|sql)\b/u.test(text))) return true;
  if (/\b(?:can you|please) code (?:a|an|this|it|me)\b|കോഡ് എഴുത|കോഡിങ്|കോഡിംഗ്|പ്രോഗ്രാം എഴുത|कोड लिख|प्रोग्राम लिख/u.test(text)) return true;
  if (/\bcode (?:of conduct|for (?:my |the )?(?:order|invoice|account|customer|login|verification))\b/u.test(text)) return false;
  return /\b(?:write|generate|debug|rewrite|implement|run|fix|show me|give me|i need|i want) (?:me )?(?:(?:a|an|some|this|my|the|simple|sample|short|example|c) )*(?:code|program)\b/u.test(text);
}

export function codingReply(prompt,language) {
  const replies = {
    ml:'കോഡ് എഴുതാൻ എനിക്ക് കഴിയില്ല. മൈ സോളാറിൽ ക്വട്ടേഷൻ തയ്യാറാക്കാൻ സഹായിക്കട്ടെ?',
    hi:'मैं कोड नहीं लिख सकती। मैं माई सोलर में कोटेशन, ऑर्डर और सोलर इंस्टॉलेशन से जुड़े सवालों में मदद कर सकती हूँ।',
    ta:'என்னால் நிரல் எழுத முடியாது. மை சோலாரில் விலைப்புள்ளிகள், ஆர்டர்கள் மற்றும் சோலார் நிறுவல் குறித்து உதவ முடியும்.',
    en:'I can’t write or debug code. I can help with MY SOLAR quotes, orders, or solar installations.'
  };
  const code = speechLanguage(prompt,language);
  return {source:'MY SOLAR',text:Object.hasOwn(replies,code) ? replies[code] : replies.en};
}
