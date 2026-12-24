import {deepSearchTerms,normalizeInitials} from '../../shared/web-search.js';

const segmenter=new Intl.Segmenter('en',{granularity:'sentence'});
const abbreviation=/(?:\b(?:dr|prof|mr|mrs|ms|sr|jr|st)|\b[A-Za-z])\.$/iu;
const promo=/\b(?:get (?:all )?(?:the )?latest|latest (?:breaking )?news|news (?:updates?|photos?|videos?)|top stories|photos?[,]? (?:and )?videos?|saved searches|signed in with another tab|subscribe (?:now|to)|sign (?:in|up) to|enable javascript|accept (?:all )?cookies|posts (?:about|tagged)|essay for students|hire \w+ on the web)\b/iu;
const unrelated=/\b(?:may refer to|disambiguation|wiki,? age|wife,? family|birthday wishes|quotes (?:and|&) images)\b/iu;
const normalize=text=>normalizeInitials(text.normalize('NFKC').replace(/\s+/gu,' ')).toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();

// These are requests for an introduction. Questions asking for an attribute,
// a current office holder, or a news update need the normal search path.
export function definitionSubject(query){
  const text=query.trim().replace(/\s+/gu,' ').replace(/[?.!]+$/u,'').replace(/[, ]+(?:in short|briefly|in brief|please)$/iu,'');
  const lead=text.match(/^(?:(?:hi+|hello|hey|please)[, ]+)?(who (?:is|was)|who['’]s|what (?:is|are)|what['’]s|define|tell me about|(?:a )?(?:short )?biography of) (.+)$/iu);
  if(!lead || /\b(?:latest|current|today|now|news|price|rate|cost|how|why|when|where|difference|between|married|born|made|worth|in|at|from|with|of|to|for|by|and|or|doing)\b|['’]s\b/iu.test(lead[2]))return;
  const name=deepSearchTerms(text);
  if(!name || name.split(' ').length>7)return;
  return {name,person:/^(?:who|.*biography)/iu.test(lead[1])};
}

export function exactSubject(subject,title){
  return normalize(title).replace(/^(?:dr|prof|the) /u,'')===subject.name;
}

export function completeSentences(text){
  const sentences=[];
  let line='';
  for(const {segment} of segmenter.segment(text)){
    line+=segment;
    const sentence=line.trim();
    if(abbreviation.test(sentence))continue;
    if(/[.!।。]$/u.test(sentence) && !/(?:…|\.{2,})[.!]?$/u.test(sentence))sentences.push(sentence);
    line='';
  }
  return sentences;
}

export const searchBoilerplate=text=>promo.test(text);

const relation=/^(?:is|are|was|were|serves? as|served as|refers? to|means|stands for|became|founded|invented|developed|discovered|describes|consists of) (.+)/u;
function introduction(tail){
  const description=tail.match(relation)?.[1];
  return description && description.split(' ').length>=2 &&
    !/^(?:in|on|at|here|today|now|named after|celebrated|being|not|also a guest)\b/u.test(description);
}

// A mention, or even an exact title, is insufficient. Require a sentence
// about the subject itself. A matched reference introduction can expand a
// name or acronym without repeating the abbreviated spelling in its body.
export function definitionPassage(subject,page,excerpt){
  if(promo.test(page.title) || unrelated.test(page.title+' '+excerpt))return;
  const phrase=' '+subject.name+' ';
  const title=page.title.split(/\s+(?:\||[-–—])\s+/u)[0];
  const exact=exactSubject(subject,title);
  // An encyclopedia can also return subtopics such as a person's views,
  // possessions, or a building named after them. They are not biographies.
  if(page.publisher==='en.wikipedia.org' && !exact)return;
  // Some indexes concatenate a heading and the article introduction.
  // Strip it only when the body repeats the full subject.
  if(exact && excerpt.startsWith(title+' ') && /^(?:Before|After|During|Born|Dr\.?) /u.test(excerpt.slice(title.length+1)) &&
      (' '+normalize(excerpt.slice(title.length))+' ').includes(phrase))
    excerpt=excerpt.slice(title.length).trimStart();
  const sentences=completeSentences(excerpt);
  let supporting;
  for(const sentence of sentences){
    if(sentence.length<20 || sentence.length>420 || promo.test(sentence))continue;
    const body=' '+normalize(sentence.replace(/\([^()]*\)/gu,' '))+' ';
    const pos=body.indexOf(phrase);
    const alias=exact && [...sentence.matchAll(/\(([^()]*)\)/gu)].some(([,s])=>normalize(s.split('/')[0])===subject.name);
    const expanded=page.reference && (pos>=0 || body.includes(' '+subject.name.split(' ').at(-1)+' ') ||
      body.trim().replace(/^the /u,'').split(' ').map(word=>word[0]).join('').startsWith(subject.name));
    if(exact && (expanded || alias) && sentence===sentences[0]){
      const verb=body.search(/\b(?:is|was|are|were|refers to|served as)\b/u);
      if(verb>0 && introduction(body.slice(verb).trim()))return {text:sentence,strength:3};
    }
    if(pos<0)continue;
    const before=body.slice(0,pos).trim();
    const tail=body.slice(pos+phrase.length).trim();
    if(introduction(tail)){
      if(!before || /^(?:a|an|the|dr|prof|sir)$/u.test(before) ||
          exact && (/\bknown as$/u.test(before) || /^(?:before|after|during|as|born)\b/u.test(before)))
        return {text:sentence,strength:2};
    }
    // A useful supporting passage can describe the subject's function.
    // Don't pick similarly named songs, streets or products as definitions.
    if(!subject.person && exact && ((!before || /^(?:a|an|the)$/u.test(before)) && relation.test(tail) ||
        /\b(?:use[sd]?|observes?|measures?|provides?|converts?|produces?|enables?|allows?|helps?)\b/u.test(body)))
      supporting??={text:sentence,strength:1};
  }
  return supporting;
}
