import test from 'node:test';
import assert from 'node:assert/strict';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {mockSignupMail,verifiedRegister} from './helpers/identity.mjs';
import nodemailer from 'nodemailer';
import {randomUUID} from 'node:crypto';

test('private demo in production Next on desktop and mobile',{
  skip:!process.env.TEST_DATABASE_URL||process.env.PRIVATE_DEMO_BROWSER!=='1',timeout:90000
},async t=>{
  const webPort=await freePort(),origin='http://127.0.0.1:'+webPort;
  const env=await isolatedApp(t,{origin});
  await env.applyMigrations(env.db);
  const email='private-preview@example.invalid',password='Demo!7'+randomUUID();
  process.env.PRIVATE_DEMO_EMAIL=email;
  const mail=mockSignupMail(t,nodemailer);
  const api=await env.start();
  const user=env.client();
  const signup=await verifiedRegister(user,{name:'Sample account',companyName:'Sample Solar',email,password,accountType:'business'},env.db,mail);
  assert.equal(signup.status,201,JSON.stringify(signup.data));
  assert.equal((await user.session()).data.privateDemo,true);
  assert.equal((await user.request('/auth/logout','POST',{})).status,200);
  const {as,go,click,find,js,wd,press,type,option,shot,elemKey}=await workspaceBrowser(t,{api,webPort,artifactDirectory:'.verification/private-demo'});
  const home = view => find('[data-demo-view="'+view+'"] [data-demo-home]');
  async function selectRole(label,view) {
    await click('.pd-role-select button');
    await option(label);
    await home(view);
  }
  async function openSection(id,reference) {
    const item = await waitFor(()=>js(`return [...document.querySelectorAll('[data-demo-section="'+arguments[0]+'"]')].find(el=>{
      if (!el.getClientRects().length || !el.checkVisibility()) return false;
      el.scrollIntoView({block:'nearest',behavior:'instant'});
      const r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    })`,id),id+' navigation');
    await wd('POST','/element/'+item[elemKey]+'/click',{});
    await find('[data-demo-ref="'+reference+'"]');
  }
  async function access() {
    // Use the browser's authenticated session and extract just the role and permissions.
    return wd('POST','/execute/async',{script:`const done=arguments[0];
      fetch('/api/auth/session').then(r=>r.json()).then(s=>done({
        user:s.user.id, type:s.user.accountType, demo:s.privateDemo===true,
        company:s.activeCompany?.id || null, platform:s.platformPermissions, permissions:s.permissions
      })).catch(()=>done(null));`,args:[]});
  }
  try {
    await go('/distributor/login');
    await type('#account-login [name=email]',email);
    await type('#account-login [name=password]',password);
    await click('#account-login button[type=submit]');
    await home('owner');
    const initialAccess = await access();
    assert.equal(initialAccess.demo,true);
    assert.equal(initialAccess.type,'business');
    assert.equal(initialAccess.company,null);
    assert.deepEqual(initialAccess.platform,[]);
    assert.doesNotMatch(await js('return document.querySelector(".private-demo").innerText'),/sample data/i);
    assert.equal(await js('return document.querySelectorAll("[data-demo-home] [data-demo-ref]").length'),5);
    await find('[data-demo-home] [data-demo-ref="LED-1001"]');
    const beside = await js(`const sidebar = document.querySelector('.private-demo aside');
      const main = document.querySelector('[data-demo-home]');
      return sidebar.getBoundingClientRect().width>100 && sidebar.getBoundingClientRect().right<=main.getBoundingClientRect().left+1;`);
    assert.ok(beside,'Desktop navigation sits alongside the workspace');
    await shot('owner-home');
    await selectRole('Customer','customer');
    await find('[data-demo-home] [data-demo-ref="ENQ-1001"]');
    await shot('customer-home');
    await openSection('enquiries','ENQ-1001');
    await click('.pd-stats button');
    await waitFor(()=>js('return document.querySelector(".pd-stats button").getAttribute("aria-pressed")==="true"'),'filter selected');
    await click('.pd-stats button');
    await click('.record-pages [role=button][aria-label*="2"]');
    await find('[data-demo-ref="ENQ-1009"]');
    for(const [section,ref] of [['quotations','QTN'],['orders','ORD'],['projects','PRJ'],['invoices','INV'],['service','SRV'],['notifications','MSG']]){
      await openSection(section,ref+'-1001');
    }
    await selectRole('Business owner','owner');
    await openSection('invoices','INV-1001');
    await type('input[aria-label="Search records"]','INV-1042');
    await click('[data-demo-ref="INV-1042"]');
    await find('[role=dialog]');
    assert.match(await js('return document.querySelector("[role=dialog]").innerText'),/INV-1042/);
    await press('Done');
    await selectRole('Platform admin','admin');
    await find('[data-demo-home] [data-demo-ref="ORG-1001"]');
    assert.deepEqual(await access(),initialAccess,'Previewing the admin workspace preserves the signed-in role and grants');
    await openSection('products','PRD-1001');
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await waitFor(()=>js('return window.innerWidth===390'),'mobile layout');
    await shot('admin-mobile');
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth'));
    await click('[aria-label="Open navigation"]');
    await openSection('companies','ORG-1001');
    await waitFor(()=>js('return document.querySelector(arguments[0])?.getAttribute("aria-expanded")==="false"','[aria-label="Open navigation"]'),'mobile drawer closed after selecting a section');
    await shot('admin-companies-mobile');
    assert.ok(await js('return document.documentElement.scrollWidth<=innerWidth'));
    await selectRole('Customer','customer');
    await shot('customer-mobile');
    await go('/platform');
    await home('owner');
    assert.equal(await js('return location.pathname'),'/distributor/dashboard');
    assert.deepEqual(await access(),initialAccess);
    await press('Sign out');
    await find('#account-login [name=email]');

    // Reproduce an existing Business login that still needs to verify its address.
    await env.db.query('UPDATE users SET email_verified_at=NULL WHERE email=$1',[email]);
    await type('#account-login [name=email]',email);
    await type('#account-login [name=password]',password);
    await click('#account-login button[type=submit]');
    await press('Send verification email');
    const {mailTick}=await import('../server/mail-queue.js');
    const verification=await waitFor(async()=>{
      await mailTick();
      return mail.find(message=>message.text.includes('verification='));
    },'test verification email');
    const link=new URL(verification.text.match(/https?:\/\/[^\s]+verification=[\w-]+/)[0]);
    assert.equal(link.origin,origin);
    await go(link.pathname+link.search+link.hash);
    await press('Confirm email');
    await home('owner');

    // A regular company owner can leave the preview and keep the same workspace.
    const owner = env.client();
    await owner.register('ordinary-preview-owner');
    await env.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
    const companyId = await owner.createCompany('browser-preview-company');
    await as(owner);
    await go('/workspace/account-security');
    const beforePreview = await access();
    assert.equal(beforePreview.company,companyId);
    assert.ok(beforePreview.permissions.length > 0);
    assert.deepEqual(beforePreview.platform,[]);
    assert.equal(beforePreview.demo,false);
    await click('a[href*="/account/preview"]');
    await home('owner');
    await selectRole('Platform admin','admin');
    assert.deepEqual(await access(),beforePreview);
    await click('[aria-label="Return to workspace"]');
    await waitFor(()=>js('return location.pathname==="/distributor/dashboard" && !document.querySelector(".private-demo")'),'return to owner dashboard');
    assert.deepEqual(await access(),beforePreview);
  } catch(error) {
    await shot('failure');
    t.diagnostic(await js('return location.pathname+" "+document.body.innerText.slice(0,300)'));
    throw error;
  }
});
