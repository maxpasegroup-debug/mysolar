import {ui,vceoCopy} from "../client/components/ui/vceo-copy.js";
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
function locale(initial){const saved=new Map(initial?[['mysolar-language',initial]]:[]),window={},context={window,document:{addEventListener(){}},localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},Intl,BigInt};vm.createContext(context);vm.runInContext(fs.readFileSync(new URL('../client/features/public/locale.js',import.meta.url),'utf8'),context);context.I18n=window.I18n;vm.runInContext(fs.readFileSync(new URL('../client/features/customer/customer-locale.js',import.meta.url),'utf8'),context);vm.runInContext(fs.readFileSync(new URL('../client/features/customer/customer-dashboard-chrome.js',import.meta.url),'utf8'),context);return {api:window.CustomerLocale,I18n:window.I18n,context,saved};}
test('customer language catalogue has thirteen unique native-script options',()=>{const {api}=locale();assert.equal(api.languages.length,13);assert.equal(new Set(api.languages.map(x=>x[0])).size,13);for(const [code,native,name] of api.languages){assert.ok(api.valid(code));assert.ok(native&&name);}});
test('Malayalam and Hindi cover every dashboard copy key without replacing supplied text',()=>{const {api,I18n}=locale();for(const lang of ['ml','hi'])for(const key of api.keys)assert.ok(Object.hasOwn(api.dictionaries[lang],key),lang+': '+key);assert.equal(I18n.text('[SUPPLIED] Acme invoice terms 123','hi'),'[SUPPLIED] Acme invoice terms 123');assert.notEqual(I18n.text('Clean Energy','ml'),'Clean Energy');assert.notEqual(I18n.text('Clean Energy','hi'),'Clean Energy');});
test('only an allowlisted interface language is persisted, with safe English fallback',()=>{const {api,saved}=locale('javascript:invalid');assert.equal(api.load(),'en');assert.equal(api.save('hi'),true);assert.equal(api.load(),'hi');assert.equal(api.save('<script>'),false);assert.equal(saved.size,1);assert.equal(locale('ml').api.load(),'ml');});
test('every dashboard language covers its controls, next steps, record states and billing copy',()=>{
 const {api,I18n}=locale();
 for(const [language] of api.languages){
  assert.equal(api.dashboardComplete(language),true);
  if(language==='en')continue;
  for(const key of [...api.dashboardKeys,'All rights reserved.','Account menu','{count} unread','active','Scheduled {date}','Recorded balance {amount}']){
   const translated=I18n.text(key,language);
   assert.notEqual(translated,key,language+' '+key);
   assert.deepEqual(translated.match(/\{\w+\}/g)?.sort(),key.match(/\{\w+\}/g)?.sort(),language+' '+key);
  }
 }
});
test('dashboard count interpolation preserves actual supplied numbers',()=>{const {api,context}=locale();context.locale='hi';assert.match(api.text('Quotations received: {count}',{count:12}),/12/);context.locale='ml';assert.match(api.text('Recipients recorded: {count}',{count:0}),/0/);});

test('every workspace language covers Virtual CEO navigation, actions and suggested questions',()=>{
 const {api,I18n}=locale();
 const read=name=>fs.readFileSync(new URL('../client/components/ui/'+name,import.meta.url),'utf8');
 const views=read('vceo-views.jsx').split('export function WorkflowLink')[0];
 const navigation=[...views.matchAll(/(?:title|shortTitle|description):'([^']+)'/g)].map(match=>match[1]);
 const prompts=[...read('vceo-chat.jsx').matchAll(/prompt:'([^']+)'/g)].map(match=>match[1]);
 const controls=['Chat history','New chat','Search chats','Message Ummukulsu…','Start voice input','Send message','Business workspace'];
 // The chat title stands alone. Its VIEWS description is never rendered.
 for(const key of [...navigation,...prompts,...controls]){
  if(key!=='Executive briefing')assert.ok(Object.hasOwn(vceoCopy,key),key);
 }
 for(const [code] of api.languages){
  if(code==='en')continue;
  for(const [key,translations] of Object.entries(vceoCopy)){
   assert.ok(translations[code]?.trim(),code+' '+key);
   assert.notEqual(ui(key,code),key,code+' '+key);
  }
  for(const key of ['Interface language','Interface language updated.','Open navigation','Close navigation','Notifications','Hello','View all']){
   assert.notEqual(I18n.text(key,code),key,code+' '+key);
  }
 }
});
