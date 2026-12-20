import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

const realVoice=process.env.SIA_VOICE_INTEGRATION==='true';
test('Ummukulsu shows four setup cards, restores a saved reply and translates it for a pending owner',{
  skip:!process.env.TEST_DATABASE_URL||process.env.VCEO_CHAT_BROWSER!=='1',timeout:realVoice?150000:75000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  Object.assign(process.env,{SIA_ENABLED:'true',SIA_SETUP_CHAT_ENABLED:'true',SIA_VOICE_ENABLED:String(realVoice),SIA_VOICE_DOWNLOAD:'false',
    SIA_PROVIDER:'cohere',SIA_MODEL:'command-a-plus-05-2026',COHERE_API_KEY:'offline-fixture'});
  const {as,go,click,type,js,shot,wd}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/translate'
  });
  const calls=[];
  const request=globalThis.fetch;
  const translation='നിങ്ങളുടെ അപേക്ഷ പരിശോധിച്ചുകൊണ്ടിരിക്കുകയാണ്.';
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url!=='https://api.cohere.com/v2/chat')return request(url,options);
    calls.push(JSON.parse(options.body).messages);
    return Response.json({finish_reason:'COMPLETE',message:{content:[{type:'text',text:JSON.stringify({translation})}]}});
  });
  const owner=app.client();
  await owner.register('translate-setup');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  const id=await owner.createCompany('translate-setup');
  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[id]);
  await as(owner);
  const outage=await wd('POST','/goog/cdp/execute',{cmd:'Page.addScriptToEvaluateOnNewDocument',params:{source:`
    const send=window.fetch;
    window.fetch=function(url,options){
      if(String(url).endsWith('/api/graphql') && options?.body?.includes('/companies/current/setup/sia/status')){
        window.fetch=send;
        return Promise.reject(new TypeError('Temporary network failure'));
      }
      return send.call(this,url,options);
    };
  `}});
  await go('/distributor/dashboard');
  const reply='.vc-message.vceo';
  const button=reply+' .vc-translate-button';
  const text=()=>js('return document.querySelector(arguments[0])?.textContent',reply+' > p');
  try{
    await waitFor(()=>js('return !!document.querySelector(".vc-access button")'),'retry saved chat after a connection failure');
    assert.equal(await js('return !!document.querySelector(".vc-compose textarea")'),false);
    await wd('POST','/goog/cdp/execute',{cmd:'Page.removeScriptToEvaluateOnNewDocument',params:{identifier:outage.identifier}});
    await click('.vc-access button');
    const cards=()=>js('return [...document.querySelectorAll(".vc-prompts button")].filter(b=>!b.disabled&&b.getClientRects().length).map(b=>b.textContent.trim())');
    await waitFor(async()=>(await cards()).length===4,'four enabled welcome cards');
    assert.deepEqual(await cards(),['What is my current account setup status?','Add team member','How do I set up my dashboard?','Plan my first sales week']);
    await waitFor(()=>js('return !!document.querySelector(".vc-cottage[data-ready=true]") && !!document.querySelector(".vc-mascot-welcome .vc-mascot[visibility=visible]")'),'welcome scene');
    await shot('welcome');
    await click('.vc-prompts button');
    await waitFor(()=>js('return document.querySelector(".vc-compose textarea")?.value==="What is my current account setup status?"'),'setup prompt');
    await click('.vc-send[data-ready=true] button');
    await waitFor(()=>js('return !!document.querySelector(arguments[0])',button),'reply translate action',6000);
    const original=await text();
    assert.match(original,/awaiting review/);
    await waitFor(()=>js('return !!document.querySelector(".vc-thread-open[aria-current=true]")'),'newly saved thread');
    await wd('POST','/refresh',{});
    await waitFor(async()=>await text()===original,'latest reply after page reload');
    assert.equal(await js('return document.querySelector(".vc-message.owner .vc-translate-button")'),null);
    assert.equal(await js('return document.querySelector(arguments[0]).innerText.trim()',button),'Translate');
    await shot('reply');
    await click(button);
    await type('.vc-translate-modal input','malayalam');
    await waitFor(()=>js('return document.querySelector(".vc-language-option strong")?.lang==="ml"'),'Malayalam option',4000);
    assert.equal(calls.length,0);
    await shot('picker');
    await click('.vc-language-option');
    await waitFor(async()=>await text()===translation,'translated reply',5000);
    assert.equal(calls.length,1);
    assert.deepEqual(JSON.parse(calls[0][1].content),{text:original});
    await click('.vc-translation-note button');
    assert.equal(await text(),original);
    await click('.vc-translation-note button');
    assert.equal(await text(),translation);
    assert.equal(calls.length,1);
    if(realVoice){
      await js(`const play=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){
          this.addEventListener('playing',()=>{if(this.currentSrc.startsWith('blob:'))window.playedVoice=this.duration},{once:true});
          return play.call(this);
        }`);
      await click(reply+' button[aria-label="Read aloud"]');
      await waitFor(()=>js('return window.playedVoice>0'),'Malayalam cloned audio playing in browser',70000);
      assert.ok((await app.db.query("SELECT 1 FROM sia_events WHERE event='voice_completed' AND company_id=$1",[id])).rowCount);
    }
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await js('document.querySelector(arguments[0]).scrollIntoView({block:"center",behavior:"instant"})',button);
    await shot('mobile');
    assert.ok(await js('const el=document.querySelector(arguments[0]),b=el.getBoundingClientRect();return b.width>70&&b.right<=innerWidth&&b.left>=0',button));
    await click('.vc-new-chat');
    await waitFor(async()=>(await cards()).length===4,'four mobile welcome cards');
    await waitFor(()=>js('return document.querySelector(".vc-mascot-flight")?.hidden && !!document.querySelector(".vc-mascot-welcome .vc-mascot")'),'mascot back on the welcome screen');
    assert.ok(await js(`return [...document.querySelectorAll(".vc-prompts button")].every(el=>{
      const b=el.getBoundingClientRect();
      return b.width>0 && b.left>=0 && b.right<=innerWidth && b.bottom<=document.querySelector(".vc-input-area").getBoundingClientRect().top
        && el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
    })`));
    await shot('welcome-mobile');
  }catch(error){
    await shot('diagnostic');
    console.log(await js('return [location.pathname,document.querySelector(".vc-message.vceo")?.innerText,document.querySelector(".vc-chat [role=alert]")?.textContent]'));
    throw error;
  }
});
