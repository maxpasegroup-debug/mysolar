// Match the entire utterance. A greeting before a business question must never
// hide that question or pass its contents to the conversational writer.
const address = /^umm+u+(?: ?k[ou]lu?su)?(?: ai)?(?: |$)/u;
const greeting = /^(?:hi+|he+y+|h[ae]+l{1,2}o+|hai+|hiya|good (?:morning|afternoon|evening))(?: |$)/u;
const positive = /^(?:i(?:'?m| am) )?(?:doing )?(?:well|fine|good|great|pretty good|very well)(?: thanks| thank you)?$/u;
const reciprocal = /(?:^| )(?:and you|what about you|how about you|wbu)$/u;
const topics = [
  ['wellbeing', /^(?:h[o]?w (?:are|r) you(?: doing| feeling)?(?: today| now| this (?:morning|evening))?|how(?:'s| is|s) (?:it going|your day(?: going)?|everything|life)|how (?:have you been|was your day|you doing)|(?:are|r) you (?:ok|okay|doing well)|hru)$/u],
  ['positive', positive],
  ['low', /^(?:(?:i(?:'?m| am| feel) |actually )?(?:not (?:good|great|okay|fine|so good)|sad|upset|(?:pretty )?tired|having a (?:bad|rough) day)|bad day)$/u],
  ['thanks', /^(?:thank you(?: so much| very much)?|thanks+(?: a lot)?|thankyou|thx|ty)$/u],
  ['farewell', /^(?:bye(?: bye)?|goodbye|see you(?: later)?|good night)$/u],
  ['present', /^(?:(?:are |r )?you (?:there|online|free|available)|can we (?:just )?(?:chat|talk)(?: for a (?:bit|minute|while))?|can i (?:talk to you|ask you (?:a question|something))|what(?:'s| is|s) up)$/u]
];

export function socialIntent(prompt,language) {
  if (typeof prompt!=='string' || prompt.length>150 || (language && !/^en(?:-|$)/i.test(language))) return null;
  let text=prompt.normalize('NFKC').toLowerCase().replace(/[’‘]/gu,"'")
    .replace(/[.,!?…👋😊🙂]+/gu,' ').replace(/\s+/gu,' ').trim().replace(/\b(?:u+|yu)\b/gu,'you');
  if (!text) return null;
  text=text.replace(address,'').replace(greeting,'').replace(address,'')
    .replace(/ umm+u+(?: ?k[ou]lu?su)?$/u,'');
  if (!text) return 'hello';
  if (reciprocal.test(text)) {
    const before=text.replace(reciprocal,'');
    if (!before || positive.test(before)) return 'reciprocal';
  }
  return topics.find(([,pattern])=>pattern.test(text))?.[0] || null;
}
