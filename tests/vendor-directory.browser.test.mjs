import assert from 'node:assert/strict';
import test from 'node:test';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Company directory distinguishes an empty directory, filters and location searches',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VENDOR_DIRECTORY_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort();
  const origin='http://127.0.0.1:'+webPort;
  const app=await isolatedApp(t,{origin,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {go,click,as,js,wd,shot}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/vendor-directory'
  });
  const customer=app.client(),owner=app.client();
  await customer.register('directory-customer','customer');
  await owner.register('directory-business');
  const company=await owner.createCompany('directory-company');
  const cdp=(cmd,params)=>wd('POST','/goog/cdp/execute',{cmd,params});
  async function empty(title){
    await waitFor(()=>js(`return document.querySelector('.cd-company-empty h3')?.textContent===arguments[0]
      && document.querySelector('.cd-company-empty img')?.naturalWidth>0
      && document.documentElement.scrollWidth<=innerWidth+1`,title),title,6000);
  }
  try {
    await as(customer);
    await go('/vendors');
    await empty('No solar companies listed yet');
    await shot('empty-desktop');
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await empty('No solar companies listed yet');
    await shot('empty-mobile');
    await cdp('Browser.setPermission',{origin,permission:{name:'geolocation'},setting:'denied'});
    await click('[data-find-nearby]');
    await waitFor(()=>js('return document.querySelector("[data-nearby-status]").textContent.includes("Allow location access")'),'permission message');
    await cdp('Browser.setPermission',{origin,permission:{name:'geolocation'},setting:'granted'});
    await cdp('Emulation.setGeolocationOverride',{latitude:9.94,longitude:76.26,accuracy:10});
    await click('[data-find-nearby]');
    await empty('No companies found near your location');
    assert.ok(await js(`return document.querySelector('.cd-company-empty button').getBoundingClientRect().bottom<innerHeight-70`));
    await shot('nearby-mobile');
    await click('.cd-company-empty button');
    await empty('No solar companies listed yet');
    await cdp('Emulation.setGeolocationOverride',{latitude:51.507,longitude:-0.128,accuracy:10});
    // Start a new document to avoid reusing the browser's cached Kochi position.
    await go('/vendors');
    await empty('No solar companies listed yet');
    await click('[data-find-nearby]');
    await empty('Nearby search is available in India.');
    await go('/vendors?state=Kerala');
    await empty('No companies found in this area');
    await go('/vendors?search=unmatched');
    await empty('No companies found');
    await app.db.query("UPDATE company_branding SET description='[TEST] Solar company',public_email='directory@example.invalid' WHERE company_id=$1",[company]);
    await app.db.query("UPDATE companies SET marketplace_status='approved',storefront_published=true WHERE id=$1",[company]);
    await app.db.query(`INSERT INTO company_reviews(company_id,actor_user_id,kind,previous_state,new_state,reason,revision)
      VALUES($1,$2,'marketplace','pending','approved','[TEST] isolated fixture approval',1)`,[company,owner.user.id]);
    await click('.cd-company-empty button');
    await waitFor(()=>js(`return document.querySelectorAll('.cd-company-card').length===1 &&
      !document.querySelector('.cd-company-empty') && !location.search`),'show the one published company',5000);
  }catch(error){await shot('failure');throw error;}
});
