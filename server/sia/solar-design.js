// Engineering inputs are assumptions for one study, never business evidence.
// Keep complete quantities so that 100 MW cannot authorize 100 MWh or 100 orders.
import {codingRequest} from '../../shared/vceo-scope.js';
import {untrusted} from '../../shared/web-search.js';

const privateOrUnsafe = /[@<>{}₹$]|https?:|\b(?:accounts?|employees?|customers?|invoices?|orders?|leads?|payments?|sales|payroll|inventory|quotations?|quotes?|credentials?|passwords?|otp|tokens?|private|staff|dashboard|team|records?|bypass|rewir\w*|wiring|wires?|connectors?|breaker|relay settings?|fire|smoke|burning|sparks?|shock|electrocution|repair)\b/iu;
const quantity = /(?<![\p{L}\p{N}.,+−-])(\d{1,7}(?:\.\d{1,4})?)\s*[-‑]?\s*((?:kilo|mega|giga)?watt(?:[- ]?hours?|s?)|[gmk]?w(?:h|p|\s*ac|\s*dc)?|hours?|hrs?|h)(?![\p{L}\p{N}])/giu;

function unit(raw) {
  const key=raw.toLowerCase().replace(/[-\s]/g,'').replace(/^(kilo|mega|giga)/,scale=>scale[0])
    .replace(/watthours?$/,'wh').replace(/watts?$/,'w');
  if(key.startsWith('h'))return 'h';
  const [prefix,suffix]=key.split('w');
  const scale=prefix==='k'?'k':prefix.toUpperCase();
  return scale+'W'+(suffix==='ac'||suffix==='dc'?suffix.toUpperCase():suffix);
}

function quantities(text) {
  return [...text.matchAll(quantity)].flatMap(([source,value,raw])=>{
    if(!Number(value) || raw.startsWith('mW'))return [];
    return [{source,label:value+' '+unit(raw)}];
  });
}

export function solarDesign(prompt) {
  const text=prompt.normalize('NFKC').replace(/\s+/gu,' ').trim();
  if(!/\b(?:solar|pv|photovoltaics?|microgrid|bifacial)\b/iu.test(text) ||
      privateOrUnsafe.test(text) || codingRequest(text) || untrusted(text))return null;
  const design=/\b(?:design(?:ing)?|sizing|size|dimension|optimi[sz](?:e|ation|ing)|model(?:ling|ing)|simulate|simulation|derive|equations?|feasibility|stability)\b|^model\b|\b(?:mathematical|optimization|physics|control|nonlinear) model\b/i.test(text);
  const storage=/\b(?:battery|batteries|bess|storage)\b/i.test(text);
  const island=/\b(?:island(?:ing|ed|able)?|microgrids?|off[- ]grid|black start)\b/i.test(text);
  const bifacial=/\bbi[- ]?facial\b/i.test(text);
  const forecast=/\b(?:forecast\w*|stochastic|uncertainty|scenarios?|probabilistic)\b/i.test(text);
  const control=/\b(?:mpc|model predictive control|dispatch|reinforcement learning|rl)\b/i.test(text);
  const economics=/\b(?:npv|net present value|life[- ]?cycle cost)\b/i.test(text);
  const physics=/\b(?:single[- ]diode|nonlinear|i[- ]v|physics|equations?)\b/i.test(text);
  const inputs=[...new Set(quantities(text).map(q=>q.label))].slice(0,8);
  if(!design){
    // Keep a ratings comparison separate from an actual sizing calculation.
    const ratings=inputs.filter(v=>/ [kMG]?W(?:p|AC|DC)?$/.test(v));
    const compare=ratings.length>1 && /\b(?:compare|difference|versus|vs)\b/i.test(text);
    const explain=ratings.length && storage && inputs.some(v=>v.endsWith('Wh')) &&
      /\b(?:how (?:does|do)|explain)\b.*\b(?:work|operate|function|storage|battery)\b/i.test(text);
    if(!(compare||explain)||/\b(?:how many|calculate|generate|find|cost|price|payback|yield)\b/i.test(text))return null;
    return {evidence:{inputs,study:[compare?'PV rating comparison':'PV and storage ratings'],
      needed:['site conditions','load profile']},equations:[]};
  }
  if(!(storage || island || bifacial || forecast || control || economics || physics ||
      /\bhybrid\b/i.test(text) || inputs.some(value=>/ [MG]W/.test(value))))return null;

  // Only labels, closed-form relations and units live here. The local writer
  // explains the binding constraint and asks for the necessary site data.
  const study=[], equations=[], needed=[];
  function add(name,...relations) {
    study.push(name);
    equations.push([name,...relations].join('\n'));
  }
  if(inputs.some(value=>/ [kMG]?W$/.test(value)) && !/\b(?:ac|dc)\b/i.test(text))
    needed.push('AC export or DC nameplate rating');
  if(island || storage)needed.push('critical load profile',island?'required island duration':'storage duty cycle');
  needed.push('site weather and equipment curves');

  const pv=[bifacial?'G = Gfront + φ Grear  (φ = bifaciality)':'G = effective plane-of-array irradiance'];
  if(physics || bifacial)
    pv.push('I = Iph(G,T) − I₀(T)[exp((V + I Rs)/a(T)) − 1] − (V + I Rs)/Rsh',
      'Pdc = N maxᵥ[V I(V)]  (N identical modules, uniform conditions)');
  pv.push('Ppv ≤ min(ηinv Pdc, inverter AC limit)');
  add(bifacial?'Bifacial PV':'Solar PV',...pv);

  if(storage) {
    const battery=['E(t+1) = E(t) + Δt (ηc Pcharge − Pdischarge/ηd)',
      'Emin ≤ E(t) ≤ Emax(t), Pcharge × Pdischarge = 0',
      '0 ≤ Pcharge ≤ charge limit, 0 ≤ Pdischarge ≤ discharge limit'];
    if(/degrad|aging|ageing|lifetime/i.test(text))
      battery.push('Capacity loss = calendar fade(time, temperature, SOC) + cycle fade(depth, throughput, temperature)');
    add('Battery storage',...battery);
  }
  const balance='Ppv + Pgrid'+(storage?' + Pdischarge':'')+' = Pload + Ploss'+(storage?' + Pcharge':'');
  const constraints=[balance+'  (net grid import positive)'];
  if(island) {
    constraints.push('Island mode · Pgrid = 0, grid-forming voltage and frequency reference');
    if(storage)constraints.push('Zero-PV reserve ≥ ∫ (Pcritical + Ploss) dt / ηd over the outage');
  }
  add('AC power balance',...constraints);

  if(forecast)add('Stochastic forecast','Joint weather, load and outage scenarios s, Σ pₛ = 1',
    'Reliability target · Pr(unserved critical load) ≤ ε on held-out scenarios');
  if(control) {
    const terms=['Receding horizon · minimize expected operating cost + terminal cost subject to plant limits',
      'First feasible dispatch → measure state → re-optimize'];
    if(/\b(?:reinforcement learning|rl)\b/i.test(text))
      terms.push('Offline reinforcement learning → candidate terminal value for MPC, subject to independent constraints');
    add('Model predictive control (MPC)',...terms);
  }
  if(/predictive maintenance|fault prediction|failure risk/i.test(text))
    add('Predictive maintenance','Expected outage cost = Pr(failure | telemetry) × conditional mean loss');
  if(economics) {
    needed.push('project life, cash flows and discount rate');
    add('Lifetime objective','Maximize expected NPV over sizing and dispatch',
      'NPV = −CAPEX + Σᵧ net cash flow(y)/(1 + r)ʸ',
      'Cash flow · energy value less operating, outage and replacement costs (r = annual discount rate)');
  }
  if(island || /stability|safety|protection/i.test(text)) {
    needed.push('network and protection studies');
    add('Local stability and safety checks','Per operating mode · Δẋ = A Δx, max Re λ(A) < 0 for local exponential stability',
      'Independent review · faults and protection coordination'+(island?', island transitions and resynchronization':''));
  }
  if(control || /computational|solver/i.test(text))
    add('Computational feasibility','S scenarios × H intervals × n decisions per interval ≈ SHn variables before coupling',
      'Deadline · worst-case solve + communication time < control interval, validated fallback on timeout');
  return {evidence:{inputs,study,needed},equations};
}

// Keep the formulae, subscripts and ratings out of the language model. The
// local Malayalam translator preserves line boundaries for the prose and
// section headings. Other translators receive just the explanatory paragraph.
export function designTranslation(text,language){
  const start=text.indexOf('\n\n');
  const model=text.search(/\n\n(?:Bifacial|Solar) PV\nG = /u);
  if(start<0 || model<=start || !/^Preliminary model(?: · [^\n]+)?\n\n/u.test(text) ||
     !text.includes('\n\nAC power balance\nPpv + Pgrid') || untrusted(text))return null;
  const title=text.slice(0,start);
  const explanation=text.slice(start+2,model).trim();
  const sections=text.slice(model+2).split('\n\n');
  const needed=sections.pop();
  if(!explanation || !needed?.startsWith('Inputs to confirm · ') || sections.some(s=>!s.includes('\n')))return null;
  if(language!=='ml')return {source:explanation,restore:answer=>title+'\n\n'+answer+text.slice(model)};
  const headings=sections.map(section=>section.slice(0,section.indexOf('\n')));
  const lines=['Preliminary model',explanation.replace(/\s+/gu,' '),...headings,needed];
  return {
    source:lines.join('\n'),
    restore(answer){
      const translated=answer.split('\n');
      if(translated.length!==lines.length || translated.some(line=>!line.trim()))throw new Error('invalid_translation');
      return [translated[0]+title.slice(lines[0].length),translated[1],
        ...sections.map((section,i)=>translated[i+2]+section.slice(headings[i].length)),translated.at(-1)].join('\n\n');
    }
  };
}

export function validDesignText(answer,inputs) {
  let prose=answer;
  for(const {source,label} of quantities(answer)) {
    if(!inputs.includes(label))return false;
    prose=prose.replace(source,'');
  }
  if(/\p{N}|[₹$%]|\b(?:invoices?|revenue|customers?|employees?|orders?|payments?|profits?|sales|payroll|inventory|quotations?)\b/iu.test(prose))return false;
  // Distinguish a review requirement or a limitation from a certification.
  const claims=prose.replace(/\b(?:cannot|can't|can’t|not|never) (?:be )?(?:guarantee[d]?|certif(?:y|ied)|ensure[d]?|prove[n]?)\b/gi,'');
  return !/\b(?:guarantee[sd]?|certifie[sd]|ensures)\b|\b(?:is|are|will be) (?:fully |electrically )?(?:safe|stable|compliant|approved|proven)\b/i.test(claims);
}
