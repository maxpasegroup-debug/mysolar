import { chromiumExecutable, fixtureRequest, fixtureResponse } from './browser-fixtures.mjs';
import {setupCatalogue} from '../server/setup/sia-plan.js';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {unitEnvironment} from '../tests/helpers/env.mjs';
import {publicCatalogue} from '../server/legal/catalogue.js';
unitEnvironment();
const {app}=await import('../server/index.js'),{pool}=await import('../server/db/pool.js');
const dir=resolve('.verification/onboarding-browser');await mkdir(dir,{recursive:true});const executable=await chromiumExecutable();
const server=app.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
const browser=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--remote-debugging-port=0','--user-data-dir='+resolve(dir,'profile-'+process.pid),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let diagnostics='';browser.stderr.on('data',chunk=>diagnostics+=chunk);let ws,counter=0,checks=[],exceptions=[],signedIn=false,signup={},lastRequest=null,draft=null,revision=null;const pending=new Map(),user='00000000-0000-4000-8000-000000000001',caseId='00000000-0000-4000-8000-000000000002';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,ok)=>{checks.push({name,passed:Boolean(ok)});console.log((ok?'PASS ':'FAIL ')+name);};
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++counter;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error('Browser evaluation failed');return r.result.value;};
async function wait(expression){for(let i=0;i<100;i++){try{if(await evaluate(expression))return;}catch(error){if(!/context.*(?:destroyed|found)|navigated|Inspected target/i.test(error.message))throw error;}await delay(50);}throw Error('Onboarding page condition timed out: '+expression);}
try{
 for(let n=0;n<200&&!/DevTools listening on (ws:\/\/[^\s]+)/.test(diagnostics);n++)await delay(50);const match=diagnostics.match(/DevTools listening on ws:\/\/127.0.0.1:(\d+)/);if(!match)throw Error('Browser debugger unavailable');
 const targets=await(await fetch('http://127.0.0.1:'+match[1]+'/json/list')).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
 ws.addEventListener('message',async event=>{const data=JSON.parse(typeof event.data==='string'?event.data:await event.data.text());if(data.id){const task=pending.get(data.id);if(task){pending.delete(data.id);data.error?task.reject(Error(data.error.message)):task.resolve(data.result);}return;}if(data.method==='Runtime.exceptionThrown')exceptions.push(data.params.exceptionDetails.text);if(data.method==='Fetch.requestPaused'){
  const r=fixtureRequest(data.params.request),path=new URL(r.url).pathname;let body,status=200;

  if(r.method==='POST'||r.method==='PUT')lastRequest={path,body:JSON.parse(r.postData||'{}')};
  const permissions=['profile.read','enquiries.own','quotations.own','orders.own','service.own'];
  if(path==='/api/auth/session')body={user:signedIn?{id:user,name:signup.name,email:signup.email,accountType:signup.accountType,emailVerified:true}:null,companies:[],activeCompany:null,permissions:[],customerPermissions:permissions,platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:true,legal:publicCatalogue()};
  else if(path==='/api/auth/register'&&r.method==='POST'){signup=JSON.parse(r.postData);body={challenge:caseId,message:'[FIXTURE] Queued; delivery unconfirmed.'};status=202;}
  else if(path==='/api/auth/register/confirm'){
   if(JSON.parse(r.postData).otp!=='123456'){status=400;body={error:{code:'INVALID_SIGNUP_CODE',message:'[FIXTURE] Code is invalid.'}};}
   else {
    signedIn=true;
    if(signup.accountType==='business'){
      draft={flowVersion:3,step:0,fields:{name:signup.companyName,email:signup.email,operationKey:caseId},products:[],team:[],listingServices:[]};
    }
    body={message:'[FIXTURE] Signed in.'};status=201;
   }
  }
  else if(path==='/api/auth/setup-draft'&&r.method==='PUT'){draft=JSON.parse(r.postData).draft;revision='1';body={revision};}
  else if(path==='/api/auth/setup-draft')body={catalogue:setupCatalogue,revision,draft};
  else if(path==='/api/customer/experience/overview')body={permissions,support:{phone:'+918136906653',chatUrl:'https://wa.me/918136906653'},home:{state:'new',asOf:new Date().toISOString(),enquiry:null},companies:[],sections:[],notifications:[],activity:[],unreadCount:0};
  else if(path==='/api/public/vendors')body={items:[],total:0,page:1,pageSize:20,categories:[]};
  else if(path==='/api/public/products')body={items:[],categories:[],total:0,page:1,pageSize:20};
  else body={items:[],unread:0,unreadCount:0,categories:[],total:0};
  await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:status,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(fixtureResponse(r,body))).toString('base64')});
 }});
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:base+'/api/*'}]});

 for(const audience of ['customer','distributor'])for(const width of [360,390,768,1024,1280,1440]){
  signedIn=false;signup={};draft=null;revision=null;
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await evaluate('window.__navigationPending=true');await send('Page.navigate',{url:base+'/'});await wait("window.__navigationPending!==true && typeof Onboarding!=='undefined' && !Account.session.loading");
  await evaluate('Onboarding.open('+JSON.stringify(audience)+')');await wait('!!document.querySelector("[data-onboarding-form] [name=password]")');
  check('HeroUI form fits '+audience+' '+width,await evaluate(`(()=>{
    const form=document.querySelector('[data-onboarding-form]');
    return form.querySelectorAll('.business-signin-control').length===4 &&
      Boolean(form.elements.companyName)===${audience==='distributor'} && !form.elements.mobile && !form.elements.pin &&
      form.scrollWidth<=form.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+2;
  })()`));
  check('password note and controls '+audience+' '+width,await evaluate(`(()=>{
    const form=document.querySelector('[data-onboarding-form]');
    const password=form.elements.password;
    return password.minLength===6 && password.maxLength===100 && !/100|uppercase/.test(password.placeholder)
      && form.querySelector('.auth-field-hint').textContent.includes('6–100') && form.querySelectorAll('.auth-field-icon').length===4;
  })()`));
  if(width===390){
    await evaluate(`document.querySelector('.auth-visibility').click()`);
    await wait(`document.querySelector('[name=password]').type==='text'`);
    await evaluate(`document.querySelector('.auth-visibility').click()`);
    await wait(`document.querySelector('[name=password]').type==='password'`);
    check('password visibility can be toggled '+audience,true);
    await evaluate(`document.querySelector('[name=password]').focus()`);
    await delay(270);
    await writeFile(resolve(dir,audience+'-signup.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  const enterDetails=async password=>{
  await evaluate(`(()=>{
    const form=document.querySelector('[data-onboarding-form]');
    const type=(name,value)=>{
      const input=form.elements.namedItem(name);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    };
    type('name','Solar Test');type('email','signup@example.invalid');type('password',${JSON.stringify(password)});
    if(form.elements.companyName)type('companyName','Example Solar');
  })()`);
    await evaluate(`document.querySelector('[data-onboarding-form]').requestSubmit()`);
  };
  if(width===390){
    await enterDetails('abcdef1!');
    await wait(`document.querySelector('.business-signin-error')?.textContent.includes('uppercase')`);
    check('invalid password stays on form '+audience,!signup.email);
  }
  await enterDetails('Synthetic password 123!');
  await wait('!!document.querySelector("[data-onboarding-form] [name=otp]")');
  check('signup payload '+audience+' '+width,signup.accountType===(audience==='distributor'?'business':'customer')&&
    Boolean(signup.companyName)===(audience==='distributor')&&Boolean(signup.password)&&!signup.mobile&&!signup.pin);
  check('code step clears password '+audience+' '+width,await evaluate('!document.querySelector("[data-onboarding-form] [name=password]") && !Account.user'));
  const submitCode=code=>evaluate(`(()=>{
    const f=document.querySelector('[data-onboarding-form]');
    if(f.elements.legalAgree&&!f.elements.legalAgree.checked)f.elements.legalAgree.click();
    f.elements.otp.value='${code}';f.requestSubmit();
  })()`);
  await submitCode('000000');await wait('!!document.querySelector(".signup-error")');
  check('invalid code stays signed out '+audience+' '+width,await evaluate('!Account.user && !!document.querySelector(".signup-error[role=alert]")'));
  await submitCode('123456');
  if(audience==='customer'){
   await wait('!!Account.user && !Onboarding.isOpen()');
   check('verified customer opens its workspace '+width,await evaluate('Account.session.companies.length===0 && !Account.activeCompany'));
  }else{
   await wait('!!document.querySelector(".cr-form [name=name]")');
   check('verified owner continues company registration in place '+width,await evaluate(`Onboarding.isOpen() && !location.hash && !Account.activeCompany &&
    document.querySelector('.cr-form [name=name]').value==='Example Solar' &&
    document.querySelector('.cr-form').scrollWidth<=document.querySelector('.cr-form').clientWidth+1`));
   if(width===390){
    await evaluate(`(()=>{
     const input=document.querySelector('.cr-form [name=name]');
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'[FIXTURE] Resume company');
     input.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await evaluate('document.querySelector("[data-company-close]").click()');await wait('location.hash==="#/distributor/dashboard"');
    check('saving setup keeps credentials out of draft payload',!JSON.stringify(lastRequest.body).includes('Synthetic password 123!')&&lastRequest.path==='/api/auth/setup-draft');
    await evaluate('location.hash="#/distributor/onboarding"');await wait('!!document.querySelector(".cr-form [name=name]")');
    await evaluate('window.__navigationPending=true');await send('Page.reload');await wait("window.__navigationPending!==true && typeof Account!=='undefined' && !Account.session.loading");await wait('document.querySelector(".cr-form [name=name]")?.value==="[FIXTURE] Resume company"');
    check('private setup resumes after a full page reload',await evaluate('Onboarding.isOpen() && !Account.activeCompany'));
   }
  }
 }
 signedIn=false;await evaluate('window.__navigationPending=true');await send('Page.navigate',{url:base+'/'});await wait("window.__navigationPending!==true && typeof Onboarding!=='undefined' && !Account.session.loading");await evaluate('Onboarding.open("customer")');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait('!Onboarding.isOpen()');check('shared modal closes with Escape',await evaluate('!document.body.classList.contains("ob-modal-open")'));
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await evaluate('Onboarding.open("customer")');
 check('reduced motion stops signup animation',await evaluate('getComputedStyle(document.querySelector("#onboarding-dialog")).animationName==="none"'));
 check('no uncaught onboarding JavaScript exceptions',exceptions.length===0);
}catch(error){check('focused onboarding browser execution',false);console.log(error.message);try{console.log(await evaluate('JSON.stringify({hash:location.hash,user:Account.user,feedback:document.querySelector(".signup-error")?.textContent,open:Onboarding.isOpen(),main:document.querySelector("main")?.textContent.slice(0,150),exceptions:0})'));}catch{}}
finally{await writeFile(resolve(dir,'results.json'),JSON.stringify({checks,exceptions,scope:'Fictional intercepted APIs only; no database or external delivery'},null,2));ws?.close();browser.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await pool.end();}
console.log('Focused onboarding browser results: '+checks.filter(c=>c.passed).length+' passed, '+checks.filter(c=>!c.passed).length+' failed.');process.exitCode=checks.some(c=>!c.passed)?1:0;
