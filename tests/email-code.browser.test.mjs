import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import {mockSignupMail,seedIdentity} from './helpers/identity.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('email codes work with a keyboard, paste and a mobile password reset',{
  skip:!process.env.TEST_DATABASE_URL||process.env.SIGNUP_BROWSER!=='1',timeout:95000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const mail=mockSignupMail(t,nodemailer);
  const {go,click,js,wd,find,type,shot}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/email-code'});
  const {mailTick}=await import('../server/mail-queue.js');
  const otp='.email-code input[name=otp]';
  const submit='#onboarding-dialog button[type=submit]';
  const paste=text=>js(`
    const data=new DataTransfer();
    data.setData('text/plain',arguments[1]);
    document.querySelector(arguments[0]).dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  `,otp,text);
  const fits=()=>js(`
    const input=document.querySelector(arguments[0]), digits=[...document.querySelectorAll('.email-code-digit')];
    const box=input.getBoundingClientRect();
    return digits.length===6 && input.autocomplete==='one-time-code' && input.inputMode==='numeric'
      && input.labels.length===1 && input===document.activeElement && digits.every(d=>{
        const r=d.getBoundingClientRect();
        return r.width>28 && r.height>=44 && r.left>=box.left-1 && r.right<=box.right+1 && r.right<=innerWidth;
      });
  `,otp);
  const count=n=>waitFor(()=>js('return document.querySelectorAll(".email-code-digit[data-has-value]").length===arguments[0]',n),'digit count');
  const ringAt=index=>waitFor(()=>js(`
    const row=document.querySelector('.email-code-digits');
    const slot=row.children[arguments[0]];
    const ring=getComputedStyle(row,'::after');
    const offset=slot.getBoundingClientRect().left-row.getBoundingClientRect().left;
    return slot.hasAttribute('data-active') && ring.opacity==='1' &&
      Math.abs(new DOMMatrix(ring.transform).m41-offset)<1 &&
      Math.abs(parseFloat(ring.width)-slot.getBoundingClientRect().width)<1 &&
      getComputedStyle(slot).boxShadow==='none';
  `,index),'single focus ring on digit '+(index+1),2500);
  try{
    await go('/customer/login');
    await click('#signin-dialog a[href^="#/register"]');
    for(const [name,value] of Object.entries({name:'Solar Customer',email:'signup@example.invalid',password:'Signup test 123!'}))
      await type('#onboarding-dialog [name='+name+']',value);
    await click(submit);
    await find(otp);
    await mailTick();
    const signupCode=mail.at(-1).text.match(/\b\d{6}\b/)[0];
    const other=signupCode==='012345'?'012346':'012345';
    await shot('signup');
    await waitFor(fits,'six aligned slots with keyboard focus',2500);
    await ringAt(0);
    await js(`
      const row=document.querySelector('.email-code-digits');
      row.addEventListener('transitionrun',event=>{
        if(event.pseudoElement==='::after' && event.propertyName==='transform')row.dataset.moved='true';
      });
    `);
    await type(otp,'0a12');
    await count(3);
    await ringAt(3);
    assert.ok(await js('return document.querySelector(".email-code-digits").dataset.moved==="true"'));
    await type(otp,'\uE003');
    await count(2);
    await ringAt(2);
    await shot('typing');
    assert.equal(await js('return !!document.querySelector(arguments[0])',submit),false);
    await js('document.querySelector(arguments[0]).form.requestSubmit()',otp);
    await waitFor(()=>js('return !!document.querySelector(".email-code .business-signin-error")'),'inline validation',2500);
    await shot('incomplete');
    if(await js('return !!document.querySelector(".signup-policies input")'))await click('.signup-policies label');
    await paste(other.slice(0,3)+'-'+other.slice(3));
    await count(6);
    await find('#onboarding-dialog .signup-error');
    assert.ok(await js('return new FormData(document.querySelector("[data-onboarding-form]")).get("otp")===arguments[0]',other));
    assert.equal((await app.db.query('SELECT attempts FROM registration_challenges')).rows[0].attempts,1);
    await waitFor(()=>js('return !document.querySelector(".email-code [data-invalid]") && document.querySelector(arguments[0]).validity.valid',otp),'validation cleared',2500);
    await waitFor(()=>js('return document.querySelector(".email-code-digit:last-child").hasAttribute("data-active")'),'paste cursor',2500);
    await ringAt(5);
    await js('return Promise.all(document.querySelector(".email-code").getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)');
    await shot('pasted');
    await click('.email-code-clear');
    await count(0);
    await waitFor(fits,'six aligned slots with keyboard focus',2500);
    await ringAt(0);
    await paste(signupCode);
    await waitFor(()=>js('return !document.querySelector("#onboarding-dialog[open]")'),'automatic signup');
    assert.equal((await app.db.query("SELECT 1 FROM users WHERE email='signup@example.invalid' AND email_verified_at IS NOT NULL")).rowCount,1);
    await wd('DELETE','/cookie');
    const email='reset@example.invalid';
    await seedIdentity(app.db,{name:'Reset example',email,password:'Original fixture 123!',accountType:'customer'});
    const emulate=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.'+cmd,params});
    await emulate('setDeviceMetricsOverride',{width:320,height:820,deviceScaleFactor:1,mobile:true});
    await emulate('setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await go('/customer/login');
    await click('#signin-dialog a[href^="#/recover"]');
    await type('#account-password-code-request [name=email]',email);
    await click('#account-password-code-request button[type=submit]');
    await find(otp);
    await shot('reset-mobile');
    await waitFor(fits,'six aligned slots with keyboard focus',2500);
    assert.ok(await js('return getComputedStyle(document.querySelector(".email-code-caret")).animationName==="none"'));
    assert.ok(await js(`
      const row=document.querySelector('.email-code-digits');
      return getComputedStyle(row,'::after').content==='none' &&
        getComputedStyle(row.querySelector('[data-active]')).boxShadow!=='none';
    `));
    await mailTick();
    const digits=mail.find(m=>m.to===email).text.match(/\b\d{6}\b/)[0];
    await paste(digits.slice(0,3)+' '+digits.slice(3));
    await count(6);
    await waitFor(()=>js('return document.querySelector(".email-code-status")?.textContent==="Code verified" && document.activeElement.name==="password"'),'automatic reset verification');
    assert.equal((await app.db.query('SELECT used_at FROM password_reset_challenges')).rows[0].used_at,null);
    for(const name of ['password','confirmPassword'])
      await type('#account-password-code-confirm [name='+name+']','Changed fixture 123!');
    await click('#account-password-code-confirm button[type=submit]');
    await find('#account-login [name=email]');
  }catch(error){
    await shot('failure');
    throw error;
  }
});
