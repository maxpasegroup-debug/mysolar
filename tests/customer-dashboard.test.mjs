import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';
function dashboard(){let resolve;const window={},Account={user:{id:'customer-a',name:'[TEST] Customer A'},navAllowed:()=>true,api:()=>new Promise(r=>{resolve=r;})},context={window,Account,CustomerLocale:{text:k=>k,languages:[['en','English','English']],complete:()=>true},escapeHTML:v=>String(v),icon:()=>'',link:(url,label)=>`<a href="#${url}">${label}</a>`,PublicHeader:{logo:()=>'<img src="/assets/my-solar-solutions-logo.png">'},document:{querySelector:s=>s==='.customer-desktop-shell'?{querySelectorAll:()=>[]}:null,querySelectorAll:()=>[],addEventListener(){}},matchMedia:()=>({addEventListener(){}}),currentPath:'/customer/settings',locale:'en',mobileOpen:false,URLSearchParams,location:{hash:'#/customer/settings'}};vm.createContext(context);vm.runInContext(fs.readFileSync(new URL('../client/features/customer/customer-dashboard.js',import.meta.url),'utf8'),context);return {api:window.CustomerDashboard,Account,context,complete:data=>resolve(data)};}
test('late customer header response cannot populate a different signed-in account',async()=>{const {api,Account,complete}=dashboard();api.decorate();Account.user={id:'customer-b',name:'[TEST] Customer B'};api.shell('');complete({unreadCount:99,support:{phone:'+918136906653'}});await Promise.resolve();await Promise.resolve();const markup=api.shell('');assert.doesNotMatch(markup,/class="cd-unread"/);assert.doesNotMatch(markup,/>99</);});
test('customer notification badge uses only a positive server integer and clears on account switch',()=>{const {api,Account}=dashboard();for(const value of [0,-1,'2',NaN,null]){api.sync({unreadCount:value});assert.doesNotMatch(api.shell(''),/class="cd-unread"/);}api.sync({unreadCount:2});assert.match(api.shell(''),/class="cd-unread">2</);Account.user={id:'other',name:'[TEST] Other'};assert.doesNotMatch(api.shell(''),/class="cd-unread"/);});

function showInbox(context, owner, count){
  const marker={dataset:{user:owner,unreadCount:count}};
  const original=context.document.querySelector;
  context.currentPath='/customer/notifications';
  context.document.querySelector=selector=>selector==='[data-customer-reminder-actions]'?marker:original(selector);
  return marker.dataset;
}

test('a late overview cannot restore unread badges after the inbox reaches zero',async()=>{
  const {api,context,complete}=dashboard();
  api.decorate();
  const inbox=showInbox(context,'customer-a','3');
  api.decorate();
  assert.match(api.shell(''),/class="cd-unread">3</);
  inbox.unreadCount='0';
  api.decorate();
  context.currentPath='/customer/reminders';
  complete({unreadCount:8});
  await Promise.resolve();
  await Promise.resolve();
  assert.doesNotMatch(api.shell(''),/class="cd-unread"/);
});

test('inbox count survives cached home render, stays scoped, and yields to a fresh overview',()=>{
  const {api,context,Account}=dashboard();
  Account.loading=()=>'';
  const overview={permissions:['customer.profile'],sections:[],unreadCount:8};
  api.sync(overview);
  const inbox=showInbox(context,'different-customer','99');
  api.decorate();
  assert.match(api.shell(''),/class="cd-unread">8</);
  inbox.user='customer-a';
  inbox.unreadCount='7';
  api.decorate();
  context.currentPath='/customer/home';
  assert.match(api.page(overview),/Unread updates<\/span><div><strong>7</);
  assert.match(api.shell(''),/class="cd-unread">7</);
  assert.match(api.page({...overview,unreadCount:9}),/Unread updates<\/span><div><strong>9</);
  assert.match(api.shell(''),/class="cd-unread">9</);
  assert.doesNotMatch(api.page({...overview,permissions:[]}),/Unread updates<\/span>/);
  Account.user={id:'other',name:'Another customer'};
  assert.doesNotMatch(api.shell(''),/class="cd-unread"/);
});
