import {requestedLanguage} from '../../../shared/voice-language.js';
import {findChatLanguage} from '../../../shared/chat-languages.js';
import {webIntent} from '../../../shared/web-search.js';
import {presentWebAnswer} from '../../../shared/web-presentation.js';

// Only customer tools are available here. Record IDs come from the customer's own results.
const records = {
  enquiry: ['requests', '/customer/enquiries', 'My requests'],
  quotations: ['quotes', '/customer/quotations', 'My Quotes'],
  orders: ['orders', '/customer/orders', 'My Orders'],
  projects: ['installations', '/customer/installation', 'Installation'],
  invoices: ['invoices', '/customer/invoices', 'Invoices'],
  service: ['service requests', '/customer/service', 'Service & Support']
};

export const suggestions=[
  {label:'Solar Products', topic:'catalogue'},
  {label:'Get a quote', topic:'newQuote'},
  {label:'My Quotes', topic:'quotations'},
  {label:'My Orders', topic:'orders'}
];

const quoteLink={label:'Get a quote',href:'/customer/enquiry/new?guided=1'};
const catalogueLink={label:'Solar Products',href:'/search'};
const companyLink={label:'Find Solar Companies',href:'/vendors'};
const supportLink={label:'Contact Us',href:'/support'};
// Only a generated answer may be rendered in an assistant bubble. The tool
// results and navigation labels are separate UI elements, even on failure.
export function generatedText(result) {
  if(typeof result?.answer!=='string' || !result.answer.trim()) throw new Error('missing_answer');
  return result.answer.trim();
}

export async function welcomeMessage(api,landing,locale) {
  const language=findChatLanguage(locale)?.code;
  const response=await api(landing?'/public/assistant':'/customer/sia/welcome','POST',{
    ...(landing && {welcome:true}),...(language && {language})
  });
  return generatedText(response);
}

function conversation(prompt,previous,locale,web) {
  const requested=requestedLanguage(prompt,previous?.languageRequest);
  const language=requested || previous?.language || findChatLanguage(locale)?.code;
  return {
    body:{prompt,...(language && {language}),...(!web && previous?.prompt && {previous:previous.prompt})},
    context:{prompt,language,languageRequest:!!requested}
  };
}

export const visitorSuggestions=[
  {label:'Explore solar products',topic:'catalogue'},
  {label:'Find a distributor',topic:'companies'},
  {label:'Get a quote',topic:'newQuote'},
  {label:'Contact support',topic:'support'}
];
const equipment=[
  {label:'Solar panels',topic:'panel',pattern:/\bpanels?\b|സോളാർ പാനൽ|पैनल/i},
  {label:'Inverters',topic:'inverter',pattern:/\binverters?\b|ഇൻവെർട്ടർ|इन्वर्टर/i},
  {label:'Batteries',topic:'battery',pattern:/\b(batter(y|ies)|storage)\b|ബാറ്ററി|बैटरी/i}
];

// Prompt text goes to the assistant only. Public catalogue lookups receive
// a known category, never a visitor's message, contact details or record IDs.
async function visitorOptions(text,selected,signedIn,api) {
  if(selected?.href)return [selected];
  const topic=selected?.topic || questionTopic(text);
  const account=signedIn ? {label:'My workspace',href:'/customer/home'} : {label:'Customer sign in',href:'/customer/login'};
  if(topic==='support')return [supportLink];
  if(!signedIn && /\b(sign[ -]?up|register|create (an? )?account)\b/i.test(text)){
    return [{label:'Create an account',href:'/register'},account];
  }
  if(topic==='companies')return [companyLink];
  if(topic==='newQuote' || (topic==='quotations' && !/\bmy\b/i.test(text)))return [companyLink,signedIn?quoteLink:account];
  if(Object.hasOwn(records,topic) || /\b(log[ -]?in|sign[ -]?in|account|password)\b/i.test(text))return [account,supportLink];
  if(topic==='comparison')return [catalogueLink,companyLink];
  if(!selected && /\b(how|what|why|explain|work|works)\b/i.test(text) && ['storage','solar'].includes(topic)){
    return [{label:'Learn about solar',href:'/solar-basics'},catalogueLink];
  }
  const product=equipment.find(item=>selected?selected.topic===item.topic:item.pattern.test(text));
  if(product){
    const more={label:'Browse '+product.label.toLowerCase(),href:'/search?search='+product.topic};
    const result=await api('/public/products?kind=product&pageSize=3&search='+product.topic);
    const matches=result.items.filter(item=>item?.id && typeof item.name==='string' && item.name.trim());
    if(!matches.length)return [catalogueLink,companyLink];
    return [...matches.slice(0,3).map(item=>({label:item.name,href:'/product?id='+encodeURIComponent(item.id)})),more];
  }
  if(['catalogue','solar','storage'].includes(topic))return [...equipment,catalogueLink];
  return visitorSuggestions;
}

function selection(text,option,previous) {
  return option || (/^[1-9]$/.test(text) ? previous?.options?.[Number(text)-1] : null);
}

function previousResults(text,previous) {
  if(!previous?.web || !previous.prompt)return;
  const last={topic:{kind:'web',query:previous.prompt},reply:previous};
  const intent=webIntent(text,{marketplace:true,last});
  if(!intent?.view)return;
  const formatted=presentWebAnswer(previous.web,intent.view,intent.kinds);
  if(formatted)return {...previous,text:formatted.answer,web:formatted.web};
}

export async function visitorReply({prompt,option,previous,api,signedIn=false,locale,onProgress}) {
  const text=prompt.trim();
  const selected=selection(text,option,previous);
  const saved=!selected && previousResults(text,previous);
  if(saved)return saved;
  const web=!selected && webIntent(text,{marketplace:true});
  const {body,context}=conversation(selected?.label || text,previous,locale,web);
  const [result,options]=await Promise.all([
    api('/public/assistant','POST',body,web?{onProgress}:undefined),
    web ? undefined : visitorOptions(text,selected,signedIn,api).catch(()=>[catalogueLink])
  ]);
  return {text:generatedText(result),...(result.web?{web:result.web}:{options}),...context};
}

function questionTopic(text) {
  if (/\b(get|request|need|create|new|want|send)\b.*\b(quote|quotation|estimate|enquiry)\b/i.test(text) && !/\bmy\b/i.test(text)) return 'newQuote';
  if (/\b(compare|check|review)\b.*\b(quote|quotation)s?\b/i.test(text) && !/\bmy\b/i.test(text)) return 'comparison';
  if (/\b(quote|quotation)s?\b|ക്വട്ടേഷൻ|कोटेशन/i.test(text)) return 'quotations';
  if (/\b(service|repairs?|complaints?|tickets?)\b/i.test(text)) return 'service';
  if (/\b(invoices?|payments?)\b|ഇൻവോയ്സ്|चालान/i.test(text)) return 'invoices';
  if (/\b(installations?|project)s?\b|ഇൻസ്റ്റലേഷൻ|इंस्टॉलेशन/i.test(text)) return 'projects';
  if (/\b(orders?|delivery|shipment|track)\b|ഓർഡർ|ऑर्डर/i.test(text)) return 'orders';
  if (/\b(enquir(y|ies)|inquir(y|ies)|requests?)\b|അന്വേഷണ/i.test(text)) return 'enquiry';
  if (/\b(companies|company|installers?|dealers?|vendors?|distributors?)\b/i.test(text)) return 'companies';
  if (/\b(support|contact|human|agent|call)\b/i.test(text)) return 'support';
  if (/\b(price|cost|sizing|savings?|how many|how much)\b/i.test(text)) return 'newQuote';
  if (/\b(warranty|compare|specifications?)\b/i.test(text)) return 'comparison';
  if (/\b(find|show|search|browse|buy|looking for|shop|catalogue|products?)\b/i.test(text)) return 'catalogue';
  if (/\b(batter(y|ies)|storage|kwh|kw)\b|ബാറ്ററി|बैटरी/i.test(text)) return 'storage';
  if (/\b(solar|panels?|inverters?|electricity|grid)\b|സോളാർ|സൗര|सोलर/i.test(text)) return 'solar';
  if (/^(hi+|hello|hey|hai|help|thanks?|thank you)\b|^(ഹായ്|നമസ്കാരം|नमस्ते)/i.test(text)) return 'hello';
}

function catalogueQuery(text) {
  return text.replace(/^(please\s+)?(show|find|search|browse|buy|shop|looking for)\b\s*(me\s+)?(for\s+)?/i,'')
    .replace(/[?.!]+$/,'').trim().replace(/^(solar )?(products?|catalogue)$/i,'')
    .replace(/^(solar )?(panels|inverters)$/i,'$2').replace(/^(panel|inverter)s$/i,'$1')
    .replace(/^(solar )?batteries$/i,'battery').slice(0,100);
}

export async function customerReply({prompt,option,previous,api,locale,onProgress}) {
  const text=prompt.trim();
  const selected=selection(text,option,previous);
  const saved=!selected && previousResults(text,previous);
  if(saved)return saved;
  const intent=questionTopic(text);
  const topic=selected?.topic || (previous?.search && (!intent || ['solar','storage'].includes(intent)) ? 'catalogue' : intent);
  // Never send selected labels, prior questions or private record lookups
  // through web search. Ordinary product searches keep the catalogue tool.
  const web=!selected && !Object.hasOwn(records,topic) && webIntent(text,{marketplace:true});
  const {body,context}=conversation(selected?.label || text,previous,locale,web);
  const ask=async (tool,input)=>{
    const result=await api('/customer/sia/messages','POST',{
      requestId:crypto.randomUUID(),tool,input,useProvider:true,expectedProvider:'ummukulsu',
      ...(tool==='categories'?body:{prompt:text})
    },web?{onProgress}:undefined);
    return {text:generatedText(result),facts:result.facts || [],web:result.web};
  };

  if (Object.hasOwn(records,topic)) {
    const [,href,label]=records[topic];
    const tracking=!['enquiry','quotations'].includes(topic);
    if (!selected?.id) {
      // This is a record picker, not a model response. Keep IDs and private
      // labels out of future general conversation prompts.
      const endpoint=tracking ? '/customer/operations/list/'+topic : '/customer/sia/options?tool='+topic;
      const {items}=await api(endpoint);
      return {empty:!items.length,language:context.language,options:[
        ...items.slice(0,4).map(item=>({label:item.label,topic,id:item.id})),
        {label,href},...(!items.length?[quoteLink]:[])
      ]};
    }
    const input=tracking ? {kind:topic,id:selected.id} : topic==='quotations' ? {ids:[selected.id]} : {id:selected.id};
    const result=await ask(tracking?'tracking':topic,input);
    return {text:result.text,language:context.language,options:[{label,href:result.facts[0]?.href || href}]};
  }

  if (topic==='catalogue' && !web) {
    const search=selected ? '' : catalogueQuery(text);
    if (search) {
      const result=await ask('catalogue',{search});
      const matches=result.facts.filter(f=>f.href?.startsWith('/product?id='));
      return {text:result.text,language:context.language,options:[...matches.slice(0,4).map(f=>({
        label:f.text.split('; supplied brand:')[0],href:f.href
      })),catalogueLink]};
    }
  }
  const result=await ask('categories',{});
  if(result.web)return {...context,text:result.text,web:result.web};
  const links={
    catalogue:[catalogueLink],newQuote:[quoteLink,companyLink],companies:[companyLink],
    support:[supportLink],comparison:[catalogueLink,quoteLink],storage:[catalogueLink,quoteLink],
    solar:[catalogueLink,quoteLink],hello:suggestions
  };
  return {
    ...context,text:result.text,search:topic==='catalogue',
    options:selected?.href?[selected]:links[topic] || [...suggestions,supportLink]
  };
}
