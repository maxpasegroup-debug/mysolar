import {assistantReply,assistantTopic,smallTalk} from '../../../shared/vceo-scope.js';
import {conversationReply} from '../../../shared/assistant-conversation.js';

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
const choices=(text,...options)=>({text,options});

function conversationalAnswer(text,previous,options) {
  const chat=conversationReply(text,previous || {});
  if (chat) return {...choices(chat.text),...chat,language:chat.language || previous?.language};
  const subject=assistantTopic(text,previous?.subject);
  if (subject) return {...choices(assistantReply(subject,text,undefined,true).text),subject};
  const social=smallTalk(text);
  return social && choices(social,...options);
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

// Only a known product category can leave the public conversation. Never send a
// visitor's message, contact information or record numbers to a search endpoint.
export async function visitorReply({prompt,option,previous,api,signedIn=false}) {
  const text=prompt.trim();
  const selected=option || (/^[1-9]$/.test(text) && previous?.options?.[Number(text)-1]);
  const conversation=!selected && conversationalAnswer(text,previous,visitorSuggestions);
  if (conversation) return conversation;
  if(selected?.href)return choices('Open this page to continue.',selected);
  const topic=selected?.topic || questionTopic(text);
  const account=signedIn ? {label:'My workspace',href:'/customer/home'} : {label:'Customer sign in',href:'/customer/login'};
  if(topic==='support')return choices('You can reach the MY SOLAR team through our support page.',supportLink);
  if(!signedIn && /\b(sign[ -]?up|register|create (an? )?account)\b/i.test(text)){
    return choices('Choose a customer account to request quotes and keep track of your solar project.',{label:'Create an account',href:'/register'},account);
  }
  if(topic==='companies')return choices('Search by district or PIN code and check whether the distributor covers your installation address.',companyLink);
  if(topic==='newQuote' || (topic==='quotations' && !/\bmy\b/i.test(text))){
    return choices('For a quote, choose a distributor who serves your area. Share your electricity use and roof details in the enquiry, then compare the replies in My Quotes.',companyLink,signedIn?quoteLink:account);
  }
  if(Object.hasOwn(records,topic) || /\b(log[ -]?in|sign[ -]?in|account|password)\b/i.test(text)){
    return choices(signedIn?'Open your customer workspace to check your private records.':'Sign in to see your requests, quotes and order updates.',account,supportLink);
  }
  if(topic==='comparison')return choices('Compare model numbers, capacity, warranty terms and what installation includes. Ask the distributor about missing details.',catalogueLink,companyLink);
  if(!selected && /\b(how|what|why|explain|work|works)\b/i.test(text) && ['storage','solar'].includes(topic)){
    return choices('Panels turn sunlight into electricity. An inverter converts it for your home. A battery stores energy for later use. Ask the installer if your system supports backup during outages.',{label:'Learn about solar',href:'/solar-basics'},catalogueLink);
  }
  const product=equipment.find(item=>selected?selected.topic===item.topic:item.pattern.test(text));
  if(product){
    const more={label:'Browse '+product.label.toLowerCase(),href:'/search?search='+product.topic};
    const result=await api('/public/products?kind=product&pageSize=3&search='+product.topic);
    const matches=result.items.filter(item=>item?.id && typeof item.name==='string' && item.name.trim());
    if(!matches.length)return choices('I couldn’t find published matches for '+product.label.toLowerCase()+'. You can browse all products or ask a local distributor.',catalogueLink,companyLink);
    return choices('Here are some published listings. Open one to see the specifications.',
      ...matches.slice(0,3).map(item=>({label:item.name,href:'/product?id='+encodeURIComponent(item.id)})),more);
  }
  if(['catalogue','solar','storage'].includes(topic))return choices('Which equipment would you like to explore?',...equipment,catalogueLink);
  return choices(topic==='hello'?'What can I help you with?':'I can help you find products, get a quote or reach the MY SOLAR team.',...visitorSuggestions);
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

export async function customerReply({prompt,option,previous,api,localBrain=false}) {
  const text=prompt.trim();
  const selected=option || (/^[1-9]$/.test(text) && previous?.options?.[Number(text)-1]);
  const conversation=!selected && conversationalAnswer(text,previous,suggestions);
  if (conversation) return conversation;
  const intent=questionTopic(text);
  const topic=selected?.topic || (previous?.search && (!intent || ['solar','storage'].includes(intent)) ? 'catalogue' : intent);
  if (selected?.href) return choices('Open this page to continue.',selected);
  let guideFacts;
  if (localBrain && !selected && (!topic || ['comparison','storage','solar','newQuote','hello'].includes(topic))) {
    // General questions only. Record lookups remain in the customer tools below.
    const result=await api('/customer/sia/messages','POST',{
      requestId:crypto.randomUUID(),prompt:text.slice(0,1200),tool:'categories',input:{},
      useProvider:true,expectedProvider:'ummukulsu'
    });
    if(result.answer) return choices(result.answer,catalogueLink,quoteLink);
    guideFacts=result.facts;
  }
  if (topic==='hello') return choices('How can I help with your solar plans?',...suggestions);
  if (topic==='newQuote') return choices('Share your location and what you need. A solar company can review your site and send a quote. You can compare replies in My Quotes.',quoteLink,companyLink);
  if (topic==='companies') return choices('Check each company’s service areas and confirm that they cover your installation address.',companyLink);
  if (topic==='support') return choices('For help from the MY SOLAR team, open support.',supportLink);
  if (!topic) return choices('I can help with solar equipment, requests, quotes and order updates. What would you like to check?',...suggestions,supportLink);

  const read=async (tool,input)=>{
    const result=await api('/customer/sia/messages','POST',{
      requestId:crypto.randomUUID(),prompt:text.slice(0,1200),tool,input,useProvider:false
    });
    return result.facts;
  };

  if (topic==='catalogue') {
    const search=option ? '' : catalogueQuery(text);
    if (!search) return {...choices('Which product, brand or model are you looking for?',catalogueLink),search:true};
    const facts=await read('catalogue',{search});
    const matches=facts.filter(f=>f.href?.startsWith('/product?id='));
    if (!matches.length) return choices('I couldn’t find a published product matching that search.',catalogueLink);
    return choices('Here are the closest catalogue matches.',...matches.slice(0,4).map(f=>({
      label:f.text.split('; supplied brand:')[0],href:f.href
    })),catalogueLink);
  }

  if (Object.hasOwn(records,topic)) {
    const [name,href,label]=records[topic];
    const tracking=!['enquiry','quotations'].includes(topic);
    if (!selected?.id) {
      const endpoint=tracking ? '/customer/operations/list/'+topic : '/customer/sia/options?tool='+topic;
      const {items}=await api(endpoint);
      if (!items.length) return choices('I couldn’t find any '+name+' in your account.',{label,href},quoteLink);
      return choices('Choose a record to see its details.',...items.slice(0,4).map(item=>({
        label:item.label,topic,id:item.id
      })),{label,href});
    }
    const input=tracking ? {kind:topic,id:selected.id} : topic==='quotations' ? {ids:[selected.id]} : {id:selected.id};
    const facts=await read(tracking?'tracking':topic,input);
    return choices(facts.map(f=>f.text).join('\n\n'),{label,href:facts[0]?.href || href});
  }

  const facts=guideFacts ?? await read('categories',{});
  const patterns={comparison:/warranty/i,storage:/batteries/i,solar:/solar panels/i};
  const fact=facts.find(item=>patterns[topic]?.test(item.text));
  return choices(fact?.text || 'Choose a solar product to check the published details.',catalogueLink,quoteLink);
}
