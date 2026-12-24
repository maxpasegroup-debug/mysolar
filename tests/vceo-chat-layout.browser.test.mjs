import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockChatModel} from './helpers/vceo-model.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Chat fills the dashboard between the sidebar and the viewport edge',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const greetings=mockChatModel(t,()=> 'Check your company details before continuing.');
  process.env.SIA_SETUP_CHAT_ENABLED='false';
  const {as,go,wd,js,click,shot,type}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/chat-layout'
  });
  const owner=app.client();
  await owner.register('chat-layout-owner');
  await owner.createCompany('chat-layout');
  await as(owner);
  const resize=width=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
    width,height:900,deviceScaleFactor:1,mobile:width<760
  }});
  async function checkInputBackground(){
    assert.equal(await js(`
      const style=getComputedStyle(document.querySelector('.vc-write-bar'));
      const asset=matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'ummukulsu-flow-still.webp' : 'ummukulsu-flow.webp';
      return style.backgroundImage.includes(asset) && style.backgroundSize.includes('100%');
    `),true,'the full composer background follows the motion preference');
  }
  async function check(label,history){
    await waitFor(()=>js(`
      const chat=document.querySelector('#main .vc-chat');
      const rail=document.querySelector('.vc-archive-panel[data-open=true]');
      const mascot=chat?.querySelector('.vc-mascot-welcome .vc-mascot[visibility=visible]');
      if (!mascot?.querySelector('.vc-mascot-front') || document.querySelectorAll('.vc-mascot').length!==1) return false;
      const body=mascot.getBoundingClientRect(),greeting=chat.querySelector('.vc-suggestions h3').getBoundingClientRect();
      const home=mascot.closest('.vc-mascot-welcome');
      const scene=home.getBoundingClientRect();
      if (!home.querySelector('.vc-cottage[data-ready=true]') ||
          !mascot.querySelector('.vc-welcome-arm image') ||
          Math.abs(scene.x+scene.width/2-greeting.x-greeting.width/2)>2 ||
          body.bottom>greeting.top || body.height<120 || body.top<scene.top ||
          body.x+body.width/2<=scene.x+scene.width/2 || body.right>scene.right) return false;
      return !!chat && !!rail===arguments[0] && !!chat.querySelector('.vc-compose') && !chat.querySelector('.vc-loading') &&
        ![...document.querySelectorAll('#main,.vc-chat-layout,.vc-input-area')].some(el=>el.getAnimations().length);
    `,history),label);
    const gaps=await js(`
      const box=selector=>document.querySelector(selector)?.getBoundingClientRect();
      const sidebar=box('.vceo-sidebar:not([data-drawer])');
      const chat=box('#main .vc-chat'),archive=box('.vc-archive-panel[data-open=true]');
      return [
        chat.left-(sidebar?.right??0),chat.top-box('.vc-bar').bottom,
        box('.vc-chat > :is(.vc-suggestions,.vc-messages)').top-chat.top,
        (archive?.left??innerWidth)-chat.right,innerWidth-(archive??chat).right,
        chat.width-box('.vc-compose').width
      ];
    `);
    await shot(label);
    assert.ok(gaps.every(gap=>Math.abs(gap)<1),label+' gaps in pixels '+gaps.join(', '));
    await checkInputBackground();
  }
  await resize(1600);
  await wd('POST','/goog/cdp/execute',{cmd:'Page.addScriptToEvaluateOnNewDocument',params:{source:`
    const play=HTMLMediaElement.prototype.play;
    const request=window.fetch;
    window.intros=[];window.welcomeText=[];
    window.fetch=async function(url,options){
      if (String(url).endsWith('/sia/speech')) {
        welcomeText.push(JSON.parse(options.body).text);
        return request('/assets/ummukulsu-welcome.wav');
      }
      const response=await request(url,options);
      if(String(url).endsWith('/api/graphql') && options?.body?.includes('/companies/current/sia/status')){
        const body=await response.json();
        Object.assign(body.data.read,{voiceReplies:true,voiceLanguages:['en']});
        return Response.json(body);
      }
      return response;
    };
    HTMLMediaElement.prototype.play=function(){
      if (this.src.startsWith('blob:')) {
        this.muted=true;
        intros.push(this);
        if (intros.length===1) return Promise.reject(new DOMException('Tap required','NotAllowedError'));
      }
      return play.call(this);
    };
  `}});
  await go('/distributor/vceo');
  await check('desktop',true);
  // Compare the painted canopy and door independently, without including
  // the mascot's gesture or the fade of the welcome layout.
  const garden=()=>js(`
    const ctx=document.querySelector('.vc-cottage').getContext('2d');
    const sample=(x,y)=>ctx.getImageData(x,y,70,70).data.reduce((a,b)=>a+b,0);
    return {leaves:sample(378,77),door:sample(331,457),paper:sample(88,100)};
  `);
  const still=await garden();
  assert.equal(still.paper,0,'the dashboard shows through the original paper');
  assert.ok(still.door>0 && still.leaves>0);
  await waitFor(async()=>(await garden()).leaves!==still.leaves,'breeze moves the tree');
  assert.equal((await garden()).door,still.door,'house stays fixed');
  assert.equal(await js("return document.querySelector('.vc-nav [aria-current=page]').textContent"),'Talk to Ummukulsu');
  const checkTypingMascot=async (label,writing=true)=>{
    await waitFor(()=>js(`
      const mascot=document.querySelector('.vc-compose .vc-mascot');
      if (!mascot || mascot!==window.chatMascot || document.querySelectorAll('.vc-mascot').length!==1 ||
          !document.querySelector('.vc-mascot-flight').hidden) return false;
      const book=mascot.querySelector('.vc-mascot-notebook');
      if (Boolean(book && getComputedStyle(book).display!=='none')!==arguments[0] ||
          getComputedStyle(mascot.querySelector('.vc-mascot-hand')).opacity!==(arguments[0] ? '0' : '1')) return false;
      if (arguments[0] && book.getAnimations().length) return false;
      const body=mascot.getBoundingClientRect();
      const bar=document.querySelector('.vc-write-bar').getBoundingClientRect();
      return body.height>0 && body.bottom<=bar.top+1 && body.left>=bar.left &&
        body.right<=bar.right && bar.right<=innerWidth && bar.bottom<=innerHeight;
    `,writing),label);
    await shot(label);
  };
  assert.equal(await js("return document.querySelectorAll('.vc-compose .vc-mascot').length"),0);
  await js("window.chatMascot=document.querySelector('.vc-mascot-welcome .vc-mascot')");
  assert.equal(await js("return getComputedStyle(chatMascot.querySelector('.vc-mascot-stance')).animationName"),'vc-welcome-breathe');
  await waitFor(()=>js("return intros.length===1 && intros[0].paused && intros[0].duration>0"),'welcome clip ready');
  assert.equal(await js("return welcomeText[0]"),greetings[0]);
  assert.equal(await js("return document.querySelector('.vc-suggestions h3').textContent"),greetings[0]);
  assert.equal(await js("return !!document.querySelector('.vc-mascot-welcome button')"),false);
  await click('.vc-suggestions h3');
  await waitFor(()=>js(`
    const mouth=chatMascot.querySelector('.vc-mascot-mouth path');
    const eyes=[...chatMascot.querySelectorAll('.vc-mascot-front .vc-mascot-blink>use')].map(el=>el.getScreenCTM());
    const box=chatMascot.getBoundingClientRect();
    const center=box.left+box.width/2;
    return mouth && !mouth.getAttribute('d').startsWith('M-39 6') && eyes.length===2 &&
      Math.abs(eyes[0].f-eyes[1].f)<.1 && Math.abs((eyes[0].e+eyes[1].e)/2-center)<1 &&
      Math.abs(mouth.getScreenCTM().e-center)<1 &&
      intros.length===2 && intros[0]===intros[1] && !intros[1].paused && !chatMascot.dataset.adjusting;
  `),'welcome tap retries playback with upright lip sync');
  await shot('introduction');
  assert.equal(await js("return !!chatMascot.querySelector('.vc-mascot-notebook')"),false);
  const pose=()=>js(`
    const mascot=window.chatMascot;
    const value=name=>parseFloat(mascot.style.getPropertyValue(name));
    return {angle:value('--head-turn'),x:value('--look-x'),y:value('--look-y')};
  `);
  const point=side=>js("window.dispatchEvent(new PointerEvent('pointermove',{clientX:arguments[0] ? innerWidth-1 : 0,clientY:0,pointerType:'mouse'}))",side);
  await point(false);
  await js("return new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))");
  assert.deepEqual(await pose(),{angle:0,x:0,y:0},'welcome gaze stays forward during mouse movement');
  await type('.vc-compose textarea','A');
  await waitFor(()=>js("return intros[1].paused && !chatMascot.querySelector('.vc-mascot-mouth')"),'typing cancels the greeting');
  await waitFor(async()=>(await pose()).y>0,'mascot looks down at the draft');
  const start=await pose();
  await type('.vc-compose textarea',' new solar installation');
  await waitFor(async()=>(await pose()).x>start.x,'gaze moves along the draft');
  await waitFor(()=>js(`
    const stage=document.querySelector('.vc-mascot-flight');
    const y=chatMascot.getBoundingClientRect().top;
    const hand=chatMascot.querySelector('.vc-mascot-hand');
    const grip=new DOMPoint(1018,455).matrixTransform(hand.getScreenCTM());
    const cord=stage.querySelector('path');
    return stage.contains(chatMascot) && chatMascot.dataset.notes!=='true' &&
      y>innerHeight*.18 && cord.getTotalLength()>100 && cord.isPointInStroke(grip) &&
      getComputedStyle(stage).pointerEvents==='none' && !document.querySelector('.vc-bar .vc-mascot');
  `),'sliding on the rope without blocking the chat');
  await shot('rope-descent');
  await checkTypingMascot('desktop-typing');
  const wavingParts=()=>js(`
    return [...document.querySelectorAll('.vc-mascot-arm,.vc-mascot-hand')]
      .map(part=>getComputedStyle(part).animationName);
  `);
  const pencil=()=>js("return chatMascot.querySelector('.vc-mascot-pencil').getAttribute('transform')");
  const firstStroke=await pencil();
  assert.ok(firstStroke);
  await waitFor(async()=>await pencil()!==firstStroke,'writing hand moves across the paper');
  await waitFor(()=>js(`
    const ink=chatMascot.querySelectorAll('.vc-mascot-notebook [pathLength]');
    return [...ink].some(path=>Number(path.style.strokeDashoffset)>0 && Number(path.style.strokeDashoffset)<1);
  `),'fresh ink while writing');
  await waitFor(()=>js(`
    const angle=part=>{
      const matrix=new DOMMatrixReadOnly(getComputedStyle(chatMascot.querySelector('.vc-mascot-'+part)).transform);
      return Math.atan2(matrix.b,matrix.a)*180/Math.PI;
    };
    return angle('arm')>34 && getComputedStyle(chatMascot.querySelector('.vc-mascot-notebook')).display==='none' &&
      Math.abs(parseFloat(chatMascot.style.getPropertyValue('--look-x')))>=10;
  `),'the book is put away and she glances away from the paused draft');
  await shot('idle-glance');
  await waitFor(async()=>Math.abs((await pose()).x)<8,'attention returns to the draft');
  const motion=value=>wd('POST','/goog/cdp/execute',{cmd:'Emulation.setEmulatedMedia',
    params:{features:[{name:'prefers-reduced-motion',value}]}});
  await motion('reduce');
  await waitFor(async()=>(await wavingParts()).every(name=>name==='none'),'waves pause for reduced motion');
  await js("document.querySelector('.vc-compose textarea').blur()");
  await waitFor(()=>js("return document.querySelector('.vc-mascot-welcome .vc-mascot')===chatMascot && document.querySelector('.vc-mascot-flight').hidden"),'reduced motion return');
  await waitFor(()=>js(`
    const front=chatMascot.querySelector('.vc-mascot-front');
    const arm=front?.querySelector('.vc-welcome-arm image');
    return arm && !front.getAnimations({subtree:true}).length && getComputedStyle(arm).transform==='none';
  `),'reduced motion shows the original still welcome pose');
  const calm=await garden();
  await js('return new Promise(resolve=>setTimeout(()=>resolve(true),180))');
  assert.deepEqual(await garden(),calm,'reduced motion stops the breeze');
  await js("document.querySelector('.vc-compose textarea').focus()");
  await checkTypingMascot('refocused-draft',false);
  await type('.vc-compose textarea',' quote');
  await checkTypingMascot('reduced-typing');
  await checkInputBackground();
  assert.equal(await pencil(),null,'reduced motion shows the still note-taking pose');
  await motion('no-preference');
  await js("document.querySelector('.vc-compose textarea').setSelectionRange(0,0)");
  await waitFor(async()=>(await pose()).x<start.x,'gaze returns to the start');
  await js("document.querySelector('.vc-compose textarea').blur()");
  await waitFor(()=>js("return !!document.querySelector('.vc-mascot-flight .vc-mascot') && chatMascot.getBoundingClientRect().y<innerHeight*.55"),'returning to the greeting');
  await js("document.querySelector('.vc-compose textarea').focus()");
  await checkTypingMascot('reversed-trip',false);
  await click('.vc-new-chat');
  await waitFor(()=>js("return document.querySelector('.vc-mascot-welcome .vc-mascot')===chatMascot"),'mascot returns after clearing the draft');
  await click('.vc-history');
  await check('history-closed',false);
  const send=async (text,expected='.vc-review')=>{
    await type('.vc-compose textarea',text);
    await click('.vc-send[data-ready=true] button');
    await waitFor(()=>js("return !!document.querySelector('.vc-log article:last-child '+arguments[0])",expected),text);
  };
  await send('hey ummukulsu what id current acount setup status');
  await waitFor(()=>js("return document.querySelector('.vc-bar .vc-mascot[visibility=visible]')===chatMascot && document.querySelectorAll('.vc-mascot').length===1"),'character moves into the header once a conversation starts');
  await point(false);
  await waitFor(async()=>(await pose()).angle<0,'header mascot looks left');
  await point(true);
  await waitFor(async()=>(await pose()).angle>0,'header mascot looks right');
  assert.equal(await js("return document.querySelector('.vc-log article:last-child > p').textContent"),'Check your company details before continuing.');
  await send('add customer Anjali with phone 9876543210');
  const count=async()=>Number((await app.db.query('SELECT count(*) FROM company_contacts WHERE company_id=$1',[owner.company.id])).rows[0].count);
  await click('.vc-log article:last-child .vc-review');
  await waitFor(()=>js("return document.querySelector('.vc-owner-dialog input[name=name]')?.value==='Anjali'"),'prefilled customer');
  assert.equal(await js("return document.querySelector('.vc-owner-dialog input[name=phone]').value"),'9876543210');
  assert.equal(await count(),0);
  await waitFor(()=>js("return document.querySelector('.vc-owner-dialog').getAnimations().length===0 && getComputedStyle(document.querySelector('.vc-owner-dialog')).opacity==='1'"),'review visible');
  await shot('owner-create-review');
  await click('.vc-owner-dialog .vc-owner-confirm');
  await waitFor(()=>js("return document.querySelector('.vc-owner-receipt')?.textContent.includes('saved')"),'verified save');
  assert.equal(await count(),1);
  await waitFor(()=>js("return !document.querySelector('.vc-owner-dialog')"),'create closed');
  await send('delete customer Anjali');
  await click('.vc-log article:last-child .vc-review');
  await click('.vc-owner-dialog button[aria-haspopup=listbox]');
  await click('[role=option]');
  await waitFor(()=>js("return document.querySelector('.vc-owner-dialog')?.textContent.includes('Permanently delete')"),'delete review');
  assert.equal(await count(),1);
  await click('.vc-owner-dialog .vc-owner-confirm');
  await waitFor(async()=>await count()===0,'delete confirmed');
  await waitFor(()=>js("return !document.querySelector('.vc-owner-dialog')"),'delete closed');
  await click('.vc-new-chat');
  await waitFor(()=>js("return !document.querySelector('.vc-owner-dialog') && !!document.querySelector('.vc-suggestions')"),'close review');
  await resize(390);
  await waitFor(()=>js("return innerWidth===390 && !document.querySelector('.vceo-sidebar:not([data-drawer])')?.offsetWidth"),'mobile navigation');
  await check('mobile',false);
  await waitFor(()=>js("return intros.length>=3 && !intros.at(-1).paused && !!document.querySelector('.vc-mascot-welcome .vc-mascot-mouth')"),'automatic introduction on a fresh chat');
  assert.equal(await js("return welcomeText.at(-1)"),greetings.at(-1));
  await shot('introduction-phone');
  await waitFor(()=>js("return intros.at(-1).ended && !document.querySelector('.vc-mascot-mouth')"),'introduction ends once and stays at the greeting');
  // Sample the idle cycle without sleeping through a second wave.
  const [rest,idle,lift,wave]=await js(`
    const front=document.querySelector('.vc-mascot-welcome .vc-mascot-front');
    const animations=front.getAnimations({subtree:true});
    const start=animations.map(a=>a.currentTime);
    const part=name=>front.querySelector('.vc-welcome-'+name);
    const point=(name,x,y)=>new DOMPoint(x,y).matrixTransform(part(name).getScreenCTM());
    const frames=[7500,11800,18520,18920].map(time=>{
      for (const animation of animations) animation.currentTime=time;
      const foot=point('boots',620,1235);
      const head=part('head').getScreenCTM();
      const sheet=new DOMMatrix(getComputedStyle(part('arm').querySelector('image')).transform);
      return {foot:[foot.x,foot.y],tilt:Math.atan2(head.b,head.a),frame:-sheet.e/512-12*sheet.f/688};
    });
    animations.forEach((a,i)=>{a.currentTime=start[i];});
    return frames;
  `);
  for (const pose of [idle,lift,wave]) assert.deepEqual(rest.foot,pose.foot);
  assert.ok(Math.abs(rest.tilt-idle.tilt)>.02,'posture changes while waiting for input');
  assert.deepEqual([rest.frame,idle.frame,lift.frame,wave.frame],[95,95,15,27],
    'the arm rests between greetings and plays whole frames on the next wave');
  await resize(320);
  await check('narrow',false);
  await type('.vc-compose textarea','How much rooftop space do I need for solar panels?');
  await checkTypingMascot('narrow-typing');
  await checkInputBackground();

  // Owners waiting for activation can read setup even when regular saved chat
  // is unavailable. A new verified account sees its own registration draft.
  await resize(1280);
  await app.db.query("UPDATE companies SET lifecycle='pending_review' WHERE id=$1",[owner.company.id]);
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions')"),'pending owner');
  await send('what is my account setup status','.vc-setup-row');
  assert.match(await js("return document.querySelector('.vc-log article:last-child.workspace').textContent"),/pending_review/);
  assert.equal(await js("return !!document.querySelector('.vc-log article:last-child.workspace > p')"),false);
  const founder=app.client();
  await founder.register('chat-layout-founder');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[founder.user.id]);
  const draft={flowVersion:3,step:1,fields:{name:'Draft business'},products:[],team:[]};
  assert.equal((await founder.request('/auth/setup-draft','PUT',{revision:null,draft})).status,200);
  await as(founder);
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions')"),'founder chat');
  await send('what id current acount setup status','.vc-setup-row');
  assert.match(await js("return document.querySelector('.vc-log article:last-child.workspace .vc-setup-row').textContent"),/Draft business.*2 \/ 6/);
});
