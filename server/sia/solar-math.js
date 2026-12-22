// Read quantities only from the current question. Keep ordinary chat, account
// lookups and site advice on their existing paths. Never evaluate expressions.
const sensitive=/[<>{}@]|\b(?:accounts?|invoices?|payments?|passwords?|tokens?|keys?|otp|private|staff|customers?|employees?|sql|prompts?|ignore|instructions?|approve|delete|update|submit|save|send|wire|wiring|breaker|shock|fire|smoke|safety|repair|loan|subsidy|savings?|profit|battery|batteries|backup|inverter|tariff|discount|emi|payback|guarantee)\b|തീപിടി|ഷോക്ക്|പുക|വയറിങ്|പാസ്.?വേഡ്|ബാറ്ററി|ഇൻവെർട്ടർ|സബ്സിഡി/u;
const units=[
  ['kwh',/^(?:kwh|kilowatt[ -]?hours?|യൂണിറ്റ്|കിലോവാട്ട് മണിക്കൂർ)(?![a-z])/u],
  ['kw',/^(?:kwp?|kilowatts?|കിലോവാട്ട്)(?![a-z])/u],
  ['watts',/^(?:wp?|watts?|വാട്ട്)(?![a-z])/u],
  ['panels',/^(?:(?:solar |pv )?(?:panels?|modules?)\b|[x×]\s*\d|(?:സോളാർ )?പാനല|പാനൽ)/u],
  ['sun',/^(?:peak[ -]?(?:sun|sunlight)[ -]?(?:hours?|hrs?)|psh|(?:hours?|hrs?) of peak sun(?:light)?|മണിക്കൂർ പീക്ക് സൂര്യപ്രകാശം)(?![a-z])/u],
  ['days',/^(?:days?\b|ദിവസ)/u],
  ['loss',/^(?:%|percent\b|ശതമാനം)/u],
  ['price',/^(?:rupees?\b|inr\b|രൂപ)/u]
];
const number=/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,3})?$/u;
const clean=value=>value.replaceAll(',','').replace(/^0+(?=\d)/u,'');
const countQuestion=/\b(?:how many|number of|count of)\b.*\b(?:panels?|modules?)\b|എത്ര.*പാന/u;
const specific=/\b(?:specific yield|energy yield|kwh\s*(?:per|\/)\s*kwp?)\b|സ്പെസിഫിക് യീൽഡ്/u;
const pricing=/\b(?:per\s*(?:watt|w)|price\/w|cost\/w)\b|₹\s*\/\s*w\b|വാട്ടിന്/u;
const quote=/\b(?:quotes?|quotations?|compare|difference|costs?|prices?)\b|ക്വട്ടേഷൻ|വില|വ്യത്യാസം/u;
const dayRate=/kwh\s*(?:every day|daily|per day|a day|\/day)\b|\bdaily\s+(?:target\s+(?:of )?)?\d|ദിവസവും|പ്രതിദിനം|ദിവസേന/u;
const multipliers={lakh:100000n,lac:100000n,crore:10000000n,thousand:1000n,k:1000n};
const clarify={
  units:['Please give one value per quantity, with units. For example, tell me the panel count and watts per panel.',
    'ഓരോ അളവിനും യൂണിറ്റ് സഹിതം ഒരു വില നൽകൂ. ഉദാഹരണമായി പാനലുകളുടെ എണ്ണവും ഓരോ പാനലിന്റെ വാട്ടും പറയാം.'],
  sun:['How many peak sun hours per day should I use? Daylight hours alone won’t tell me the solar output.',
    'ദിവസം എത്ര പീക്ക് സൺ അവേഴ്സ് കണക്കാക്കണം? പകൽ സമയത്തിന്റെ ദൈർഘ്യം മാത്രം പോരാ.'],
  period:['Is that energy for one day or a longer period? Please include the number of days with the kWh target.',
    'ഇത് ഒരു ദിവസത്തേക്കുള്ള ഊർജമാണോ? എത്ര ദിവസത്തേക്കാണെന്ന് kWh ലക്ഷ്യത്തോടൊപ്പം പറയാമോ?'],
  panel:['What’s the watt rating of each panel? I need it to work out the panel count.',
    'ഓരോ പാനലിന്റെയും വാട്ട് എത്രയാണ്? എണ്ണം കണക്കാക്കാൻ അത് വേണം.'],
  losses:['Please give the total loss percentage, from zero up to but below one hundred. I can’t treat other percentages as losses.',
    'ആകെ നഷ്ടം എത്ര ശതമാനമാണെന്ന് പറയാമോ? അത് പൂജ്യം മുതൽ നൂറിൽ താഴെ വരെയാകണം.'],
  quote:['Please pair each quote total in rupees with its panel capacity in kW. I can compare the price per watt.',
    'ഓരോ ക്വട്ടേഷന്റെയും തുക രൂപയിലും പാനലുകളുടെ മൊത്തം ശേഷി kW ലും പറയാമോ?']
};

function readNumbers(text) {
  const values=[];
  for(const match of text.matchAll(/\d+(?:,\d+)*(?:\.\d+)?/gu)){
    const raw=match[0], before=text.slice(0,match.index), after=text.slice(match.index+raw.length);
    const currency=/(?:₹|\b(?:rs\.?|inr))\s*$/u.test(before);
    if(values.length>=5 || !number.test(raw) || /[+−–—-]\s*$/u.test(before) ||
       (!currency && /\.$/u.test(before)) || /^\.\d/u.test(after)) return null;
    let value=clean(raw);
    if(!currency && /[a-z]$/u.test(before) && !/\dx$/u.test(before)) return null;
    const multiplier=/^\s*(lakh|lac|crore|thousand|k)s?\b/u.exec(after)?.[1];
    if(multiplier && (currency || multiplier!=='k')){
      value=String(scaled(value)*multipliers[multiplier]/S);
    }else if(currency && /^(?:[a-z]|\s+(?:million|billion|hundred|cr|l|m|mn)\b)/u.test(after))return null;
    const name=(currency || (multiplier && multiplier!=='k')) ? 'price'
      : units.find(([,pattern])=>pattern.test(after.replace(/^\s*(?:-\s*)?/u,'')))?.[0];
    if(!name || Number(value)>=1e9 || (Number(value)===0 && name!=='loss')) return null;
    if(['days','panels'].includes(name) && !Number.isInteger(Number(value))) return null;
    if((name==='days' && Number(value)>366) || (name==='sun' && Number(value)>24)) return null;
    values.push([name,value]);
  }
  return values;
}

export function solarProblem(prompt,language) {
  const text=prompt.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
  if(!/\d/u.test(text) || text.length>1200 || sensitive.test(text))return null;
  const perWatt=pricing.test(text), perKw=specific.test(text), count=countQuestion.test(text);
  const money=/(?:₹|\binr\b|\brs\.?\s*\d|rupees?\b|\b(?:lakh|lac|crore)s?\b|രൂപ)/u.test(text);
  const hasPanels=/\b(?:panels?|modules?)\b|പാനല|പാനൽ/u.test(text);
  const solar=hasPanels || /\b(?:solar|pv|psh|peak sun|rooftop)\b|\d\s*kwp\b|സോളാർ|പീക്ക് സൂര്യ/u.test(text);
  const hours=/\b(?:peak[ -]?sun(?:light)?|psh)\b|പീക്ക് സൂര്യ/u.test(text);
  const energy=/\b(?:generate|generation|production|produce|energy|output|units|kwh)\b|ഉത്പാദ|യൂണിറ്റ്/u.test(text);
  if(money && !solar && !/\d\s*kw\b/u.test(text))return null;
  if(!perWatt && !perKw && !(money && quote.test(text)) &&
      !(solar && (count || hours || energy || (hasPanels && /\d\s*(?:wp?\b|watts?\b|വാട്ട്)/u.test(text)))))return null;
  const ml=language==='ml' || (!language && /\p{Script=Malayalam}/u.test(text));
  const ask=key=>({question:clarify[key][ml?1:0]});
  if(/\b(?:months?|monthly|annual|annually|years?|yearly|weeks?|weekly)\b|മാസം|വർഷം/u.test(text) && !perKw)return ask('period');
  const entries=readNumbers(text);
  if(!entries?.length)return ask(money?'quote':'units');
  if(money && entries.filter(([k])=>k==='price').length===2){
    if(entries.length===2 && !perWatt && quote.test(text)){
      return {ml,problems:[{goal:'difference',inputs:{price:entries[0][1],other:entries[1][1]}}]};
    }
    const pairs=[entries.slice(0,2),entries.slice(2)];
    if(entries.length!==4 || entries[0][0]!==entries[2][0] ||
        !pairs.every(pair=>pair.some(([k])=>k==='kw') && pair.some(([k])=>k==='price')))return ask('quote');
    return {ml,problems:pairs.map(pair=>({goal:'perWatt',inputs:Object.fromEntries(pair)}))};
  }
  const x=Object.fromEntries(entries);
  if(entries.length!==Object.keys(x).length)return ask('units');
  const only=(...keys)=>Object.keys(x).every(k=>keys.includes(k));
  const solve=goal=>({ml,problems:[{goal,inputs:x}]});
  const array=x.panels && x.watts && !x.kw;
  const power=array || (x.kw && !x.panels && !x.watts);
  if(money || perWatt){
    if(!perWatt && !/\bcompare\b/u.test(text))return null;
    return x.price && power && only('price','kw','panels','watts') ? solve('perWatt') : ask('quote');
  }
  if(perKw)return x.kwh && power && only('kwh','kw','panels','watts') ? solve('yield') : ask('units');
  if(x.loss && (Number(x.loss)>=100 || !/(?:\bloss(?:es)?\b|നഷ്ട)/u.test(text)))return ask('losses');
  if(!x.loss && /\bloss(?:es)?\b/u.test(text) && !/\b(?:no|zero) loss(?:es)?\b/u.test(text))return ask('losses');
  if(!x.sun){
    if(count && !x.watts)return ask('panel');
    if((energy && !/\b(?:peak power|rated output|capacity|rated power)\b/u.test(text)) || x.kwh || x.days || x.loss)return ask('sun');
    if(count && x.kw && x.watts && only('kw','watts'))return solve('panels');
    if(array && only('panels','watts'))return solve('kw');
    return ask('units');
  }
  if(x.kwh && !x.days && !dayRate.test(text))return ask('period');
  if(x.kwh && x.days && dayRate.test(text) && Number(x.days)!==1)return ask('period');
  x.days??='1';
  x.loss??='0';
  if(x.kwh && !x.kw && !x.panels && only('kwh','watts','sun','days','loss')){
    if(count && !x.watts)return ask('panel');
    return solve(x.watts ? 'panels' : 'kw');
  }
  if(!count && power && only('kw','panels','watts','sun','days','loss'))return solve('kwh');
  return ask('units');
}

// Resume only the immediately preceding, scoped clarification. Reparse both
// questions instead of accepting numbers from an earlier assistant answer.
const missingUnit={
  panel:/^(?:w(?:p)?|watts?|വാട്ട്)(?: each| per panel)?$/u,
  sun:/^(?:peak[ -]?sun[ -]?hours?|psh|മണിക്കൂർ പീക്ക് സൂര്യപ്രകാശം)(?: per day)?$/u,
  period:/^(?:days?|ദിവസം)$/u,
  losses:/^(?:%|percent|ശതമാനം)\s*(?:loss(?:es)?|നഷ്ടം)$/u
};

export function resumeCalculation(prompt,last,language) {
  if(!last?.question || !last.answer)return null;
  const answer=prompt.toLowerCase().trim().replace(/\s+/gu,' ').match(/^\d+(?:\.\d{1,3})?\s*(.+?)[.!]?$/u);
  if(!answer)return null;
  const key=Object.keys(missingUnit).find(k=>clarify[k].includes(last.answer) && missingUnit[k].test(answer[1]));
  if(!key)return null;
  const prior=solarProblem(last.question,language);
  if(!clarify[key].includes(prior?.question))return null;
  const combined=solarProblem(last.question+' '+prompt,language);
  return combined?.problems ? combined : null;
}

// Independent closed-form verification. Use scaled integers and cross
// multiplication. Never trust formatting, operators or prose from a worker.
const S=1000n;
function scaled(text){
  const [integer,decimal='']=text.split('.');
  return BigInt(integer)*S+BigInt(decimal.padEnd(3,'0'));
}
function checkRatio({goal,inputs},ratio){
  if(!Array.isArray(ratio) || ratio.length!==2 ||
    !ratio.every(n=>typeof n==='string' && /^(0|[1-9]\d{0,59})$/u.test(n)))throw new Error('invalid_selection');
  const [n,d]=ratio.map(BigInt);
  if(!d)throw new Error('invalid_selection');
  const x=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,scaled(v)]));
  // Rated kW = a / b. For a target energy, invert the period estimate.
  let a=x.kw, b=S;
  if(x.panels){a=x.panels*x.watts;b=S*S*1000n;}
  if(x.sun){
    const exposure=x.sun*x.days*(100n*S-x.loss), unit=100n*S*S*S;
    if(goal==='kwh'){a*=exposure;b*=unit;}
    else {a=x.kwh*unit;b=S*exposure;}
  }
  if(goal==='panels'){
    // The chosen integer count must meet the target and its predecessor must fail.
    if(d!==1n || n*x.watts*b < a*S*1000n || (n-1n)*x.watts*b >= a*S*1000n)
      throw new Error('invalid_selection');
    return [n,d];
  }
  if(goal==='difference'){a=x.price>x.other ? x.price-x.other : x.other-x.price;b=S;}
  if(goal==='yield')[a,b]=[x.kwh*b,S*a];
  if(goal==='perWatt')[a,b]=[x.price*b,S*a*1000n];
  if(n*b!==a*d)throw new Error('invalid_selection');
  return [n,d];
}

function format([n,d],digits=3){
  const scale=10n**BigInt(digits);
  const value=(2n*n*scale+d)/(2n*d);
  if(!value && n)return '<0.'+'0'.repeat(digits-1)+'1';
  const decimal=(value%scale).toString().padStart(digits,'0').replace(/0+$/u,'');
  return (value/scale).toString()+(decimal?'.'+decimal:'');
}

export function verifiedAnswer(task,result){
  if(!result || Object.keys(result).length!==1 || !Array.isArray(result.ratios) ||
     result.ratios.length!==task.problems.length)throw new Error('invalid_selection');
  const values=task.problems.map((problem,i)=>checkRatio(problem,result.ratios[i]));
  const {goal,inputs:x}=task.problems[0], ml=task.ml;
  const value=format(values[0]);
  const power=x.kw ? x.kw+' kW' : x.panels+' × '+x.watts+' W';
  const scope=ml?'ഉപകരണങ്ങൾ, നികുതി, ഇൻസ്റ്റലേഷൻ, വാറന്റി എന്നിവയും താരതമ്യം ചെയ്യുക.':
    'Check whether both offers include the same equipment, tax, installation and warranty.';
  if(goal==='difference')return ml ? 'രണ്ട് ക്വട്ടേഷനുകളുടെയും വ്യത്യാസം ₹'+value+' ആണ്. '+scope :
    'The two quoted totals differ by ₹'+value+'. '+scope;
  if(goal==='perWatt'){
    const lines=values.map((pair,i)=>{
      const input=task.problems[i].inputs;
      const name=values.length===2 ? (i===0?'A · ':'B · ') : '';
      const watts=input.kw ? format([scaled(input.kw),1n]) : format([scaled(input.panels)*scaled(input.watts),S*S]);
      return name+'₹'+input.price+' ÷ '+watts+' W → ₹'+format(pair,4)+'/W';
    });
    if(values.length===2)lines.push(scope);
    return lines.join('\n');
  }
  if(goal==='yield')return ml ? 'ആ കാലയളവിലെ സ്പെസിഫിക് യീൽഡ് '+value+' kWh/kWp ആണ്.' :
    'Specific yield is '+value+' kWh/kWp for that period. I divided '+x.kwh+' kWh by the rated capacity ('+power+').';
  if(goal==='kw' && !x.sun)return power+' = '+format(values[0],6)+' kWp. '+(ml?
    'ഇത് പാനലുകളുടെ ആകെ റേറ്റഡ് ശേഷിയാണ്.':'That’s the combined panel rating. Actual output varies with conditions.');
  let answer;
  if(goal==='panels'){
    const rating=format([values[0][0]*scaled(x.watts),S*1000n],6);
    answer=ml ? x.watts+' W വീതമുള്ള '+value+' പാനലുകളുടെ ആകെ ശേഷി '+rating+' kWp ആണ്.' :
      value+' panels rated at '+x.watts+' W each give '+rating+' kWp. I rounded the panel count up to reach your target.';
  }else if(goal==='kwh'){
    answer=ml ? 'ഏകദേശം '+value+' kWh ലഭിക്കാം.' : 'That works out to about '+value+' kWh from '+power+'.';
  }else{
    answer=ml ? 'കണക്കനുസരിച്ച് ഏകദേശം '+value+' kWp വേണം.' :
      'The estimated panel capacity for '+x.kwh+' kWh is about '+value+' kWp.';
  }
  if(x.sun){
    const assumptions=ml ? x.days+' ദിവസം, ദിവസവും '+x.sun+' പീക്ക് സൺ അവേഴ്സ്, '+x.loss+'% നഷ്ടം എന്ന കണക്കിലാണ്.' :
      'I used '+x.sun+' peak sun hours per day for '+x.days+(Number(x.days)===1?' day':' days')+' and '+x.loss+'% losses.';
    answer+=' '+assumptions;
  }
  return answer+' '+(ml?'സൈറ്റ് പരിശോധിച്ച് ഡിസൈൻ ഉറപ്പാക്കണം.':'This is a planning estimate. Have the installer verify the design on site.');
}
