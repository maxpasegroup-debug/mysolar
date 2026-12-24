import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {sharedBrain} from '../server/sia/brain.js';

test('customer chat stays in view, supports mouse and touch, and reads customer tools', {
  skip:!process.env.TEST_DATABASE_URL||process.env.CUSTOMER_LAYOUT_BROWSER!=='1', timeout:240000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const real=process.env.UMMUKULSU_WRITER_TEST==='1';
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_PROVIDER:'ummukulsu',UMMUKULSU_LOCAL_LLM:'true',
    SIA_REQUESTS_PER_MINUTE:'30',SIA_TIMEOUT_MS:'24000'});
  const generated='A generated response that wraps onto three lines inside the small welcome bubble.';
  if(real){
    sharedBrain.start();
    t.after(()=>sharedBrain.close());
    await waitFor(()=>sharedBrain.writerReady,'local model',65000);
  }else{
    t.mock.getter(sharedBrain,'writerReady',()=>true);
    t.mock.method(sharedBrain,'respond',async()=>({answer:generated,factIds:[],questionIds:[]}));
  }
  const api=await app.start();
  const customer=app.client();
  await customer.register('customer-assistant','customer');
  const {as,go,wd,js,click,press,find,type,shot}=await workspaceBrowser(t,{
    webPort,api,artifactDirectory:'.verification/customer-assistant'
  });
  const rect=selector=>js('return document.querySelector(arguments[0]).getBoundingClientRect().toJSON()',selector);
  const resize=(width,height)=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
    params:{width,height,deviceScaleFactor:1,mobile:width<760}});
  const launcher='.ca-launcher',panel='.ca-panel',field='.ca-composer input';
  const response=async(label,selector='.ca-turn:last-child .ca-reply')=>{
    const text=await waitFor(()=>js('return document.querySelector(arguments[0])?.textContent.trim()',selector),label,28000);
    if(!real)assert.equal(text,generated);
    return text;
  };
  const point=(x,y)=>wd('POST','/goog/cdp/execute',{cmd:'Input.dispatchMouseEvent',params:{type:'mouseMoved',x,y}});
  const greeting=visible=>waitFor(()=>js(`
    const tip=document.querySelector('.ca-public [role=tooltip]');
    if(!tip)return false;
    const style=getComputedStyle(tip),box=tip.getBoundingClientRect();
    const described=document.querySelector('.ca-launcher').getAttribute('aria-describedby');
    if(!arguments[0])return style.visibility==='hidden' && !described;
    return described===tip.id && style.opacity==='1' && style.visibility==='visible'
      && tip.querySelector('span')?.innerText.trim() && box.left>=0 && box.right<=innerWidth
      && box.top>=0 && box.bottom<=innerHeight;
  `,visible),visible?'welcome bubble visible and in bounds':'welcome bubble dismissed',visible?28000:7000);
  const drag=async(selector,pointerType)=>{
    const start=await rect(selector);
    const x=Math.round(start.x+start.width/2),y=Math.round(start.y+start.height/2);
    await wd('POST','/actions',{actions:[{type:'pointer',id:pointerType,parameters:{pointerType},actions:[
      {type:'pointerMove',x,y,duration:0},{type:'pointerDown',button:0},
      {type:'pointerMove',x:x-110,y:y-125,duration:300},{type:'pointerUp',button:0}
    ]}]});
    assert.equal(await js('return !!document.querySelector(arguments[0])',selector),true,'drag does not toggle chat');
    const end=await rect(selector);
    assert.ok(end.x<start.x-85 && end.y<start.y-95,JSON.stringify({start,end}));
  };
  try {
    for (const width of [1440,390]) {
      await resize(width,width===390?844:900);
      await go('/');
      await find('.ca-public .vc-mascot[visibility="visible"]');
      const start=await rect(launcher);
      assert.ok(start.width>70 && start.height>85 && start.right<=width);
      await greeting(true);
      const welcome=await response('landing welcome','.ca-welcome span');
      await waitFor(()=>js('return !document.querySelector(".ca-launcher .vc-mascot-arm").getAnimations().length'),'welcome wave');
      await shot('support-'+width);
      if(width===1440) {
        await greeting(false);
        const gaze=()=>js(`const model=document.querySelector('.ca-public .vc-mascot');
          return ['--look-x','--look-y','--head-turn'].map(p=>parseFloat(model.style.getPropertyValue(p)));`);
        await point(20,30);
        await waitFor(async()=>(await gaze())[0]<-10,'looking left');
        const [x,y,head]=await gaze();
        await point(1390,790);
        await greeting(true);
        await waitFor(async()=>{
          const next=await gaze();
          return next[0]>x+8 && next[1]>y+6 && next[2]>head+5;
        },'head and pupils follow the cursor');
        await point(600,420);
        await greeting(false);
      }
      await js('window.scrollTo({top:800,behavior:"instant"})');
      await waitFor(()=>js('return scrollY>300'),'landing scroll');
      assert.ok(Math.abs((await rect(launcher)).top-start.top)<2);
      await drag(launcher,width===390?'touch':'mouse');
      if(width===390){
        const end=await rect(launcher);
        await point(end.left+20,end.top+20);
        await greeting(true);
        assert.equal(await js('return document.querySelector(".ca-welcome").dataset.placement'),'above');
        await type(launcher,'\uE00C');
        await greeting(false);
        await js(`const handle=document.querySelector('.ca-launcher');
          handle.blur();
          handle.focus({preventScroll:true});`);
        await greeting(true);
        await type(launcher,'\uE008'+'\uE013'.repeat(10)+'\uE000');
        await greeting(true);
        assert.equal(await js('return document.querySelector(".ca-welcome").dataset.placement'),'below');
        await type(launcher,'\uE008'+'\uE012'.repeat(4)+'\uE000');
        await greeting(true);
        assert.equal(await js('return document.querySelector(".ca-welcome").dataset.placement'),'right');
      }
      await type(launcher,'\uE011');
      await js('window.scrollTo({top:0,behavior:"instant"})');
      await click(launcher);
      await find(field);
      assert.equal(await response('visitor greeting','.ca-log>.ca-reply'),welcome);
      assert.ok(await js('return !document.querySelector(".ca-welcome")'));
      await waitFor(()=>js('return !document.querySelector(".ca-panel").getAnimations().length'),'panel entrance');
      await shot('visitor-'+width);
      await press('Explore solar products',panel+' ');
      await response('guest catalogue categories');
      await press('Solar panels',panel+' ');
      await response('guest catalogue response');
      await type(field,'my orders\uE007');
      await response('visitor account question');
      assert.ok(await js('return document.querySelector(".ca-turn:last-child .ca-choice").innerText.includes("Customer sign in")'));
      assert.equal(await js('return performance.getEntriesByType("resource").some(r=>r.name.includes("/api/customer/"))'),false);
      if(width===1440)await drag('.ca-identity','mouse');
      await type(field,'\uE00C');
      await find(launcher);
    }
    const motion=value=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',params:{
      features:[{name:'prefers-reduced-motion',value}]
    }});
    await motion('reduce');
    await waitFor(()=>js(`return ['head','gaze'].every(part=>
      getComputedStyle(document.querySelector('.ca-public .vc-mascot-'+part)).transform==='none')`),'still character for reduced motion');
    await motion('no-preference');
    await as(customer);
    for(const width of [1440,390]){
      await resize(width,width===390?844:900);
      await go('/customer/home');
      await find(launcher);
      await waitFor(()=>js('return !!document.querySelector("#main h1") && !document.querySelector("#main [data-solar-loading]")'),'customer home');
      if(width===1440) {
        await waitFor(()=>js(`
          const search=document.querySelector('.cd-search');
          search.querySelector('input').focus();
          const hasRing=element=>{
            const style=getComputedStyle(element);
            return (style.outlineStyle!=='none' && parseFloat(style.outlineWidth)>0 &&
              style.outlineColor!=='rgba(0, 0, 0, 0)') || style.boxShadow!=='none';
          };
          return search.matches(':focus-within') && !search.getAnimations().length &&
            hasRing(search) && ![...search.querySelectorAll('[data-slot]')].some(hasRing);
        `),'one ring around the whole customer search bar',2500);
      }
      const start=await rect(launcher);
      assert.ok(start.right>=width-36 && start.right<width);
      if(width===390) assert.ok(start.bottom < (await rect('.mobile-work-nav')).top);
      await shot('launcher-'+width);
      await drag(launcher,width===390?'touch':'mouse');
      await type(launcher,'\uE011');
      await waitFor(async()=>Math.abs((await rect(launcher)).x-start.x)<1,'keyboard returns the launcher to its corner');
      await click(launcher);
      await find('.ca-choice');
      await response('customer greeting','.ca-log>.ca-reply');
      await click(field);
      await waitFor(()=>js(`
        const input=document.querySelector('.ca-text');
        const control=input.closest('.ca-field');
        return document.activeElement===input && getComputedStyle(input).outlineStyle==='none'
          && getComputedStyle(control).boxShadow!=='none' && !control.getAnimations().length;
      `),'single composer focus ring',2500);
      await shot('chat-'+width);
      if(width===1440)await drag('.ca-identity','mouse');
      await type(field,'What is a solar panel?\uE004');
      await waitFor(()=>js(`
        const send=document.querySelector('.ca-send');
        return document.activeElement===send && getComputedStyle(send).outlineStyle==='solid' &&
          getComputedStyle(send.closest('.ca-field')).boxShadow==='none';
      `),'Tab moves the focus ring from the chat input to Send',2500);
      await type(field,'\uE007');
      const education=await response('solar education response');
      await click('.ca-header button:last-child');
      await click(launcher);
      assert.equal(await response('restored response'),education);
      await click('.ca-header button:first-of-type');
      await press('My Orders',panel+' ');
      await waitFor(()=>js('return document.querySelector(".ca-turn .ca-choice")?.textContent.includes("My Orders")'),'customer order picker');
      assert.ok(await js('return !document.querySelector(".ca-turn .ca-reply")'));
      await shot('reply-'+width);
      if(width===1440) {
        await type(field,'My quotes\uE007');
        await waitFor(()=>js('return document.querySelector(".ca-turn:last-child .ca-choice")?.textContent.includes("My Quotes")'),'quote picker');
        await type(field,'Find solar panels\uE007');
        await response('catalogue lookup');
        await click('.ca-turn:last-child .ca-choice');
        await waitFor(()=>js('return location.pathname==="/search" && document.querySelector(".ca-launcher")'),'follow link to the catalogue');
        await click(launcher);
        const history=await js('return document.querySelector(".ca-log").innerText');
        assert.match(history,/Find solar panels/);
        assert.doesNotMatch(history,/What is a solar panel/,'New chat cleared the previous thread');
      }
      await resize(320,568);
      await waitFor(async()=>{const p=await rect(panel);return p.left>=0 && p.right<=320 && p.bottom<=(await rect('.mobile-work-nav')).top;},'bounded on resize');
      await type(field,'\uE00C');
      await find(launcher);
    }
    await go('/');
    await find('.lp-landscape');
    await find('.ca-public .ca-launcher');
    assert.equal(await js('return !!document.querySelector(".customer-assistant:not(.ca-public)")'),false);
  } catch(error) {
    await shot('diagnostic');
    t.diagnostic(await js('return document.querySelector(".customer-assistant")?.textContent || "No customer assistant"'));
    throw error;
  } finally {
    await wd('DELETE','').catch(()=>{});
  }
});
