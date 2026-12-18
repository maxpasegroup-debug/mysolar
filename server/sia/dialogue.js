// Conversation context is never evidence that a business operation succeeded.
// Only the owner may see their earlier draft, and only inside this same chat.
const compact = text => text.trim().replace(/\s+/gu,' ');
const identifier = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]{0,79}$/u;
const people = /\b(?:employees?|staff|team members?|roster|workers?)\b/i;
const change = /^(?:(?:hi|please|can you|could you|would you|help me|i want to|i need to|how do i|how can i|how to) )*(?:add|create|register|invite|save|onboard|insert)\b/i;
const overviewWords = new Set(('please show me tell us give check what is are the a current latest my our company '+
  'total of all how many status summary overview count number do we have right now today customers customer contacts contact clients client').split(' '));

export function claimsWrite(text) {
  if (!text) return false;
  // The chat endpoints have no write tools. Even a syntactically valid model
  // result may promise a write or invent a confirmation without any tool call.
  // Preserve explicit denials and legitimate drafting offers.
  text = text.replace(/\b(?:no (?:employee|customer|record|contact) (?:has been|was)|not|never|haven['’]t|hasn['’]t)\s+(?:added|saved|registered|invited|onboarded|created|updated|sent|deleted)\b/gi,'');
  return /\b(?:i|we)(?:['’](?:ve|ll)|\s+(?:have|will|can))?\s+(?:(?:just|already|successfully|now)\s+)*(?:add(?:ed)?|sav(?:e|ed)|creat(?:e|ed)(?!\s+(?:(?:a|an|the|your)\s+)?(?:draft|plan|summary|report|template|example|proposal|list|schedule|strategy|outline|checklist)\b)|updat(?:e|ed)|register(?:ed)?|invit(?:e|ed)|delet(?:e|ed)|assign(?:ed)?|sen[dt]|approv(?:e|ed)|submit(?:ted)?|pa(?:y|id))\b/i.test(text)
    || /\b(?:added|saved|registered|invited|onboarded)\s+(?:(?:[\p{L}’'-]+\s+){0,5})(?:to|in|on|as)\s+(?:(?:your|our|the|an?|new)\s+)*(?:roster|team|employee|staff|directory|company|customer|contact|manager|database|records?)\b/iu.test(text)
    || /\b(?:employee|customer|contact|member|record|roster|invitation|order|payment|message)\b\s+(?:(?:has been|was|is|successfully)\s+)*(?:added|created|registered|updated|deleted|saved|sent|approved|completed)\b/i.test(text)
    || /(?:ചേർത്തു|ചേർത്തിട്ടുണ്ട്|ചേർക്കാം|സേവ് ചെയ്തു|സേവ് ചെയ്യാം|ചേർക്കുന്നതാണ്)/u.test(text);
}

// Recognize the name/role/shift format used by older chats. Never use the
// contact details or freeform notes to look up, create or identify an account.
export function rosterDraft(text) {
  const fields = text.split(/[,;\n]/u).map(compact);
  const [name,role,shift] = fields.slice(0,3).map(value=>value.replace(/^(?:name|role|shift)\s*[:=-]\s*/i,''));
  const labelled = /^name\s*[:=-]/i.test(fields[0]) && /^role\s*[:=-]/i.test(fields[1] || '');
  if (!name || !role || !identifier.test(name) || !identifier.test(role)) return null;
  if (!labelled && !(/shift/i.test(shift) || /^(?:day|night|morning|evening|afternoon|full time|part time)$/i.test(shift))) return null;
  return {name,role,shift:shift && /^[\p{L}\p{M} /-]{1,40}$/u.test(shift) ? shift : ''};
}

export function directIntent(prompt, turns) {
  const text = compact(prompt).toLowerCase().replace(/[?.!]+$/u,'');
  const draft = rosterDraft(prompt);
  if (draft) return {kind:'draft',draft};
  if (people.test(text) && change.test(text) && !/\b(?:plan|guide|template|draft|example|checklist)\b/.test(text))
    return {kind:'add'};
  if (people.test(text) && /\b(?:how many|count|headcount|available|availability|present|attendance|on duty|working now|total)\b/.test(text)
      && !/\b(?:yesterday|tomorrow|last|next|should|need|hire|forecast|target)\b/.test(text))
    return {kind:'team'};
  if (/\b(?:customers?|clients?|contacts?)\b/.test(text) &&
      /\b(?:status|how many|summary|overview|count|total|number)\b/.test(text) &&
      text.split(' ').every(word=>overviewWords.has(word)))
    return {kind:'customers'};

  const pronoun = /\b(?:him|her|his|them|their|he|she|that employee|this employee|this person)\b/.test(text);
  const lookup = /\b(?:who|what|which|about|remember|role|shift|status|added|add|saved|details|roster|employee|is|did)\b|ആരാണ്|ആരാ|ഷിഫ്റ്റ്/u.test(text);
  const drafts = new Map();
  const normalized = ' '+text.replace(/[^\p{L}\p{M} .’-]/gu,' ')+' ';
  for (let i=turns.length-1; i>=0; i--) {
    const previous = rosterDraft(turns[i].question);
    if (!previous) continue;
    const name = previous.name.toLowerCase();
    if (drafts.has(name)) continue;
    const intent = {kind:'person',draft:previous,correct:claimsWrite(turns[i].reply.text)};
    drafts.set(name,intent);
    if (normalized.includes(' '+name+' ') && (lookup || text===name)) return intent;
  }
  if (pronoun && lookup && drafts.size) {
    // Refer to the most recently named person, not just the most recent form.
    for (const turn of turns.slice(-4).reverse()) {
      const question=' '+compact(turn.question).toLowerCase().replace(/[^\p{L}\p{M} .’-]/gu,' ')+' ';
      const matches=[...drafts].filter(([name])=>question.includes(' '+name+' '));
      if (matches.length===1) return matches[0][1];
      if (matches.length>1) return {kind:'clarify'};
    }
  }
  if (pronoun) return null;
  // An explicit directory lookup need not have an earlier draft.
  const match = text.match(/^(?:(?:then|and|so) )?(?:who is|who['’]s|look up employee|find employee) (.+?)(?: on (?:the|my|our) (?:team|roster))?$/u);
  if (match && identifier.test(match[1]) && !turns.some(turn=>turn.question.toLowerCase().includes(match[1])) &&
      !/\b(?:you|ummu\w*|the|our|my|available|responsible|in charge|on duty)\b/.test(match[1]))
    return {kind:'lookup',name:match[1]};
  return null;
}

// Keep a topic for follow-ups to local responses when the user had selected
// the assistant. These summaries contain no names, contact data or DB results.
const topics = {
  add:'How do I add an employee?',
  draft:'I supplied a draft employee profile.',
  team:'What is the current team size and attendance?',
  lookup:'I asked about a name in the employee directory.',
  person:'I asked about the employee draft we discussed.',
  customers:'What is the current customer status?'
};

export function providerHistory(turns, provider) {
  // Private replies, local lookups and conversations sent to another adapter
  // stay out of the external request. Never replay a historic invented action.
  return turns.slice(-12).flatMap(({question,reply,topic})=>{
    if (topic?.provider===provider && Object.hasOwn(topics,topic.kind)) {
      return [{question:topics[topic.kind],answer:'We discussed this topic. No changes were made. Use current facts for counts.'}];
    }
    if (reply.provider!==provider || !reply.text || rosterDraft(question)) return [];
    return [{question,answer:claimsWrite(reply.text)
      ? 'Correction: this chat did not change any business records.' : reply.text.slice(0,1400)}];
  });
}
