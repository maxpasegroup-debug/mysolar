import test from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Quote, requests and received quotes keep the same customer dashboard mounted',{
  skip:!process.env.TEST_DATABASE_URL||process.env.CUSTOMER_LAYOUT_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{existingCompanyPolicy:true,origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {as,go,click,js,wd,shot,type,option}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/quote-navigation'
  });
  const customer=app.client();
  await customer.register('quote-navigation','customer');
  await as(customer);
  async function attached(selector,active){
    await waitFor(()=>js('return !!document.querySelector(arguments[0])',selector),selector,6000);
    const state=await js(`
      const [header,side,nav,main]=window.frameNodes||[];
      const selected=element=>element?.querySelector('a.active[aria-current=page]')?.hash.split('?')[0];
      return [header===document.querySelector('.cd-header'),side===document.querySelector('.cd-sidebar'),
        nav===document.querySelector('.mobile-work-nav'),main===document.querySelector('#main'),
        document.querySelectorAll('.mobile-work-nav').length,document.querySelectorAll('.solar-menu-overlay').length,
        selected(side),selected(nav),main?.inert,document.documentElement.scrollWidth<=innerWidth+1]
    `);
    assert.deepEqual(state,[true,true,true,true,1,1,'#/customer/'+active,'#/customer/'+active,false,true]);
    assert.equal((await wd('GET','/window/handles')).length,1);
  }
  async function checkShortcuts(width){
    const shortcuts=await js(`
      const links=[...document.querySelectorAll('.quote-shortcuts a')];
      const overview=document.querySelector('.quote-overview').getBoundingClientRect();
      const bar=document.querySelector('.mobile-work-nav');
      const bottom=bar?.offsetHeight?bar.getBoundingClientRect().top:innerHeight;
      return {count:links.length,visible:links.every(link=>{
        const rect=link.getBoundingClientRect();
        return rect.top>=overview.bottom && rect.height>=44 && rect.bottom<=bottom+1;
      }),gap:Math.round(bottom-links[0].getBoundingClientRect().bottom)};
    `);
    assert.equal(shortcuts.count,2);
    assert.ok(shortcuts.visible && shortcuts.gap<50,'shortcuts fill available space at '+width+'px '+JSON.stringify(shortcuts));
  }
  const view=key=>waitFor(()=>js('return document.querySelector(".quote-dialog-body")?.dataset.view===arguments[0]',key),'quotation dialog '+key,4000);
  async function close(){
    await click('.quote-close');
    await waitFor(()=>js('return !document.querySelector(".quote-dialog") && !!document.querySelector(".quote-marketplace > #purchase-enquiry")'),'close quotation dialog',3500);
  }
  try{
    for(const width of [1440,390]){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:870,deviceScaleFactor:1,mobile:width<768}});
      await go(width===1440?'/vendors':'/search');
      await waitFor(()=>js('return !!document.querySelector("[data-vendor-directory-ready],[data-customer-products]")'),'customer tab');
      await js(`window.frameNodes=['.cd-header','.cd-sidebar','.mobile-work-nav','#main'].map(s=>document.querySelector(s))`);
      await click((width===1440?'.cd-sidebar':'.mobile-work-nav')+' a[href*="/customer/enquiry/new"]');
      await attached('#purchase-enquiry','enquiry/new');
      assert.equal(await js('return new URLSearchParams(location.search).get("guided")'),'1');
      if(width===390){
        await js('window.quoteForm=document.querySelector("#purchase-enquiry")');
        await click('.mobile-toggle');
        await waitFor(()=>js('return document.querySelector(".cd-sidebar.open")?.getBoundingClientRect().left>=0'),'drawer opens on quote');
        await click('.cd-sidebar a.active');
        await waitFor(()=>js('return !document.querySelector(".cd-sidebar.open")'),'active quote closes drawer');
        assert.ok(await js('return window.quoteForm===document.querySelector("#purchase-enquiry")'));
      }
      await waitFor(()=>js('return document.querySelector(".quote-header-photo img")?.naturalWidth>0'),'planning illustration');
      assert.equal(await js('return document.querySelectorAll(".quote-jump").length'),3);
      assert.match(await js('return document.querySelector(".quote-overview p").textContent'),/Review who will receive/);
      await delay(360); // Capture the settled navigation and HeroUI ripple.
      await shot('quote-'+width);
      await checkShortcuts(width);
      await click('.quote-jump:first-child');
      await view('0');
      await delay(320);
      await click('.quote-product-picker .quote-expand');
      await waitFor(()=>js('return document.querySelector("[name=timeframe]").getBoundingClientRect().height > 0 && !document.querySelector(".quote-product-picker .quote-optional [inert]")'),'optional request fields');
      await type('[name=timeframe]','In June');
      await click('.quote-product-picker .quote-expand');
      assert.equal(await js('return new FormData(document.querySelector("#purchase-enquiry")).get("timeframe")'),'In June');
      await close();
      await click('.quote-jump:nth-child(2)');
      await view('1');
      await delay(340);
      assert.equal(await js('return document.querySelector("[name=timeframe]").value'),'In June');
      await click('.quote-next');
      await view('1');
      await type('[data-quote-location-field=state] input:not([type=hidden])','Kerala');
      await option('Kerala');
      await type('[data-quote-location-field=district] input:not([type=hidden])','Ernakulam');
      await option('Ernakulam');
      await waitFor(()=>js('return document.querySelector(".quote-jump:nth-child(2) strong").textContent==="Ernakulam, Kerala"'),'summary tracks district');
      await click('.quote-dialog-heading');
      await waitFor(()=>js('return !document.querySelector(".quote-location-popover")'),'district menu closed');
      await shot('location-'+width);
      await click('.quote-next');
      await view('2');
      await js(`const fetchReal=window.fetch;
        window.fetch=async(...args)=>{
          if(String(args[0]).includes('enquiry-matches')){
            window.fetch=fetchReal;
            await new Promise(resolve=>setTimeout(resolve,1000));
          }
          return fetchReal(...args);
        }`);
      await click('.quote-find');
      await view('pending');
      assert.ok(await js('return !!document.querySelector(".quote-searching")'));
      await delay(360);
      await shot('search-'+width);
      await view('ready');
      assert.ok(await js('return document.querySelector(".quote-no-match").textContent.includes("Ernakulam")'));
      assert.equal(await js('return document.querySelector("[data-operation=send]").textContent.trim()'),'Save privately');
      assert.ok(await js('const r=document.querySelector(".quote-confirm").getBoundingClientRect();return r.top>0&&r.bottom<=innerHeight'));
      await delay(400);
      await shot('review-'+width);
      await click('.quote-back');
      await view('1');
      assert.equal(await js('return document.querySelector("#purchase-enquiry").elements.district.value'),'Ernakulam');
      await close();
      await attached('#purchase-enquiry','enquiry/new');
      await click('.quote-history-link');
      await attached('[data-customer-enquiry-results]','enquiries');
      await click('.enquiry-create');
      await attached('#purchase-enquiry','enquiry/new');
      await click('.quote-quotes-link');
      await attached('[data-customer-quotation-results]','enquiries');
      await wd('POST','/back',{});
      await attached('#purchase-enquiry','enquiry/new');
      if(width===390){
        await click('.mobile-toggle');
        await waitFor(()=>js('return document.querySelector(".cd-sidebar.open")?.getBoundingClientRect().left>=0'),'drawer opens');
        await click('.cd-sidebar a[href*="/customer/enquiries"]');
        await attached('[data-customer-enquiry-results]','enquiries');
      }
    }
    // Distinguish a service failure from a successful search with zero matches.
    await go('/customer/enquiry/new?guided=1&state=Kerala&district=Ernakulam');
    await waitFor(()=>js('return !!document.querySelector(".quote-start")'),'new request');
    await click('.quote-start');
    await view('2');
    await delay(350);
    await js(`const original=window.fetch;
      window.fetch=(...args)=>{
        if(!String(args[0]).includes('enquiry-matches'))return original(...args);
        window.fetch=original;
        return Promise.reject(new Error("Simulated outage"));
      }`);
    await click('.quote-find');
    await view('error');
    assert.equal(await js('return !!document.querySelector(".quote-confirm")'),false);
    await click('.quote-find');
    await view('ready');
    await click('.quote-confirm');
    await waitFor(()=>js('return !document.querySelector(".quote-dialog") && !!document.querySelector(".purchase-detail-grid")'),'saved private request',5000);
    assert.equal((await app.db.query('SELECT id FROM customer_enquiries')).rowCount,1);
    assert.equal((await app.db.query('SELECT enquiry_id FROM enquiry_recipients')).rowCount,0);

    // A second pass covers a matching company in the isolated test database.
    const owner=app.client();
    await owner.register('quote-company');
    const company=await owner.createCompany('quote-company');
    await app.db.query("UPDATE company_branding SET description='[TEST] Solar installation',public_email='fixture@example.invalid' WHERE company_id=$1",[company]);
    await app.db.query("UPDATE companies SET marketplace_status='approved',storefront_published=true WHERE id=$1",[company]);
    await app.db.query("INSERT INTO company_reviews(company_id,actor_user_id,kind,previous_state,new_state,reason,revision) VALUES($1,$2,'marketplace','pending','approved','[TEST] isolated fixture approval',1)",[company,owner.user.id]);
    await app.db.query("INSERT INTO company_service_areas(id,company_id,scope,label,state,district,pin,state_key,district_key) VALUES(gen_random_uuid(),$1,'district','[TEST] District','Kerala','Ernakulam','','kerala','ernakulam')",[company]);
    for(const width of [390,1440]){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height:870,deviceScaleFactor:1,mobile:width<768}});
      await go('/customer/enquiry/new?guided=1&state=Kerala&district=Ernakulam');
      await waitFor(()=>js('return document.querySelector(".quote-jump:nth-child(2) strong")?.textContent==="Ernakulam, Kerala"'),'prefilled location');
      await click('.quote-start');
      await view('2');
      await delay(330);
      await click('.quote-find');
      await view('ready');
      await waitFor(()=>js('return !!document.querySelector(".quote-company-card")'),'eligible company',5000);
      assert.equal(await js('return document.querySelector("[data-operation=send]").disabled'),true);
      await click('.quote-company-card .purchase-recipient');
      await waitFor(()=>js('return document.querySelector(".quote-jump:nth-child(3) strong").textContent.includes("quote-company")'),'selected company',3000);
      assert.equal(await js('return document.querySelector("[data-operation=send]").disabled'),false);
      await click('[data-quote-view=map]');
      await click('[data-quote-view=list]');
      assert.equal(await js('return document.querySelector("[name=recipient]").checked'),true);
      assert.equal(await js('return document.documentElement.scrollWidth<=innerWidth+1'),true);
      assert.ok(await js('const r=document.querySelector(".quote-confirm").getBoundingClientRect();return r.top>0&&r.bottom<=innerHeight'));
      await delay(400);
      await shot('selected-'+width);
      await click('.quote-company-card .purchase-recipient');
      await waitFor(()=>js('return document.querySelector("[data-operation=send]").disabled'),'deselection disables send',3000);
      await click('.quote-company-card .purchase-recipient');
      if(width===1440){
        await click('.quote-confirm');
        await waitFor(()=>js('return !document.querySelector(".quote-dialog") && !!document.querySelector(".purchase-detail-grid")'),'sent request',5000);
        assert.deepEqual((await app.db.query('SELECT company_id FROM enquiry_recipients')).rows,[{company_id:company}]);
        continue;
      }
      await close();
      await click('.quote-jump:nth-child(2)');
      await view('1');
      await delay(350);
      await type('[data-quote-location-field=district] input:not([type=hidden])','x');
      await waitFor(()=>js('return !document.querySelector(".quote-company-card") && document.querySelector("[data-operation=send]").disabled'),'changing district clears recipients',3000);
    }
    const {rows:[product]}=await app.db.query(`INSERT INTO catalogue_products
      (id,category_id,name,unit,schema_revision,created_by,published_by,published_at,status,public_visible)
      VALUES(gen_random_uuid(),'10000000-0000-4000-8000-000000000001','[TEST] Panel','panel',1,$1,$1,now(),'published',true)
      RETURNING id`,[customer.user.id]);
    await go('/search?search=Panel');
    await waitFor(()=>js('return !!document.querySelector(".sm-product-actions a.secondary")'),'product quotation link');
    await js(`window.frameNodes=['.cd-header','.cd-sidebar','.mobile-work-nav','#main'].map(s=>document.querySelector(s))`);
    await click('.sm-product-actions a.secondary');
    await attached('#purchase-enquiry','enquiry/new');
    assert.equal(await js('return document.querySelector("#purchase-enquiry").elements.productId.value'),product.id);
    await waitFor(()=>js('return document.querySelector(".quote-jump strong")?.textContent==="[TEST] Panel"'),'summary tracks linked panel');
    for(const [width,height] of [[1920,1080],[1280,720],[1024,870],[768,870],[320,870]]){
      await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height,deviceScaleFactor:1,mobile:width<768}});
      await waitFor(()=>js('return innerWidth===arguments[0]',width),'resize');
      await delay(250);
      await shot('quote-'+width);
      await checkShortcuts(width);
      assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll(".quote-step,.quote-header,.quote-overview,.quote-shortcuts a")].every(el=>el.scrollWidth<=el.clientWidth+1)'),'quotation fits '+width);
    }
    await click('.quote-jump:first-child');
    await view('0');
    await delay(300);
    await click('.quote-help-card');
    await waitFor(()=>js('return document.querySelector(".quote-jump strong").textContent==="Help me choose a solar solution"'),'summary tracks help option');
  }catch(error){await shot('failure');throw error;}
});
