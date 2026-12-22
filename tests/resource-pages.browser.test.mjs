import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {publicResources} from '../shared/public-resources.js';
import {publicCatalogue} from '../server/legal/catalogue.js';

test('public resources retain their content, navigation and account boundaries', {
  skip:!process.env.TEST_DATABASE_URL || process.env.RESOURCE_BROWSER !== '1', timeout:120000,
}, async t => {
  const webPort = await freePort();
  const app = await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort});
  await app.applyMigrations(app.db);
  const {go,as,js,wd,find,click,type,shot} = await workspaceBrowser(t, {
    webPort,api:await app.start(),artifactDirectory:'.verification/resources'
  });
  const customer = app.client();
  await customer.register('resource-user','customer');
  const resize = width => wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
    width,height:width<800?840:960,deviceScaleFactor:1,mobile:width<800,
  }});
  const fits = async label => {
    const overflow = await js('return document.documentElement.scrollWidth-innerWidth');
    assert.ok(overflow <= 1,label+' overflowed by '+overflow+'px');
  };
  try {
    await go('/catalogue');
    await find('.mp-empty');
    await app.db.query(`INSERT INTO catalogue_products(id,category_id,name,unit,schema_revision,created_by,published_by,published_at,status,public_visible)
      SELECT gen_random_uuid(),id,'[TEST] '||name,'unit',1,$1,$1,now(),'published',true
      FROM catalogue_categories WHERE slug IN ('solar-panels','inverters','batteries','mounting')`,[customer.user.id]);
    for (const width of [1440,390,320,768]) {
      await resize(width);
      for (const [path] of publicResources) {
        await go(path);
        await find('main h1');
        if (path === '/legal') await find('#legal-centre a[href*="customer/login"]');
        if (path === '/catalogue') await find('.mp-listing-title');
        await waitFor(()=>js("return document.fonts.status==='loaded'"),'local fonts');
        await delay(420);
        if (width !== 320) await shot(path.slice(1)+'-'+width);
        await fits(path+' at '+width);
        assert.deepEqual(await js('return [...document.querySelectorAll("footer nav a")].map(a=>[a.pathname,a.textContent.trim()])'),publicResources);
        if (width !== 1440) continue;
        const catalogue = publicCatalogue();
        const policy = catalogue.documents.find(d=>d.path === path);
        if (policy) {
          const text = await js('return document.querySelector("main").textContent');
          for (const [heading,copy] of policy.sections) assert.ok(text.includes(heading) && text.includes(copy));
          assert.ok(text.includes(policy.digest));
          await click('.resource-toc a:last-child');
          assert.equal(await js('return location.hash'),'#section-'+policy.sections.length);
        }
        if (path === '/legal') {
          assert.deepEqual(await js('return [...document.querySelectorAll(".resource-policies a")].map(a=>a.pathname+a.search)'),
            catalogue.documents.map(d=>d.path+'?digest='+d.digest));
        }
        if (path === '/support') {
          assert.equal(await js('return document.querySelector("main a[target=_blank]").hostname'),'wa.me');
        }
      }
    }
    await type('.mp-catalogue-search input','nonexistent-item');
    await click('.mp-catalogue-search button[type=submit]');
    await find('.mp-empty a[href="/catalogue"]');
    await waitFor(()=>js('return document.querySelector(".mp-empty a")?.getBoundingClientRect().width>0'),'visible clear link');
    await shot('no-results');
    await click('.mp-empty a');
    await find('.mp-listing-title');
    await app.db.query(`INSERT INTO catalogue_products(id,category_id,name,unit,schema_revision,created_by,published_by,published_at,status,public_visible)
      SELECT gen_random_uuid(),'10000000-0000-4000-8000-000000000001','[TEST] Array '||i,'unit',1,$1,$1,now(),'published',true FROM generate_series(1,21) i`,[customer.user.id]);
    await go('/catalogue?search=Array');
    await waitFor(()=>js('return document.querySelector(".mp-navigation a")?.getBoundingClientRect().width>0'),'visible next page');
    await click('.mp-navigation a');
    await waitFor(()=>js('return document.querySelector(".mp-navigation")?.innerText.includes("Page 2 of 2")'),'second catalogue page');
    assert.equal(await js('return new URLSearchParams(location.search).get("search")'),'Array');
    for (const d of publicCatalogue().documents) {
      await go(d.path+'?digest='+d.digest);
      const content = await js('return document.querySelector("main").textContent');
      assert.ok(content.includes(d.title) && content.includes(d.digest));
      for (const [heading,copy] of d.sections) assert.ok(content.includes(heading) && content.includes(copy));
      await fits(d.title);
    }
    await as(customer);
    await go('/legal#preferences');
    await find('#legal-marketing');
    assert.equal(await js('return document.querySelector("#legal-marketing input").checked'),false);
    assert.equal(await js('return !!document.querySelector("#legal-accept")'),false);
    for (const width of [1440,390,320]) {
      await resize(width);
      await js('document.querySelector("#legal-grievance").scrollIntoView({block:"center",behavior:"instant"})');
      await delay(200);
      await shot('account-'+width);
      await fits('preferences at '+width);
    }
    await click('#legal-grievance [data-slot=trigger]');
    await delay(260);
    await shot('category-options');
    const privacy = await find('[role=option][data-key=privacy]');
    await wd('POST','/element/'+privacy+'/click',{});
    await type('#legal-grievance textarea','[TEST] Public resource test');
    await click('#legal-grievance button[type=submit]');
    await waitFor(()=>js('return document.getElementById("legal-feedback").textContent.includes("Reference:")'),'test grievance');
    const own = (await customer.request('/legal/me')).data;
    assert.equal(own.grievances[0].metadata.category,'privacy');
    assert.equal(own.marketingEmail,false);
  } finally {
    await wd('DELETE','').catch(()=>{});
  }
});
