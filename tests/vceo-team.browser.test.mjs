import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';

test('chat lets a founder plan a member and later create a pending employee with separate approval',{
  skip:!process.env.TEST_DATABASE_URL || process.env.VCEO_CHAT_BROWSER!=='1',timeout:75000
},async t=>{
  const webPort=await freePort();
  const app=await isolatedApp(t,{origin:'http://127.0.0.1:'+webPort,existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  process.env.SIA_SETUP_CHAT_ENABLED='false';
  const {as,go,js,click,shot,type,option}=await workspaceBrowser(t,{
    webPort,api:await app.start(),artifactDirectory:'.verification/chat-team'
  });
  const send=async text=>{
    await type('.vc-compose textarea',text);
    await click('.vc-send[data-ready=true] button');
    await waitFor(()=>js("return !!document.querySelector('.vc-log article:last-child.workspace .vc-review')"),text);
  };
  const founder=app.client();
  await founder.register('chat-team-founder');
  await app.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1',[founder.user.id]);
  const draft={flowVersion:3,step:1,fields:{name:'Draft business',businessPreset:'installer',emergencyContact:'9123456789',
    address:'Sample Street, Kochi',state:'Kerala',district:'Ernakulam',pin:'682001',listingDescription:'Solar installation and maintenance.',
    serviceAreas:'Kochi'},listingServices:['maintenance'],products:['inverters'],team:[]};
  assert.equal((await founder.request('/auth/setup-draft','PUT',{revision:null,draft})).status,200);
  await as(founder);
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions')"),'founder chat');
  await send('what id current acount setup status');
  assert.deepEqual(await js("return [...document.querySelector('.vc-log article:last-child .vc-setup-row').children].map(node=>node.textContent)"),
    ['Draft business','2 / 6']);
  await send('okay now  add the team memeber');
  await click('.vc-log article:last-child .vc-review');
  await waitFor(()=>js("return !!document.querySelector('.vc-owner-dialog input[name=name]')"),'planned member review');
  await type('.vc-owner-dialog input[name=name]','Sonia');
  await click('.vc-owner-dialog button[aria-haspopup=listbox]');
  await option('Sales executive');
  await shot('planned-member');
  assert.deepEqual((await founder.request('/auth/setup-draft')).data.draft,draft);
  await click('.vc-owner-dialog .vc-owner-confirm');
  await waitFor(()=>js("return document.querySelector('.vc-owner-receipt')?.textContent.includes('Sonia')"),'private team plan saved');
  const saved=(await founder.request('/auth/setup-draft')).data.draft;
  assert.equal(saved.step,1);
  assert.deepEqual(saved.team,[{role:'sales_executive',count:1,names:['Sonia']}]);
  await send('Add team member');
  assert.match(await js("return document.querySelector('.vc-log article:last-child .vc-review').textContent"),/Add to team plan/);

  await go('/distributor/setup');
  const step=number=>waitFor(()=>js("return document.querySelector('[data-company-registration]')?.dataset.companyRegistration===arguments[0]",String(number)),'registration step '+number);
  const next=async number=>{await click('.cr-actions button[type=submit]');await step(number);};
  await step(1);
  await next(2);
  await next(3);
  await next(4);
  assert.match(await js("return document.querySelector('.cr-fields').textContent"),/Sonia/);
  await next(5);
  assert.match(await js("return document.querySelector('.cr-review').textContent"),/Sales executive × 1 · Sonia/);
  await click('.cr-fields label');
  await next('complete');
  await founder.session();
  const company=founder.company.id;
  await app.db.query("UPDATE companies SET lifecycle='active' WHERE id=$1",[company]);
  await app.db.query('DELETE FROM company_os_enrolment WHERE company_id=$1',[company]);
  await founder.session();
  await as(founder);
  await go('/distributor/vceo');
  await waitFor(()=>js("return !!document.querySelector('.vc-suggestions')"),'owner chat');
  await send('Add team member');
  await click('.vc-log article:last-child .vc-review');
  await click('.vc-owner-dialog button[aria-haspopup=listbox]');
  await option('Sales & Marketing');
  await click('.vc-owner-dialog .vc-owner-confirm');
  const directory=async()=>(await founder.request('/companies/current/team/directory')).data;
  await waitFor(()=>js("return !!document.querySelector('.vc-owner-dialog input[role=combobox]')"),'name suggestions');
  assert.deepEqual((await directory()).employees,[]);
  await click('.vc-owner-dialog input[role=combobox]');
  await type('.vc-owner-dialog input[role=combobox]','Son');
  await waitFor(()=>js(`return [...document.querySelectorAll('[role=option]')].some(node=>node.textContent.includes('Sonia'))`),'planned name');
  await click('[role=option]');
  await waitFor(()=>js("return document.querySelector('.vc-owner-dialog input[role=combobox]').value==='Sonia'"),'planned name selected');
  await type('.vc-owner-dialog input[name=email]','sonia@example.invalid');
  await type('.vc-owner-dialog input[name=phone]','9876543210');
  await click('.vc-owner-dialog button[data-slot=trigger][aria-haspopup=listbox]');
  await option('Sales & Marketing · Sales Executive · sales');
  await shot('employee');
  await click('.vc-owner-dialog .vc-owner-confirm');
  await waitFor(()=>js("return document.querySelector('.vc-owner-receipt')?.textContent.includes('Employee created')"),'profile created');
  const result=await directory();
  assert.deepEqual(result.employees.map(e=>[e.name,e.status]),[['Sonia','pending']]);
  assert.deepEqual(result.invitations,[]);
});
