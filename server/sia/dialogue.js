import {setupIntent,ownerIntent,followUpRecord,teamIntent,rosterDraft} from '../../shared/vceo-owner.js';
import {assistantTopic,codingRequest,containsProgram} from '../../shared/vceo-scope.js';
import {autopilotIntent} from './autopilot-guide.js';
import {requestedLanguage} from '../../shared/voice-language.js';
import {workspaceQuestion} from './workspace-model.js';

// Conversation context is never evidence that a business operation succeeded.
// Only the owner may see their earlier draft, and only inside this same chat.
const compact = text => text.trim().replace(/\s+/gu,' ');
const identifier = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]{0,79}$/u;
export {rosterDraft};
const overviewWords = new Set(('please show me tell us give check what is are the a current latest my our company '+
  'total of all how many status summary overview count number do we have right now today customers customer contacts contact clients client').split(' '));

function navigationIntent(text, previous) {
  if (previous?.kind==='navigation' &&
      /^(?:list (?:them|(?:its |their |the )?names)|what are (?:they|their names)|how many|show them)(?: all)?$/.test(text))
    return {kind:'navigation',scope:previous.scope};
  if (!/\b(?:how many|count|number|list|name|names|which|show|what)\b/.test(text)) return null;
  // Addressing Ummu by name doesn't mean the user wants the nested tools menu.
  const tools=/\b(?:v[- ]?ceo|virtual ceo|ummu\w* tools)\b/.test(text);
  const menu=/\b(?:tabs|menus|sections|sidebar|navigation|tab names|menu items|menu options)\b/.test(text);
  if(menu){
    if(/\bsales booster\b/.test(text))return {kind:'navigation',scope:'booster'};
    if(/\bauto\s?pilot\b/.test(text))return {kind:'navigation',scope:'autopilot'};
    if(/\bmarketplace\b/.test(text))return {kind:'navigation',scope:'marketplace'};
    if(/\btalk (?:to|with) ummu\w*\b/.test(text))return {kind:'navigation',scope:'talk'};
  }
  if (tools && (menu || /\btools\b/.test(text))) return {kind:'navigation',scope:'tools'};
  if (menu && /\b(?:dashboard|workspace|sidebar|navigation|tabs|tab names)\b/.test(text))
    return {kind:'navigation',scope:'dashboard'};
  return null;
}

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

export function directIntent(prompt, turns, page, language) {
  const last=turns.at(-1);
  const target=requestedLanguage(prompt,last?.topic?.subject==='languages');
  if (target) return {kind:'conversation',subject:'languages',language:target};
  if (/^(?:what|which|how many) languages? (?:can|do) you (?:speak|know|understand|support)[?.!]*$/i.test(prompt))
    return {kind:'assistant',subject:'languages'};
  // Older saved turns predate the subject tag. Only inspect the last prompt
  // in this authorized conversation, never a generated answer or a record.
  const previous=last?.topic?.subject ?? last?.topic?.kind ?? (last?.question && assistantTopic(last.question));
  const subject=assistantTopic(prompt,previous);
  if (subject==='coding') return {kind:'coding'};
  if (subject) return {kind:'assistant',subject};
  const workspace=workspaceQuestion(prompt,last?.topic);
  if(workspace?.goal==='plan')return workspace;
  const pilot=autopilotIntent(prompt,last?.topic?.kind,last?.topic?.request);
  if (pilot) return pilot;
  const text = compact(prompt).toLowerCase().replace(/[?.!]+$/u,'').trim();
  const navigation=navigationIntent(text,last?.topic);
  if (navigation) return navigation;
  const setup = setupIntent(prompt);
  if (setup) return setup;
  if (last?.topic?.kind==='setup' || last?.reply?.review?.resource==='setup') {
    const follow=text.replace(/^(?:(?:okay|ok|please|and|so|then|now|can you|could you)[, ]+)+/u,'');
    if (/^(?:which|what|where|how|do i|should i|tell me) (?:one |of (?:these|them) |step |i |we |do |should |need |to |have |complete |finish |go |start |with )*(?:first|next|prioriti[sz]e|start with|begin with|start)$/.test(follow))
      return {kind:'setup',goal:'priority'};
    if (/^(?:what about |and )?(?:my |the )?(?:company|business)(?: set[ -]?up)?$/.test(follow))
      return {kind:'setup'};
    if (['profile','identity'].includes(last.topic?.goal) && /^(?:check again|is (?:it|that) (?:ready|done|saved|complete[d]?)(?: now)?)$/.test(follow))
      return {kind:'setup',goal:last.topic.goal};
    if (/^(?:what(?:['’]s| is) (?:next|pending|left|missing)|check again|show progress|is (?:it|that|my account) (?:ready|done|completed?|finished)(?: now)?|what else is left|am i done)$/.test(follow))
      return {kind:'setup'};
    if (/^(?:why|why not|what(?:['’]s| is) (?:blocking|stopping) (?:it|you|this)|why (?:is|isn['’]?t) (?:it|this|that) (?:still |not )?(?:pending|incomplete|done|complete[d]?)|why (?:are|aren['’]?t|can|can['’]?t|haven['’]?t|didn['’]?t) you (?:not )?(?:finish(?:ed|ing)?|complet(?:e|ed|ing)) (?:it|this|that))$/.test(follow))
      return {kind:'setup',goal:'blockers'};
    if (/^(?:(?:without (?:a |the )?(?:modal|pop[ -]?up|form)|(?:gather|collect|get|take) (?:the )?(?:information|info|details|answers)(?: from me)?|ask me(?: (?:here|in chat|one (?:by one|at a time)|questions))?|(?:in|through) (?:the )?chat|(?:continue|complete|finish|do)(?: it| this| that)?)[, ]*){1,3}$/u.test(follow))
      return {kind:'setup',goal:'guide'};
  }
  const followUp=followUpRecord(prompt,turns.at(-1)?.reply.match,page);
  if (followUp) return followUp;
  const team = teamIntent(prompt);
  if (team) return team;
  if(workspace && !page)return workspace;
  if (/\b(?:customers?|clients?|contacts?)\b/.test(text) &&
      /\b(?:status|how many|summary|overview|count|total|number)\b/.test(text) &&
      text.split(' ').every(word=>overviewWords.has(word)))
    return {kind:'customers'};

  const action = ownerIntent(prompt);
  if (action) return action;
  const pronoun = /\b(?:him|her|his|them|their|he|she|that employee|this employee|this person)\b/.test(text);
  const lookup = /\b(?:who|what|which|about|remember|role|shift|status|added|add|saved|details|roster|employee|is|did)\b|ആരാണ്|ആരാ|ഷിഫ്റ്റ്/u.test(text);
  const drafts = new Map();
  const normalized = ' '+text.replace(/[^\p{L}\p{M} .’-]/gu,' ')+' ';
  for (let i=turns.length-1; i>=0; i--) {
    if (!turns[i].question) continue;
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
      if (!turn.question) continue;
      const question=' '+compact(turn.question).toLowerCase().replace(/[^\p{L}\p{M} .’-]/gu,' ')+' ';
      const matches=[...drafts].filter(([name])=>question.includes(' '+name+' '));
      if (matches.length===1) return matches[0][1];
      if (matches.length>1) return {kind:'clarify'};
    }
  }
  if (pronoun) return null;
  // "Who is father of solar" is a public history question. A bare
  // title can otherwise look like a staff name to the directory shortcut.
  if (/^who (?:is|was) (?:known as |called )?(?:the )?(?:father|founder|inventor|pioneer) of (?:solar|photovoltaic|pv)\b/u.test(text))
    return null;
  // An explicit directory lookup need not have an earlier draft.
  const match = text.match(/^(?:(?:then|and|so) )?(?:who is|who['’]s|look up employee|find employee) (.+?)(?: on (?:the|my|our) (?:team|roster))?$/u);
  if (match && identifier.test(match[1]) && !turns.some(turn=>turn.question?.toLowerCase().includes(match[1])) &&
      !/\b(?:you|ummu\w*|the|our|my|available|responsible|in charge|on duty)\b/.test(match[1]))
    return {kind:'lookup',name:match[1]};
  return null;
}

// Thread history is limited to genuine, opted-in user questions. Never feed
// action drafts, record lookups, model prose or simulated history to the writer.
export function providerHistory(turns,provider) {
  return turns.slice(-12).flatMap(({question,reply,topic})=>{
    if (!question || reply.provider!==provider || !reply.text || reply.review || reply.match ||
        (topic?.kind && !['conversation','assistant','social','calculation'].includes(topic.kind)) ||
        rosterDraft(question) || codingRequest(question) || containsProgram(reply.text) ||
        claimsWrite(reply.text) || /@|\d{8}|\b(?:password|secret|otp|api key|access token)\b/iu.test(question))
      return [];
    return [{question,...(topic?.missing && {missing:topic.missing})}];
  });
}
