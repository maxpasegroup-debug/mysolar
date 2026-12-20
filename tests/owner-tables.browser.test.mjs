import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('Owner table fits each viewport and saves status, edits and confirmed deletions',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:120000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  const {as,go,js,wd,click,shot,type,find,press,elemKey}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/owner-tables'
  });
  const owner=app.client();
  await owner.register('table-owner');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[owner.user.id]);
  await as(owner);
  await go('/distributor/crm');
  await find('.record-table');
  const size=async(width,height=850)=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
      width,height,deviceScaleFactor:1,mobile:width<760
    }});
    await waitFor(()=>js(`
      const area=document.querySelector('.precompany-dashboard');
      return innerWidth===arguments[0] && area.scrollWidth<=area.clientWidth &&
        Array.from(area.querySelectorAll('a')).every(link=>link.scrollWidth<=link.clientWidth+1);
    `,width),'overview fits '+width);
    await new Promise(resolve=>setTimeout(resolve,700));
  };
  async function checkTable(width) {
    await size(width);
    await js("document.querySelector('.overview-records').scrollIntoView({block:'center',behavior:'instant'})");
    await shot('followups-'+width);
    assert.deepEqual(await js(`
      return Array.from(document.querySelectorAll('.overview-records,.record-grid,.overview-list,.record-pages,.record-table,.record-table tr,.record-table td'))
        .filter(el=>el.scrollWidth>el.getBoundingClientRect().width+1 || el.scrollHeight>el.getBoundingClientRect().height+1 || el.getBoundingClientRect().width>innerWidth || el.matches('table')&&el.getBoundingClientRect().height>innerHeight)
        .map(el=>[el.className.slice(-45),el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight]).slice(0,4);
    `),[],'table fits at '+width);
  }
  for(const width of [320,390,768,940,1024,1440]) await checkTable(width);
  await go('/distributor/customers');
  await waitFor(()=>js(`return !!document.querySelector('.overview-plot .apexcharts-svg')
    && !!document.querySelector('.record-table') && !document.querySelector('.dash-plot-loader')`),'customer chart and rows');
  const ref='CUS-1180';
  async function choose(label) {
    const item=await waitFor(()=>js(`return [...document.querySelectorAll('[role=menuitem]')].find(el=>el.textContent.trim()===arguments[0])`,label),label);
    await wd('POST','/element/'+item[elemKey]+'/click',{});
  }
  const original=(await owner.request('/auth/business-preview?menu=customers')).data.records.at(-1).status;
  const next=original==='New'?'Active':'New';
  const statusButton='[aria-label^="Change status for '+ref+'"]';
  await js("document.querySelector(arguments[0]).scrollIntoView({block:'center',behavior:'instant'})",statusButton);
  await waitFor(()=>js(`return document.querySelector('.record-grid').getAnimations({subtree:true})
    .every(a=>a.playState!=='running')`),'record transition complete');
  await click(statusButton);
  await shot('customer-status');
  await choose(next);
  await waitFor(()=>js("return document.querySelector('.record-table .overview-badge').textContent===arguments[0]",next),'status saved');
  const actions='[aria-label="Actions for '+ref+'"]';
  await click(actions);
  await choose('Edit record');
  await type('#record-editor input[name="title"]',' Revised');
  await shot('edit');
  await press('Save changes','[role=dialog] ');
  await waitFor(()=>js("return document.querySelector('.record-title').textContent.includes('Revised') && !document.querySelector('[role=dialog]')"),'edit saved');
  await go('/distributor/customers');
  await click('[data-demo-ref="'+ref+'"]');
  await find('[role=dialog]');
  assert.match(await js("return document.querySelector('[role=dialog]').innerText"),/Revised/);
  assert.equal(await js("return document.querySelector('.record-table .overview-badge').textContent"),next);
  await press('Done','[role=dialog] ');
  await click(actions);
  await choose('Delete record');
  await press('Cancel','[role=dialog] ');
  await click(actions);
  await choose('Delete record');
  await press('Delete','[role=dialog] ');
  await waitFor(()=>js("return document.querySelector('.overview-page').textContent.includes('of 179') && !document.querySelector('[data-demo-ref=CUS-1180]')"),'delete saved');

  await go('/distributor/quotations');
  await find('.record-amount-col');
  await size(320);
  await js("document.querySelector('.overview-records').scrollIntoView({behavior:'instant',block:'center'})");
  assert.ok(await js("return [...document.querySelectorAll('.record-table td')].every(el=>el.scrollWidth<=el.clientWidth+1)"));
  await shot('quotations-320');
  await size(1440);
  await owner.createCompany('table-import');
  await go('/distributor/import');
  await find('input[type=file]');
  const csv=['name,email',...Array.from({length:21},(_,i)=>'Customer '+i+',table'+i+'@example.invalid')].join('\n');
  await js(`
    const transfer=new DataTransfer();
    transfer.items.add(new File([arguments[0]],'contacts.csv',{type:'text/csv'}));
    document.querySelector('input[type=file]').files=transfer.files;
  `,csv);
  await press('Review import');
  await find('table[aria-label="Import preview rows"]');
  await click('.screen-table .record-pages [aria-label="next page button"]');
  assert.match(await js("return document.querySelector('.screen-table tbody').textContent"),/Customer 10/);
  await find('[data-release="imports/confirm"]');
  await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{
    width:320,height:850,deviceScaleFactor:1,mobile:true
  }});
  await waitFor(()=>js("return document.querySelectorAll('.screen-table tbody tr').length===4"),'narrow import rows');
  assert.ok(await js("return document.documentElement.scrollWidth<=innerWidth && document.querySelector('.screen-table').scrollWidth<=document.querySelector('.screen-table').clientWidth"));
  assert.equal(await js("return getComputedStyle(document.querySelector('.screen-table td'),'::before').opacity"),'1');
  await shot('import-320');
});
