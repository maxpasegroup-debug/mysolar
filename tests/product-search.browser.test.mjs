import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Customer product search and category changes show results in place',{
  skip:!process.env.TEST_DATABASE_URL || process.env.PRODUCT_SEARCH_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {go,click,as,js,wd,shot,type}=await workspaceBrowser(t,{webPort,api:await app.start(),artifactDirectory:'.verification/product-search'});
  const customer=app.client();
  await customer.register('search-customer','customer');
  await app.db.query(`INSERT INTO catalogue_products(id,category_id,name,brand,unit,schema_revision,created_by,published_by,published_at,status,public_visible)
    VALUES(gen_random_uuid(),'10000000-0000-4000-8000-000000000001','Solar panel 350 W','Helio Works','unit',1,$1,$1,now(),'published',true)`,[customer.user.id]);
  await app.db.query(`INSERT INTO catalogue_products(id,category_id,subcategory_id,name,unit,schema_revision,created_by,published_by,published_at,status,public_visible)
    SELECT gen_random_uuid(),parent_id,id,'[TEST] '||slug,'unit',revision,$1,$1,now(),'published',true
    FROM catalogue_categories WHERE slug IN ('microinverters','solar-carports','solar-pool-heaters',
      'wall-mounts','pv-connectors','solar-garden-lights')`,[customer.user.id]);
  const panel = name=>waitFor(()=>js(`
    const market=document.querySelector('[data-customer-products]');
    const search=market.querySelector('#marketplace-categories');
    const results=market.querySelector('.sm-results-panel');
    const viewingResults=arguments[0]==='results';
    return market.dataset.panel===arguments[0] && !market.hasAttribute('data-sliding') &&
      search.hidden===viewingResults && search.inert===viewingResults &&
      results.hidden!==viewingResults && results.inert!==viewingResults &&
      !market.querySelector('.sm-content[aria-busy=true]') && document.documentElement.scrollWidth<=innerWidth+1;
  `,name),'only the '+name+' panel is visible',6000);
  async function results(text) {
    await panel('results');
    await waitFor(()=>js(`
      const title=document.getElementById('sm-results-title');
      const top=title?.getBoundingClientRect().top;
      return top>80 && top<260 && title.textContent.includes(arguments[0]) && scrollY<5;
    `,text),'visible product results for '+text,5000);
  }
  async function backToSearch(){
    await click('.sm-edit-button');
    await panel('search');
  }
  async function checkSupport(size){
    const supportState = open=>waitFor(()=>js(`
      const toggle=document.querySelector('.sm-support-toggle');
      const panel=document.getElementById(toggle.getAttribute('aria-controls'));
      const open=arguments[0];
      return toggle.getAttribute('aria-expanded')===String(open) && !!toggle.querySelector('svg') &&
        panel.inert===!open && panel.getAttribute('aria-hidden')===String(!open) &&
        (open ? panel.offsetHeight>100 && getComputedStyle(panel).opacity==='1' : panel.offsetHeight===0) &&
        document.documentElement.scrollWidth<=innerWidth+1;
    `,open),size+' support '+(open?'expanded':'collapsed'),2500);
    await supportState(false);
    assert.ok(await js(`return Math.abs(document.querySelector('.sm-content').clientWidth-
      document.querySelector('.sm-products').clientWidth)<2`),'no reserved support column');
    await click('.sm-support-toggle');
    await supportState(true);
    assert.ok(await js(`
      const card=document.querySelector('#sm-product-support .sm-help');
      return card.querySelector('h2').textContent.includes('Not sure') &&
        card.querySelector('h3').textContent.includes('Talk to our team') &&
        !!card.querySelector('a[href*="guided=1"]') &&
        !!card.querySelector('a.sm-help-contact:is([href="/support"],[href^="tel:"])');
    `),'guidance and contact actions remain available');
    await shot('support-'+size);
    await click('.sm-support-toggle');
    await supportState(false);
  }
  const cdp=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd,params});
  async function brandSearch(size){
    await click('.sm-filter-toggle');
    await waitFor(()=>js('return document.querySelector(".sm-filter-options").getBoundingClientRect().height>120'),'brand field');
    await click('#sm-filter-brand');
    await type('#sm-filter-brand','liO');
    await waitFor(()=>js('return [...document.querySelectorAll("[role=option]")].some(x=>x.textContent==="Helio Works" && x.offsetWidth)'),'partial brand suggestion',4000);
    await shot('brand-'+size);
    if(size==='mobile'){
      // Scrolling the document to centre an already visible option dismisses the popover.
      const [x,y]=await js(`const option=document.querySelector('.sm-filter-popover [role=option]').getBoundingClientRect();
        return [option.left+option.width/2,option.top+option.height/2]`);
      await touch('touchStart',x,y);
      await touch('touchEnd');
    }else await type('#sm-filter-brand','\uE015\uE007');
    await waitFor(()=>js('return new FormData(document.querySelector("#sm-filters")).get("brand")==="Helio Works"'),'brand selection',3000);
    await click('.sm-filter-apply');
    await results('Helio Works');
    assert.ok(await js('return !!document.querySelector(".sm-product")'));
  }
  const touch=(type,x,y=385)=>cdp('Input.dispatchTouchEvent',{
    type,touchPoints:x===undefined?[]:[{x,y}]
  });
  async function checkDrag(distance){
    await waitFor(()=>js(`
      const market=document.querySelector('[data-customer-products]');
      const search=market.querySelector('#marketplace-categories').getBoundingClientRect();
      const results=market.querySelector('.sm-results-panel').getBoundingClientRect();
      return market.hasAttribute('data-sliding') && Math.abs(results.left-search.right-12)<1 &&
        Math.abs(search.left-market.getBoundingClientRect().left+arguments[0])<3;
    `,distance),'both panels follow the finger at '+distance+'px',1500);
  }
  async function swipe(left){
    const from=left ? 307 : 70, delta=left ? -42 : 42;
    await touch('touchStart',from);
    for(let n=1;n<=5;n++){
      await touch('touchMove',from+n*delta);
      if(n===3)await checkDrag(left ? 126 : await js('return document.querySelector("[data-customer-products]").clientWidth+12-126'));
    }
    await touch('touchEnd');
  }
  const stable = async()=>assert.ok(await js(`
    return window.originalSearch===document.querySelector('#sm-search-input') && window.originalSearch.isConnected
      && window.originalRail===document.querySelector('.cd-sidebar');
  `),'Search and navigation stay mounted');
  try{
    await as(customer);
    await go('/customer/home');
    await waitFor(()=>js('return !!document.querySelector(".cd-all-products")'),'home');
    await click('.cd-sidebar a[href*="/search"]');
    await waitFor(()=>js('return !!document.querySelector(".sm-products .sm-product")'),'published product');
    assert.equal(await js('return document.querySelectorAll(".sm-category").length'),7);
    assert.ok(await js('return !document.querySelector(".sm-categories").textContent.includes("Storage")'));
    await js(`
      window.originalSearch=document.querySelector('#sm-search-input');
      window.originalRail=document.querySelector('.cd-sidebar');
    `);
    for(const width of [320,390,768,1440]){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
        params:{width,height:900,deviceScaleFactor:1,mobile:width<768}});
      await waitFor(()=>js('return document.documentElement.scrollWidth<=innerWidth+1'),'fits '+width,2500);
      await shot('search-'+width);
    }
    await panel('search');
    await js(`
      window.slides=[];
      const market=document.querySelector('.solar-marketplace');
      new MutationObserver(()=>{
        if(market.hasAttribute('data-sliding'))window.slides.push(market.dataset.panel);
      }).observe(market,{attributes:true,attributeFilter:['data-sliding']});
    `);
    await click('.sm-discovery-title label');
    await waitFor(()=>js('return document.activeElement===window.originalSearch && !!document.querySelector(".sm-suggestion")'),'quick suggestions');
    await shot('suggestions');
    assert.ok(await js(`return getComputedStyle(window.originalSearch).outlineWidth==='0px'
      && getComputedStyle(document.querySelector('#sm-search')).boxShadow!=='none'`),'single search focus ring');
    await type('#sm-search-input','\uE015');
    await waitFor(()=>js('return document.activeElement.matches(".sm-suggestion")'),'arrow selects a suggestion');
    await click('.sm-suggestion');
    await results('Solar Panels');
    await stable();
    await shot('category');
    await checkSupport('desktop');
    await click('.sm-location-toggle');
    await waitFor(()=>js('return !!document.querySelector("#sm-pin").offsetWidth'),'delivery PIN');
    await click('.sm-location-toggle');
    assert.equal(await js('return document.querySelector(".sm-filter-toggle").getAttribute("aria-expanded")'),'false');
    await click('.sm-filter-toggle');
    await waitFor(()=>js('return document.querySelector(".sm-filter-options").getBoundingClientRect().height>120'),'filters');
    await click('.sm-filter-clear');
    await waitFor(()=>js('return !document.querySelector(".sm-category[aria-current=true]")'),'reset category');
    await panel('search');
    await click('.sm-search-submit');
    await results('Published products');
    await stable();
    await brandSearch('desktop');
    await click('.sm-filter-toggle');
    await click('.sm-filter-clear');
    await panel('search');
    await click('.sm-search-submit');
    await results('Published products');
    await backToSearch();
    await click('#sm-search-input');
    await type('#sm-search-input','panel');
    await waitFor(()=>js('return [...document.querySelectorAll(".sm-suggestion")].some(el=>el.textContent.includes("350 W"))'),'matching product');
    await click('.sm-search-submit');
    await results('panel');
    await stable();
    await shot('after-search');
    await backToSearch();
    await click('.sm-category');
    await results('Solar Panels');
    await stable();
    assert.ok(await js('return !!document.querySelector(".sm-category[aria-current=true]") && !!document.querySelector(".sm-product")'));
    await backToSearch();
    await click('.sm-category[aria-current=true]');
    await results('Solar Panels');
    await stable();
    await wd('POST','/back',{});
    await panel('search');
    await wd('POST','/back',{});
    await results('Solar Panels');
    await wd('POST','/back',{});
    await panel('search');
    await waitFor(()=>js('return !document.querySelector(".sm-category[aria-current=true]")'),'back clears category');
    await click('.sm-clear-search');
    await panel('search');
    await waitFor(()=>js('return !window.originalSearch.value'),'search cleared');
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',
      params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    const searchUrl=await js('return location.href');
    await touch('touchStart',307);
    await touch('touchMove',260);
    await touch('touchMove',175);
    await checkDrag(132);
    await shot('mid-swipe');
    await touch('touchMove',265);
    await checkDrag(42);
    await touch('touchEnd');
    await panel('search');
    assert.equal(await js('return location.href'),searchUrl,'a reversed drag leaves the route unchanged');
    await touch('touchStart',307);
    await touch('touchMove',208);
    await checkDrag(99);
    await touch('touchCancel');
    await panel('search');
    assert.equal(await js('return location.href'),searchUrl,'cancelled gestures stay on search');
    await touch('touchStart',307);
    await touch('touchMove',285);
    await touch('touchEnd');
    await panel('search');
    assert.equal(await js('return location.href'),searchUrl,'a small movement does not change views');
    await touch('touchStart',240,570);
    await touch('touchMove',236,520);
    await touch('touchMove',232,465);
    await touch('touchEnd');
    await waitFor(()=>js('return scrollY>10'),'vertical scrolling stays native');
    await panel('search');
    assert.equal(await js('return location.href'),searchUrl,'vertical scrolling leaves the page alone');
    await js('window.scrollTo({top:0,behavior:"instant"})');
    await swipe(true);
    await results('Published products');
    assert.ok(await js('return !new URLSearchParams(location.search).has("category")'),'swiping across a card does not activate it');
    await shot('mobile-results');
    await checkSupport('mobile');
    await swipe(false);
    await panel('search');
    await stable();
    assert.ok(await js('return window.slides.includes("search") && window.slides.includes("results")'));
    await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await js('window.slides=[]');
    await click('#sm-search-input');
    await type('#sm-search-input','nomatchxyz\uE007');
    await results('nomatchxyz');
    assert.ok(await js('return !!document.querySelector(".sm-empty") && !document.querySelector(".sm-product")'));
    await waitFor(()=>js('return document.querySelector(".sm-empty-art img")?.naturalWidth>0'),'empty result illustration');
    await stable();
    await shot('empty-mobile');
    await backToSearch();
    assert.ok(await js('return !window.slides.length && window.originalSearch.value==="nomatchxyz"'));
    await click('.cd-all-products');
    await waitFor(()=>js('return document.querySelector(".cd-catalogue-modal")?.textContent.includes("Solar panel 350 W")'),'all products dialog');
    await go('/search?search=panel');
    await panel('results');
    await brandSearch('mobile');
    await backToSearch();
    assert.equal(await js('return document.querySelector("#sm-search-input").value'),'panel');
    await go('/search');
    await waitFor(()=>js('return !!document.querySelector(".sm-product")'),'catalogue restored');
    await click('#sm-search-input');
    await type('#sm-search-input','350');
    await click('.sm-suggestion');
    await waitFor(()=>js('return document.querySelector(".cd-detail-summary")?.textContent.includes("Solar panel 350 W")'),'product suggestion opens details');
    const storage=(await app.db.query("SELECT id FROM catalogue_categories WHERE discovery_key='storage'")).rows[0];
    await go('/search?category='+storage.id);
    await panel('results');
    await waitFor(()=>js(`return document.querySelector('.sm-empty-products h3')?.textContent==='No products here yet'
      && document.querySelector('.sm-empty-art img')?.naturalWidth>0`),'illustrated empty category');
    await shot('empty-category');
    await go('/search');
    await panel('search');
    await click('#sm-search-input');
    await type('#sm-search-input','microinv');
    await waitFor(()=>js('return document.querySelector(".sm-suggestion")?.textContent.includes("Microinverters")'),'published subcategory suggestion');
    await click('.sm-suggestion');
    await results('Microinverters');
    assert.equal(await js('return document.querySelectorAll(".sm-product").length'),1);
    await click('.sm-filter-toggle');
    await waitFor(()=>js('return document.querySelector(".sm-filter-options").getBoundingClientRect().height>120'),'category filters');
    await click('#sm-filter-category');
    await type('#sm-filter-category','\uE009a\uE000carport');
    await waitFor(()=>js('return document.querySelector(".sm-filter-popover [role=option]")?.textContent.includes("Solar carports")'),'searchable category filter');
    await shot('category-filter');
    await type('#sm-filter-category','\uE015\uE007');
    await click('.sm-filter-apply');
    await results('Solar carports');
    assert.equal(await js('return document.querySelectorAll(".sm-product").length'),1);
    await app.db.query("UPDATE catalogue_products SET public_visible=false WHERE created_by=$1",[customer.user.id]);
    await go('/search');
    await panel('search');
    await waitFor(()=>js('return document.querySelector(".sm-empty-catalogue img")?.naturalWidth>0'),'solar showroom illustration');
    assert.equal(await js('return document.querySelector(".sm-empty-catalogue h2").textContent'),'No solar products listed right now');
    for (const width of [390,1440]) {
      await cdp('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<768});
      await panel('search');
      await shot('empty-catalogue-'+width);
      assert.deepEqual(await js(`const style=getComputedStyle(document.querySelector('.sm-empty-catalogue a'));
        return [style.color,style.backgroundColor]`),['rgb(255, 255, 255)','rgb(18, 61, 28)']);
    }
    await click('.sm-empty-catalogue a');
    await waitFor(()=>js('return location.pathname.endsWith("/vendors")'),'open solar company directory');
  }catch(error){await shot('failure');throw error;}
});
