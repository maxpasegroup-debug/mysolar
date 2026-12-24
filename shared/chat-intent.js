import {conversationBody} from './social.js';

// A small supervised classifier for conversational requests. Its output can
// only select a local operation. It cannot create a search term, a tool call,
// a price or a reply. Both the browser and API use the same examples.
const examples={
  identity:[
    'who are you', 'who r you', 'who exactly are you', 'who am I talking to', 'what should I call you',
    'can you introduce yourself', 'would you tell me your name', 'tell me a little about yourself',
    'what is your name', 'tell me who you are', 'give me your introduction', 'may I know your name',
    'what do I call you', 'who is this assistant', 'your name please', 'can I know more about you',
    'who do I have the pleasure of speaking with', 'who am I chatting with', 'who is this',
    'what is your name and what are your capabilities',
    'who am I speaking to', 'who is answering me', 'tell me your name and what you can do', 'introduce yourself and what you do',
    'what is your name and what can you help me with', 'tell me a bit about who you are',
  ],
  details:[
    'more details', 'explain this in detail', 'go into greater detail', 'explain further', 'tell me more',
    'show the details', 'expand', 'explain again', 'explain why', 'more information', 'elaborate',
    'give me a detailed breakdown', 'expand on your last answer', 'a bit more information about these',
    'show me all the details of each one', 'explain the above results', 'explain those in depth',
    'can you elaborate on that', 'provide full product names and specifications', 'show the full list',
    'break these down by product', 'include the complete specs and pricing for each item',
    'show it as a table', 'convert these results into a table', 'give the same data in tabular form',
    'detailed table', 'give as table format', 'put them in a table with all details', 'tabulate',
    'reformat this as a table', 'present the previous answer in table format', 'make a comparison table',
    'display everything side by side', 'compare them in a table', 'list each product with its price and source',
    'can I get that in a table', 'add columns for prices ratings and links', 'table with more info',
    'full information on the products above', 'add a column with the source links', 'compare these options',
    'table format', 'tabular format', 'give it in table form', 'make it a table', 'show the sources in a table',
    'show prices and links in a table', 'table of ratings in watts', 'a table with the exact product specifications',
    'organize the list into rows and columns', 'show the price and rating for each product',
    'full name of each item', 'add the brand model capacity and watts', 'include seller and prices',
    'could you also provide the specifications of those items', 'show a detailed table with sources',
    'give them to me in a simple table', 'show that table again', 'more on this please', 'full breakdown',
    'repeat the same as above', 'show me the sources', 'explain the differences between them',
    'list the links', 'put everything together', 'what are these prices for', 'compare the sources',
    'include the price per watt for each', 'more info on those products', 'show all in table format',
    'the previous results in a chart', 'what are their specs', 'show each with its model number',
    'how about a table', 'list the prices in this table', 'what about a table', 'where did the information come from',
    'add more details to these prices', 'what do these prices include', 'give a table of those products',
    'show their ratings', 'give the prices for each of them', 'list the model names',
    'show me that in tables', 'show full information in table format', 'can you put it in a tabular format',
    'arrange the above as a table', 'share it in a table', 'send me a table', 'put it into a table',
    'display all available details', 'with brand name and cost per watt in table format',
    'list out each brand in detail', 'details for the same items', 'do that for all of them',
    'കൂടുതൽ വിവരങ്ങൾ തരൂ', 'പട്ടികയായി കാണിക്കൂ', 'टेबल में दिखाओ', 'और जानकारी दो', 'அட்டவணையாக காட்டு'
  ],
  summary:[
    'summarize', 'give a brief summary', 'shorten the answer', 'in short', 'make it shorter',
    'summarize product prices', 'give a summary of these prices',
    'sum this up', 'in a nutshell', 'short version', 'briefly explain', 'just summarize it', 'just the main points', 'overview of those results', 'summarise the above',
  ],
  lowest:[
    'which products are cheapest', 'cheapest products', 'which is cheapest', 'show me the cheapest product',
    'which one is the cheapest', 'which is cheaper', 'which of those costs less', 'lowest listed price',
    'show the most affordable option', 'sort by price low to high', 'which has the lowest price per watt',
    'order from cheapest to most expensive', 'rank them by price', 'compare the lowest rates',
  ],
  highest:[
    'which is the most expensive', 'highest listed price', 'which products cost the most',
    'sort by price high to low', 'most expensive products', 'which has the highest price per watt',
    'list in descending order of price', 'sort by price descending',
  ],
  // Requests about a subject must not get turned into instructions to
  // transform the last answer, even when the vocabulary overlaps.
  topic:[
    'what is a table', 'what is table format', 'how to make a table', 'what are tables',
    'what is a product', 'how do you compare prices', 'where are the products', 'how do I get started',
    'who are they', 'how are you', 'what can you do', 'what about me', 'what is an assistant',
    'show products', 'product prices', 'price list', 'how are prices set', 'products with prices',
    'what is a rating', 'what is a name', 'tell me a story', 'who do you work for',
    'what does a table look like', 'what is a price table', 'how do you create tables',
    'what is the price', 'what is this', 'what can you tell me', 'which is it', 'can you help me',
    'how many watts', 'what are product details', 'create a table in sql',
    'what is your pricing model', 'what is your price', 'how much do you cost',
  ]
};

const polite=new Set(('hi hello hey yes ok okay please kindly now also just and but then me could would can will may '+
  'a an the as into in with of for to on by i want need like it again get some give provide show tell do this these those them').split(' '));
const words=text=>(text.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]).filter(word=>!polite.has(word));
const samples=Object.entries(examples).flatMap(([intent,lines])=>lines.map(line=>({intent,words:words(line)})))
  .filter(row=>row.words.length);
const vocabulary=new Set(samples.flatMap(sample=>sample.words));
const identityTerms=new Set(examples.identity.flatMap(words));

// Spelling variants are learned from the same bounded vocabulary. Resolve
// only a single unambiguous insertion, deletion or adjacent transposition.
function variants(word){
  const set=new Set();
  for(let i=0;i<word.length;i++){
    set.add(word.slice(0,i)+word.slice(i+1));
    if(i)set.add(word.slice(0,i-1)+word[i]+word[i-1]+word.slice(i+1));
  }
  return set;
}
const spelling=new Map();
for(const word of vocabulary){
  if(!/^[a-z]{5,}$/.test(word))continue;
  for(const variant of variants(word)){
    if(spelling.has(variant) && spelling.get(variant)!==word)spelling.set(variant,null);
    else spelling.set(variant,word);
  }
}
function knownWord(word){
  if(vocabulary.has(word))return word;
  if(!/^[a-z]{4,18}$/.test(word))return;
  if(spelling.has(word))return spelling.get(word);
  const matches=[...variants(word)].filter(v=>v.length>=5 && vocabulary.has(v));
  if(matches.length===1)return matches[0];
}

// Nearest example by cosine similarity over words and adjacent word pairs.
// Rare words count more than common request phrasing. An unknown subject
// (such as "inverters" or "tennis") always goes through normal routing.
function features(tokens){
  return new Set([...tokens,...tokens.slice(1).map((w,i)=>tokens[i]+' '+w)]);
}
const frequency=new Map();
for(const sample of samples){
  sample.terms=features(sample.words);
  for(const term of sample.terms)frequency.set(term,1+(frequency.get(term)||0));
}
const weight=term=>(term.includes(' ')?0.35:1)*(1+Math.log((samples.length+1)/((frequency.get(term)||0)+1)));
const norm=terms=>Math.sqrt([...terms].reduce((sum,w)=>sum+weight(w),0));
for(const sample of samples)sample.norm=norm(sample.terms);

export function localChatIntent(prompt){
  if(!prompt || prompt.length>220 || /[\p{N}@/\\{}=<>]/u.test(prompt))return null;
  const body=conversationBody(prompt);
  const tokens=words(body).map(knownWord);
  if(!tokens.length || tokens.length>28 || tokens.some(w=>!w))return null;
  const terms=features(tokens),length=norm(terms);
  let best=0,choice=null;
  for(const row of samples){
    let common=0;
    for(const word of row.terms)if(terms.has(word))common+=weight(word);
    const score=common/(length*row.norm);
    if(score>best){best=score;choice=row.intent;}
  }
  if(choice==='topic'||best<0.35)return null;
  const firstPerson=/\bwho (?:am i (?:talking|speaking|chatting) (?:with|to)|is (?:this|answering me)|do i have the pleasure of speaking with)$/u.test(body);
  if(choice==='identity' && (!(firstPerson || /\b(?:you|your|yourself|assistant)\b/u.test(body)) ||
      !tokens.every(w=>identityTerms.has(w)) ||
      !tokens.some(w=>['who','name','call','yourself','introduce','introduction','speaking','talking'].includes(w))))return null;
  if(choice==='summary' && !tokens.some(w=>/^(?:short\w*|summ\w*|brief\w*|main|sum|overview|nutshell)$/.test(w)))return null;
  if(choice==='highest' && !tokens.some(w=>/^(?:expensive|highest|high|most|descending)$/.test(w)))return null;
  if(choice==='lowest' && !tokens.some(w=>/^(?:cheap\w*|low\w*|less|affordable|rank|sort)$/.test(w)))return null;
  const referent=/\b(?:these|those|their|them|each|above|previous|last|same)\b/u.test(body);
  if(choice==='details' && !referent && !tokens.some(w=>/^(?:table\w*|tabul\w*|deta\w*|more|info\w*|specs|specifications|full|break\w*|expand|compare|elaborate|further|explain|include|add|side|columns|rows|reformat|complete|repeat|above|sources|links|differences|chart|[^\x00-\x7F]+)$/.test(w)))return null;
  return choice;
}

// Detail and format requests describe an operation on evidence, never a
// new search. Missing context is handled locally by the conversation model.
export function presentationIntent(prompt){
  const intent=localChatIntent(prompt);
  return ['details','summary','lowest','highest'].includes(intent) ? intent : null;
}
