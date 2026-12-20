// Number words adapted from AI4Bharat and Indic Tiny TTS. See docs/VOICE_MODELS.md.
import words from './indic-numbers.json' with { type:'json' };

// Decimal point, percent, rupees, kilowatt, hour, megawatt.
const labels = {
  ml:['ദശാംശം','ശതമാനം','രൂപ','കിലോവാട്ട്','മണിക്കൂർ','മെഗാവാട്ട്'],
  hi:['दशमलव','प्रतिशत','रुपये','किलोवाट','घंटा','मेगावाट'],
  ta:['புள்ளி','சதவீதம்','ரூபாய்','கிலோவாட்','மணி','மெகாவாட்'],
  te:['పాయింట్','శాతం','రూపాయలు','కిలోవాట్','గంట','మెగావాట్'],
  kn:['ದಶಮಾಂಶ','ಶೇಕಡಾ','ರೂಪಾಯಿ','ಕಿಲೋವಾಟ್','ಗಂಟೆ','ಮೆಗಾವಾಟ್'],
  mr:['दशांश','टक्के','रुपये','किलोवॅट','तास','मेगावॅट'],
  bn:['দশমিক','শতাংশ','টাকা','কিলোওয়াট','ঘণ্টা','মেগাওয়াট'],
  as:['দশমিক','শতাংশ','টকা','কিলোৱাট','ঘণ্টা','মেগাৱাট'],
  gu:['દશાંશ','ટકા','રૂપિયા','કિલોવોટ','કલાક','મેગાવોટ'],
  pa:['ਦਸ਼ਮਲਵ','ਫੀਸਦੀ','ਰੁਪਏ','ਕਿਲੋਵਾਟ','ਘੰਟਾ','ਮੈਗਾਵਾਟ'],
  or:['ଦଶମିକ','ପ୍ରତିଶତ','ଟଙ୍କା','କିଲୋୱାଟ','ଘଣ୍ଟା','ମେଗାୱାଟ']
};

function scaleName(code,scale,value,following) {
  const table = words[code];
  if (scale === 'hundreds') return table.hundreds[value-1][following];
  if (scale === 'thousand' && (code === 'ml' || code === 'ta')) {
    const tamil = code === 'ta';
    if (value === 1) return (tamil ? ['ஆயிரம்','ஆயிரத்து'] : ['ആയിരം','ആയിരത്തി'])[following];
    if (value === 5) return (tamil ? ['ஐயாயிரம்','ஐயாயிரத்து'] : ['അയ്യായിരം','അയ്യായിരത്തി'])[following];
    return table.units[value].slice(0,-1) + (tamil ? ['ாயிரம்','ாயிரத்து'] : ['ായിരം','ായിരത്തി'])[following];
  }
  if (code === 'te' && value === 1)
    return {thousand:'వెయ్యి',lakh:'ఒక లక్ష',crore:'ఒక కోటి'}[scale];
  const one = {ta:'ஒரு',ml:'ഒരു'}[code] || table.units[1];
  return (value === 1 ? one : table.units[value]) + ' ' + table[scale][following];
}

export function indicNumber(value,code) {
  const [integer,fraction] = value.split('.');
  const {units} = words[code];
  const digits = s => Array.from(s,c => units[Number(c)]).join(' ');
  // Preserve leading zeros and read long identifiers and phone numbers digit by digit.
  if (integer.length > 9 || /^0\d/.test(integer))
    return digits(integer) + (fraction ? ' ' + labels[code][0] + ' ' + digits(fraction) : '');
  let rest = Number(integer);
  const parts = [];
  for (const [scale,place] of [['crore',10000000],['lakh',100000],['thousand',1000],['hundreds',100]]) {
    const count = Math.floor(rest / place);
    rest %= place;
    if (count) parts.push(scaleName(code,scale,count,Number(Boolean(rest))));
  }
  if (rest || !parts.length) parts.push(units[rest]);
  if (fraction) parts.push(labels[code][0],digits(fraction));
  return parts.join(' ');
}

const chillu = {ണ:'ൺ',ന:'ൻ',ര:'ർ',ല:'ൽ',ള:'ൾ',ക:'ൿ'};
// The bundled transliteration lexicon spells unknown words letter by letter
// and reads "quotes" as "cuties". Prefer common local pronunciations here.
const malayalamWords = new Map(Object.entries({
  ummukulsu:'ഉമ്മുകുൽസു', ummu:'ഉമ്മു', dashboard:'ഡാഷ്ബോർഡ്',
  panels:'പാനലുകൾ', inverter:'ഇൻവെർട്ടർ', inverters:'ഇൻവെർട്ടറുകൾ',
  quote:'ക്വോട്ട്', quotes:'ക്വോട്ടുകൾ', quotations:'ക്വോട്ടേഷനുകൾ',
  kwp:'കിലോവാട്ട് പീക്ക്', kva:'കിലോ വോൾട്ട് ആമ്പിയർ',
  python:'പൈത്തൺ', num:'നമ്പർ'
}));

function malayalamText(text) {
  const operators = {'+':'പ്ലസ്','−':'മൈനസ്','×':'ഗുണം','÷':'ഹരിച്ചാൽ','=':'സമം'};
  return text
    .replace(/\b(?:INR|Rs\.?)\s*(?=\d)/giu,'₹')
    .replace(/₹\s*1(?!\d|\.\d)/gu,'ഒരു രൂപ')
    .replace(/(?<![\d.])1(?=\s*(?:%|[km]wh?\b|kwp\b|kva\b|രൂപ|മണിക്കൂർ|ദിവസം|വർഷം))/giu,'ഒരു ')
    .replace(/(?<=\d)\s+-\s+(?=\d)/gu,' മൈനസ് ')
    .replace(/(?<=\d)\s*([+−×÷=])\s*(?=\d)/gu,(_,op) => ' ' + operators[op] + ' ')
    .replace(/\b(?:[A-Z]\.){2,}/gu,word => word.replaceAll('.',''))
    .replace(/\.{3,}|…/gu,',')
    .replace(/[:;]\s*$/u,'.');
}

export function indicText(value,{code,lexicon,vocab}) {
  const [,percent,currency,kw,hour,mw] = labels[code];
  const english = word => {
    const key = word.toLowerCase();
    if (key === 'kw' || key === 'mw') return key === 'kw' ? kw : mw;
    if (key === 'kwh' || key === 'mwh') return (key === 'kwh' ? kw : mw) + ' ' + hour;
    if (key === 'inr') return currency;
    if (code === 'ml' && malayalamWords.has(key)) return malayalamWords.get(key);
    if (lexicon.has(key) && !/^(AC|DC|PV|AI|EMI|GST|OTP|KSEB|MNRE|ROI|URL)$/.test(word)) return lexicon.get(key);
    return Array.from(key,c => lexicon.get(c)).join(' ');
  };
  let text = value.normalize('NFC').replace(/([ണനരലളക])്\u200d/gu,(_,c) => chillu[c])
    .replace(/[\u200b-\u200d\ufeff]/gu,'')
    .replace(/[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/gu,
      c => String((c.charCodeAt(0) & 15) - 6))
    .replace(/(?<=\d),(?=\d{2,3}(?:,|\D|$))/g,'');
  if (code === 'ml') text = malayalamText(text);
  text = text
    .replace(/₹\s*(\d+(?:\.\d+)?)/gu,'$1 ' + currency)
    .replace(/\d+(?:\.\d+)?/g,n => ' ' + indicNumber(n,code) + ' ')
    .replace(/%/g,' ' + percent + ' ')
    .replace(/[a-z]+/gi,word => ' ' + english(word) + ' ')
    .replace(/[।॥.]/gu,vocab.has('।') ? '।' : '.')
    .replace(/[–—:;]+/gu,',').normalize('NFC');
  if (code === 'as') text = text.replaceAll('র','ৰ');
  if (code === 'ml') text = text
    .replace(/ശതമാനം\s+ആണ്(?=\s|[,.!?।]|$)/gu,'ശതമാനമാണ്')
    .replace(/രൂപ\s+ആണ്(?=\s|[,.!?।]|$)/gu,'രൂപയാണ്');
  return Array.from(text,c => vocab.has(c) ? c : /\p{Mark}/u.test(c) ? '' : ' ')
    .join('').replace(/\s+/gu,' ').replace(/ +([,.!?।])/gu,'$1').trim();
}
