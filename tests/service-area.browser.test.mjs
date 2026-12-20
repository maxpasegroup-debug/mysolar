import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('listing service areas can be chosen by PIN, city and map, or typed directly',{
  skip:!process.env.TEST_DATABASE_URL||process.env.SIGNUP_BROWSER!=='1',timeout:75000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {as,go,js,click,shot,type,wd,press}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/service-area'
  });
  const owner=app.client();
  await owner.register('service-area-founder');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  const draft={flowVersion:3,step:2,fields:{name:'Draft business',businessPreset:'installer',
    address:'Sample Street, Kozhikode',state:'Kerala',district:'Kozhikode',pin:'673001',serviceAreas:'Custom zone'},
    listingServices:['maintenance'],products:[],team:[]};
  assert.equal((await owner.request('/auth/setup-draft','PUT',{revision:null,draft})).status,200);
  await as(owner);
  const cdp=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd,params});
  await cdp('Network.enable',{});
  await cdp('Network.setBlockedURLs',{urls:['*://tile.openstreetmap.org/*']});
  const field='input[name=serviceAreas]';
  const value=()=>js('return document.querySelector(arguments[0]).value',field);
  const visible=selector=>waitFor(()=>js('return !!document.querySelector(arguments[0])',selector),selector,5500);
  const drag=async touch=>{
    const {x,y}=await js(`
      const circle=document.querySelector('.sa-radius');
      circle.scrollIntoView({block:'center',behavior:'instant'});
      const r=circle.getBoundingClientRect();
      return {x:Math.round(r.left+r.width/2)+15,y:Math.round(r.top+r.height/2)-15};
    `);
    const send=(step,dx)=>touch?
      cdp('Input.dispatchTouchEvent',{type:['touchStart','touchMove','touchEnd'][step],touchPoints:step===2?[]:[{x:x+dx,y}]}):
      cdp('Input.dispatchMouseEvent',{type:['mousePressed','mouseMoved','mouseReleased'][step],x:x+dx,y,button:'left',buttons:step===2?0:1,clickCount:1});
    const centre=()=>js('return document.querySelector(".sa-centre").getBoundingClientRect().left');
    const start=await centre();
    await send(0,0);
    await send(1,12);
    await send(1,39);
    await waitFor(async()=>Math.abs((await centre())-start-39)<2,'circle follows the drag offset',2000);
    await send(2,39);
    await waitFor(()=>js('return document.querySelector(".sa-search input").value==="Map pin"&&document.querySelector(".sa-results")?.getAttribute("aria-busy")==="false"'),'results refreshed after dragging',4000);
    assert.ok(Math.abs((await centre())-start-39)<2,'drop keeps the map viewport');
  };
  for(const [width,height] of [[390,844],[1366,768],[320,568]]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
    await go('/distributor/setup');
    try{
      await click(field);
      await visible('.sa-canvas .leaflet-overlay-pane path');
      await shot('map-'+width);
      assert.equal(await js('return document.querySelector(".sa-search input").value'),'673001');
      await click('.sa-find');
      await visible('.sa-grid .sa-item');
      await shot('pin-'+width);
      await click('.sa-bulk');
      assert.equal(await js('return document.querySelector(".sa-foot strong").textContent'),'15');
      await click('button[aria-label="Next areas"]');
      await waitFor(()=>js('return document.querySelector(".sa-pager span").textContent.startsWith("7")'),'page two',3000);
      assert.equal(await js('return document.querySelectorAll(".sa-grid input:checked").length'),6);
      await shot('selected-'+width);
      await click('.sa-bulk');
      assert.equal(await js('return document.querySelector(".sa-foot strong").textContent'),'1','undo keeps the manual entry');
      await click('button[aria-label="Previous areas"]');
      await waitFor(()=>js('return document.querySelector(".sa-pager span").textContent.startsWith("1–")'),'page one',3000);
      assert.ok(await js(`
        const dialog=document.getElementById('onboarding-dialog').getBoundingClientRect();
        const panel=document.querySelector('.sa-panel').getBoundingClientRect();
        return panel.left>=dialog.left && panel.right<=dialog.right;
      `),'area picker fits inside the listing dialog');
      await click('.sa-grid .sa-item');
      await click('button[aria-label="Next areas"]');
      await waitFor(()=>js('return document.querySelector(".sa-pager span").textContent.startsWith("7")'),'page two',3000);
      await click('.sa-grid .sa-item');
      await click('.sa-apply');
      assert.match(await value(),/^Custom zone, [^,]+, [^,]+$/);
      await waitFor(()=>js('return !document.querySelector(".sa-picker")'),'area picker closes',1500);
      await click('button[aria-label="Find service areas on map"]');
      await click('.sa-search input');
      await type('.sa-search input','Kochi');
      await visible('.sa-matches button');
      await shot('cities-'+width);
      await click('.sa-matches button');
      const metres='.sa-search .auth-field:nth-child(2) input';
      await click(metres);
      await type(metres,'3000');
      await click('.sa-find');
      await visible('.sa-grid .sa-item');
      await shot('city-'+width);
      assert.match(await js('return document.querySelector(".sa-caption strong").textContent'),/^Kochi/);
      await drag(width<600);
      await shot('dragged-'+width);
      if(width===1366){
        const caption=()=>js('return document.querySelector(".sa-caption strong").textContent');
        const before=await caption();
        await js('document.querySelector(".sa-canvas").focus()');
        await type('.sa-canvas','\uE008\uE014\uE000');
        await waitFor(async()=>await caption()!==before,'Shift + Right moves the centre',1500);
      }
      const point=await js('const r=document.querySelector(".sa-canvas").getBoundingClientRect();return {x:r.left+r.width/2+45,y:r.top+r.height/2+20}');
      for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
      await waitFor(()=>js('return !document.querySelector(".sa-grid")&&document.querySelector(".sa-search input").value==="Map pin"'),'map moved',3000);
      await click('.sa-find');
      await visible('.sa-results');
      await press('Manual entry','.sa-picker ');
      await type(field,', Hills');
      assert.match(await value(),/, Hills$/);
      assert.ok(await js('return !document.querySelector(".sa-picker")'));
      await click(field);
      await visible('.sa-picker');
      await type('.sa-search input','\uE00C');
      await waitFor(()=>js('return !document.querySelector(".sa-picker")'),'Escape closes only area finder',1500);
      assert.match(await value(),/, Hills$/);
    }catch(error){
      await shot('diagnostic-'+width);
      console.log(await js('return [location.pathname,document.querySelector(".sa-picker")?.innerText,document.activeElement?.tagName]'));
      throw error;
    }
  }
});
