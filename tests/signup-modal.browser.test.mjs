import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('signup opens in place and never leaves a registration page behind', {
  skip:!process.env.TEST_DATABASE_URL || process.env.SIGNUP_BROWSER!=='1',timeout:95000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {go,click,js,wd,find,type,shot}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/signup-loading'});
  const opened=()=>find('#onboarding-dialog[open] [data-onboarding-form] [name=email]');
  const locationState=()=>js('return [location.pathname+location.search+location.hash,history.length]');
  async function dismiss(escape=false){
    if(escape){
      await wd('POST','/actions',{actions:[{type:'key',id:'keyboard',actions:[
        {type:'keyDown',value:'\uE00C'},{type:'keyUp',value:'\uE00C'}
      ]}]});
    }else await click('#onboarding-dialog button[aria-label=Close]');
    await waitFor(()=>js('return !document.querySelector("#onboarding-dialog[open]")'),'signup dismissed');
  }
  await t.test('the signup preview is styled before screens.css arrives and matches the form size',async()=>{
    await go('/');
    const trigger='.lp-footer a[href="#/register"]';
    await find(trigger);
    await js(`
      const append=document.head.append.bind(document.head);
      document.head.append=(...nodes)=>{
        const sheet=nodes[0];
        if(!sheet?.href?.endsWith('/dist/ui/screens.css'))return append(...nodes);
        window.releaseStyles=()=>append(sheet);
      };
    `);
    await click(trigger);
    const preview='#onboarding-dialog[open][aria-busy=true] .signup-loading';
    await find(preview);
    await waitFor(()=>js('return !document.querySelector("#onboarding-dialog").getAnimations().length'),'signup animation');
    const size=()=>js('const d=document.querySelector("#onboarding-dialog");return [d.offsetWidth,d.offsetHeight]');
    const before=await size();
    assert.ok(await js(`
      const frame=document.querySelector('#onboarding-dialog');
      const scene=frame.querySelector('.account-scene');
      const panel=scene.querySelector('.account-panel').getBoundingClientRect();
      return frame.offsetWidth>=Math.min(innerWidth*.72,900) && frame.offsetWidth<innerWidth &&
        Math.abs(panel.left-innerWidth/2)<2 && panel.right<frame.getBoundingClientRect().right &&
        getComputedStyle(scene).backgroundImage.includes('account-office.webp');
    `),'desktop preview shows the illustrated frame with the form on its right half');
    assert.ok(await js('return [...document.querySelectorAll(".signup-preview-fields .label-preview")].filter(el=>el.offsetHeight>0).length===4'));
    await shot('customer-preview');
    await js('window.releaseStyles()');
    await opened();
    const after=await size();
    assert.equal(after[0],before[0]);
    assert.ok(Math.abs(after[1]-before[1])<40,JSON.stringify({before,after}));
    await dismiss();
  });
  await t.test('mobile business preview respects reduced motion and stays closed after a late load',async()=>{
    await go('/');
    await click('[data-ph-start]');
    const emulate=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.'+cmd,params});
    try{
      await emulate('setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      await emulate('setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
      await js(`
        const load=window.loadSolarScreens;
        window.loadSolarScreens=()=>new Promise(resolve=>{window.finishSignup=async()=>resolve(await load());});
      `);
      await waitFor(()=>js('return document.querySelector("#ph-journey[open]")?.getAnimations().length===0'),'account type drawer open');
      await click('#ph-journey[open] [data-onboarding=distributor]');
      await find('#onboarding-dialog[open][aria-busy=true] .progress-preview');
      await waitFor(()=>js('return !!document.querySelector(\'link[href="/dist/ui/screens.css"]\')?.sheet'),'signup styles ready');
      assert.ok(await js(`
        const host=document.querySelector('#onboarding-dialog');
        return host.scrollWidth===host.clientWidth && host.offsetWidth<=innerWidth &&
          getComputedStyle(host.querySelector('.label-preview'),'::before').animationName==='none';
      `));
      await shot('business-preview');
      await dismiss();
      await js('return window.finishSignup().then(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(true))))');
      assert.ok(await js('return !document.querySelector("#onboarding-dialog[open], #onboarding-dialog[aria-busy], .signup-loading")'));
    }finally{
      await emulate('clearDeviceMetricsOverride',{});
      await emulate('setEmulatedMedia',{features:[]});
    }
  });
  for(const role of ['customer','distributor']){
    await t.test(role+' sign-in keeps its URL, history and input',async()=>{
      if(role==='distributor')await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
      await go('/'+role+'/login');
      const email='#signin-dialog #account-login [name=email]';
      await type(email,'sample@example.invalid');
      const checkLayout=async(dialog)=>assert.ok(await js(`
        const scene=document.querySelector(arguments[0]+' .account-scene');
        const panel=scene.querySelector('.account-panel');
        const bounds=panel.getBoundingClientRect();
        const frame=scene.getBoundingClientRect();
        const compact=innerWidth<=740;
        return panel.scrollWidth<=panel.clientWidth && bounds.bottom<frame.bottom &&
          (compact ? bounds.top-frame.top>100 && bounds.width>frame.width*.85 :
            Math.abs(bounds.left-innerWidth/2)<2);
      `,dialog),dialog+' keeps the form inside the responsive frame');
      await checkLayout('#signin-dialog');
      const original=await locationState();
      const trigger='#signin-dialog a[href^="#/register"]';
      await click(trigger);
      await opened();
      await checkLayout('#onboarding-dialog');
      assert.equal(await js('return document.querySelectorAll(\'link[href="/dist/ui/screens.css"]\').length'),1);
      assert.equal(await js('return !!document.querySelector("[data-onboarding-form] [name=companyName]")'),role==='distributor');
      assert.deepEqual(await locationState(),original);
      await dismiss(role==='distributor');
      assert.deepEqual(await locationState(),original);
      assert.equal(await js('return document.querySelector(arguments[0])?.value',email),'sample@example.invalid');
      assert.ok(await js('return document.activeElement===document.querySelector(arguments[0])',trigger));
      await click(trigger);
      await opened();
      assert.ok(await js(`const buttons=[...document.querySelectorAll('.signup-actions button')];
        return buttons.length===2 && buttons.every(button=>button.clientHeight>=44 && button.scrollWidth<=button.clientWidth+1);`));
      await click('.signup-signin');
      await waitFor(()=>js('return !document.querySelector("#onboarding-dialog[open]")'),'return to sign-in');
      assert.deepEqual(await locationState(),original);
      assert.equal(await js('return document.activeElement.name'), 'email');
      assert.equal(await js('return document.querySelector(arguments[0])?.value',email),'sample@example.invalid');
    });
  }
  await t.test('changing account type from sign-in uses the same modal flow',async()=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.clearDeviceMetricsOverride',params:{}});
    await go('/customer/login');
    const trigger='#signin-dialog a[href^="#/register"]';
    await find(trigger);
    const original=await locationState();
    await click(trigger);
    await opened();
    await click('.signup-switch');
    await waitFor(()=>js('return document.querySelector("#ph-journey[open]")?.getAnimations().length===0'),'account type drawer open');
    await click('#ph-journey[open] [data-onboarding=distributor]');
    await find('#onboarding-dialog[open] [name=companyName]');
    await dismiss();
    assert.deepEqual(await locationState(),original);
    await find('#signin-dialog[open] #account-login');
  });
  await t.test('Sign in opens the selected account type from a standalone signup',async()=>{
    await go('/workspace/register?journey=distributor');
    await opened();
    await click('.signup-signin');
    await find('#signin-dialog[open] [data-audience=business] [name=email]');
    assert.equal(await js('return location.pathname'),'/distributor/login');
  });
  await t.test('old bookmarks open over Home and the footer reopens without navigation',async()=>{
    await go('/workspace/register?journey=customer&ref=SOLAR');
    await opened();
    const home=await locationState();
    assert.equal(home[0],'/');
    assert.equal(await js('return document.querySelector("[name=referralCode]").value'),'SOLAR');
    await dismiss();
    await find('.lp-footer');
    await click('.lp-footer a[href="#/register"]');
    await opened();
    await dismiss();
    assert.deepEqual(await locationState(),home);
    await wd('POST','/refresh',{});
    await find('.lp-footer');
    assert.ok(await js('return !document.querySelector("#onboarding-dialog[open]")'));
  });
});
