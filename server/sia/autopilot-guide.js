import {authority,roster} from '../automation/intelligence.js';
import {HttpError} from '../errors.js';

import {autopilotModes as modes} from '../../shared/owner-workspace.js';
const centre={label:'Automation Centre',path:'/distributor/vceo?view=automation'};

// Requests for policy help are distinct from reports about past work, failed
// reminders and pending approvals. Only short follow-ups inherit this topic.
export function autopilotIntent(prompt,previous,previousRequest) {
  const text=prompt.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim()
    .replace(/[?!.]+$/u,'').trim()
    .replace(/\b(auto|co)[ -]?pil[oe]te?\b/gu,'$1pilot');
  if (previous==='autopilot') {
    if (/^(?:how(?: do i (?:do|enable|activate|set up) (?:it|that))?|where(?: is (?:it|that))?|what next)$/u.test(text))
      return {kind:'autopilot',request:['copilot','pause'].includes(previousRequest)?previousRequest:'configure'};
    if (/^(?:set it up|enable it|turn it on)$/u.test(text))
      return {kind:'autopilot',request:previousRequest==='copilot'?'copilot':'configure'};
    if (/^(?:is it (?:active|on|enabled|running)|what mode am i in)$/u.test(text))
      return {kind:'autopilot',request:'status'};
    if (/^(?:pause it|turn it off|disable it)$/u.test(text))
      return {kind:'autopilot',request:'pause'};
  }
  if (/\b(?:github|microsoft|windows|office) copilot\b/u.test(text)) return null;
  const pilot=/\b(?:autopilot|copilot|review first mode|automatic assignments)\b/u.test(text);
  if (!pilot&&!/\bautomate (?:(?:my|this|the|our) )?(?:(?:solar |business )?dashboard|lead (?:assignments?|routing)|follow[ -]?ups?|task assignments?)\b|\bautomation cent(?:er|re)\b/u.test(text))return null;
  if (/\b(?:pause|stop|disable|deactivate|turn off|switch off)\b|\bautopilot(?: mode)? off\b/u.test(text))
    return {kind:'autopilot',request:'pause'};
  if (/\bcopilot\b|\breview first mode\b/u.test(text)) return {kind:'autopilot',request:'copilot'};
  if (/\b(?:is|was) (?:my |our |the )?autopilot(?: mode)? (?:enabled|active|on|running|paused|set up)\b|\bcurrent autopilot mode\b/u.test(text))
    return {kind:'autopilot',request:'status'};
  if (!pilot||/\b(?:activate|enable|start|resume|switch|turn on|configure|setup|set up|automate|mode|policy|use|work|works|automatic assignments)\b|^(?:what is )?autopilot$/u.test(text))
    return {kind:'autopilot',request:'configure'};
  return null;
}

// Chat can describe the owner's controls, never approve a policy or start a run.
// Re-evaluated before delivery, just like the other scoped record projections.
export async function autopilotGuide(db,ctx,{request}) {
  const evidence={request,changed:false};
  if (ctx.channel==='setup') return {evidence:{...evidence,access:'setup'}};
  const restricted={evidence:{...evidence,access:'restricted'}};
  if (ctx.channel!=='company'||ctx.role!=='owner'||!ctx.companyId||!ctx.userId||
      !ctx.permissions.includes('automation.manage')) return restricted;
  try {
    await authority(db,ctx);
  } catch (error) {
    if(error instanceof HttpError && error.code==='AUTOPILOT_ACCESS')return restricted;
    throw error;
  }
  const {rows}=await db.query('SELECT mode FROM executive_policies WHERE company_id=$1 AND owner_id=$2',
    [ctx.companyId,ctx.userId]);
  const mode=rows[0]?.mode??'paused';
  const facts={...evidence,access:'available',screen:centre.label,section:'Autopilot',mode:modes[mode]};
  if(request==='pause' && mode!=='paused') facts.control='Pause';
  if(request==='copilot'||request==='configure'){
    // Eligibility is the same as the policy editor's list. No member identity,
    // attendance, directory or individual workload is sent to the writer.
    facts.eligibleTeam=(await roster(db,ctx.companyId)).length>0;
    facts.control=mode==='paused'?'Set up':'Edit policy';
    facts.authority=request==='copilot'||!facts.eligibleTeam?modes.review:modes.automatic;
    facts.confirm='Save policy';
  }
  return {evidence:facts,source:'Company records',actions:[centre],pilot:true};
}
