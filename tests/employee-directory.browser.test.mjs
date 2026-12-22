// Run with the production client build, Chromium and its matching driver.
import test from 'node:test';
import assert from 'node:assert/strict';
import {freePort,waitFor,workspaceBrowser} from './helpers/workspace-browser.mjs';
import {randomBytes} from 'node:crypto';
import nodemailer from 'nodemailer';
import {mockSignupMail, verifiedRegister} from './helpers/identity.mjs';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('owner manages a real employee in the production Next client on desktop and mobile',{
  skip:!process.env.TEST_DATABASE_URL||process.env.TEAM_BROWSER!=='1',timeout:110000
},async t=>{
  const webPort=await freePort(),origin='http://127.0.0.1:'+webPort;
  const env=await isolatedApp(t,{existingCompanyPolicy:true,origin});
  await env.applyMigrations(env.db);const mail=mockSignupMail(t,nodemailer);const api=await env.start();
  const owner=env.client();await owner.register('employee-browser-owner');
  await owner.createCompany('employee-browser-co');
  for(const templateCode of ['sales','financing']){
    const activation=await owner.request('/companies/current/team/departments','POST',{templateCode});
    assert.ok([200,201].includes(activation.status),JSON.stringify(activation.data));
  }
  const {as,wd,js,find,click,type,press,option,shot,go,elemKey}=await workspaceBrowser(t,{api,webPort,artifactDirectory:'.verification/employee-team'});
  await as(owner);
  await t.test('the retired workspace chooser leads to Home with a working company menu',async()=>{
    await go('/workspace/companies');
    await waitFor(()=>js("return location.pathname==='/distributor/dashboard' && !!document.querySelector('[data-home-company-trigger]')"),'company chooser redirected to Home');
    await click('[data-home-company-trigger]');await find('[role="menuitemradio"],[role="menuitem"]');
    assert.match(await js('return document.body.innerText'),/Register another company/);
  });
  await t.test('Team Management overview renders real totals and can start the five-step form',async()=>{
    await go('/distributor/team');
    await waitFor(()=>js('return document.body.innerText.toLowerCase().includes("total employees")'),'team overview');
    await shot('owner-overview-desktop');
    await press('Add employee');await find('[data-team-step="1"]');
  });
  await t.test('searchable designation options follow the selected department; a reviewed employee is saved',async()=>{
    await type('input[aria-label="Full name"]','Browser Employee');
    await type('input[aria-label="Mobile number"]','+12025550191');
    await type('input[aria-label="Email address"]','browser-employee@example.invalid');
    await press('Continue');await find('[data-team-step="2"]');
    await click('input[aria-label="Department"]');await option('Sales & Marketing');
    await click('input[aria-label="Designation"]');await find('[role="option"]');
    const choices=await js('return Array.from(document.querySelectorAll(\'[role="option"]\'),e=>e.textContent)');
    assert.ok(choices.includes('Sales Executive'));assert.ok(!choices.includes('Loan Coordination Officer (LCO)'));
    await option('Sales Executive');
    for(const step of [3,4,5]){await press('Continue');await find('[data-team-step="'+step+'"]');}
    assert.match(await js('return document.querySelector("[data-team-step]").innerText'),/Browser Employee/);
    await press('Create employee','[data-team-step] ');await waitFor(async()=>{
      const res=await owner.request('/companies/current/team/directory');
      return res.data.employees?.some(e=>e.name==='Browser Employee'&&e.employeeId&&e.status==='pending');
    },'persisted employee');
  });
  await t.test('saved employee remains visible on a narrow viewport after refresh, with no page overflow',async()=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await go('/distributor/team?view=employees');
    const loaded=()=>js('return document.body.innerText.includes("Browser Employee")');
    await waitFor(loaded,'mobile employee list');
    await wd('POST','/refresh',{});await waitFor(loaded,'employee after refresh');
    assert.ok(await js('return document.documentElement.scrollWidth <= innerWidth + 1'));
    assert.equal(await js("return getComputedStyle(document.querySelector('.tm-table td:nth-child(2)'), '::before').opacity"),'1');
    await shot('employees-mobile');
    await go('/distributor/team?view=tree');await waitFor(loaded,'mobile organization tree');await shot('organization-tree-mobile');
  });
  await t.test('an invited employee signs in, opens assigned work and is refused direct navigation to team administration',async()=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.clearDeviceMetricsOverride',params:{}});
    const directory=(await owner.request('/companies/current/team/directory')).data;
    const employee=directory.employees.find(row=>row.email==='browser-employee@example.invalid');
    const grant=await owner.request('/companies/current/team/employees/'+employee.id,'PATCH',{permissions:['tasks.own'],revision:employee.revision});
    assert.equal(grant.status,200,grant.data.error?.message);
    const invite=await owner.request('/companies/current/team/employees/'+employee.id+'/invite','POST',{delivery:'share'});
    assert.equal(invite.status,200,invite.data.error?.message);
    const token=new URLSearchParams(new URL(invite.data.shareUrl).hash.split('?')[1]).get('token');
    const staff=env.client(), password=randomBytes(24).toString('hex')+'A1!';
    await staff.session();
    const activation=await verifiedRegister(staff,{name:employee.name,email:employee.email,password,accountType:'business',invitationToken:token},env.db,mail);
    assert.equal(activation.status,201,activation.data.error?.message);
    await staff.session();
    if(!staff.user){await staff.request('/auth/login','POST',{email:employee.email,password,accountType:'business'});await staff.session();}
    assert.equal((await staff.request('/invitations/accept','POST',{token})).status,200);
    await wd('DELETE','/cookie');
    try{
      await go('/distributor/login');await type('#account-login input[name=email]',employee.email);
      await type('#account-login input[name=password]',password);await click('#account-login button[type=submit]');
      await find('[data-home-company-trigger]');
      assert.equal(await js('return location.pathname'),'/distributor/dashboard');
      const nav=await js('return [...document.querySelectorAll(".sidebar a")].map(a=>a.getAttribute("href"))');
      assert.ok(nav.some(href=>href.includes('/distributor/tasks')));
      assert.ok(!nav.some(href=>href.includes('/distributor/team')));
      await go('/distributor/tasks');await waitFor(()=>js('return document.querySelector("main")?.innerText.toLowerCase().includes("task")'),'employee task module');
      assert.ok(await js("return document.querySelector('.vc-brand bdi')?.textContent===Account.activeCompany.role_label"));
      await click('.vc-page-trigger');
      await type('.vc-page-assistant .vc-compose textarea','List my open tasks');
      await waitFor(()=>js(`
        const button=document.querySelector('.vc-page-assistant .vc-send[data-ready=true] button');
        if(!button)return false;
        const rect=button.getBoundingClientRect();
        return rect.right<=innerWidth && button.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));
      `),'assistant send button in view');
      await click('.vc-page-assistant .vc-send[data-ready=true] button');
      await waitFor(()=>js("return document.querySelector('.vc-log')?.textContent.includes('matching records')"),'assigned tasks in role assistant');
      assert.ok(await js("return !!document.querySelector('.vc-voice-mode-trigger') && !document.querySelector('.vc-history,.vc-archive')"));
      await shot('employee-assistant');
      await go('/distributor/team');await waitFor(()=>js('return document.querySelector("main")?.innerText.includes("does not grant access")'),'team access denial');
      assert.equal(await js('return document.querySelectorAll("[data-team-view]").length'),0);
      await click('.sidebar .distributor-account-trigger');
      await click('.distributor-account-menu [role=menuitem]:has(.lucide-log-out)');
      await press('Log out','.logout-dialog ');
      await waitFor(()=>js("return location.pathname==='/distributor/login' && !!document.querySelector('#account-login')"),'employee signed out');
    } finally {
      await as(owner);
      await go('/distributor/team');
    }
  });
  await t.test('multi-company owner switches tenants inside Home and can explicitly open company registration',async()=>{
    const first=owner.company.id;
    try{
      const second=await owner.createCompany('employee-browser-second');
      await go('/workspace/companies');
      await find('[data-home-company-trigger]');
      await waitFor(()=>js(`return !!document.querySelector('[role="menu"]')`),'Home company choices');
      const el=await waitFor(()=>js(`return [...document.querySelectorAll('[role^="menuitem"]')].find(item=>item.textContent.includes("employee-browser-co"))`),'original company');
      await wd('POST','/element/'+el[elemKey]+'/click',{});
      await waitFor(async()=>{await owner.session();return owner.company?.id===first;},'tenant switch on server');
      assert.notEqual(second,owner.company.id);
      await go('/distributor/onboarding');await find('[data-home-company-trigger]');
      assert.equal(await js('return location.pathname'),'/distributor/dashboard');
      await go('/distributor/onboarding?new=1');await find('#account-company-create');
    }finally{
      if(owner.company?.id!==first){await owner.request('/companies/select','POST',{companyId:first});await owner.session();}
      await go('/distributor/team');
    }
  });
  await t.test('owner reviews custom role restrictions, creates an inline designation and revokes a shared invitation',async()=>{
    const role=await owner.request('/companies/current/controls/profiles','POST',{
      id:'',revision:1,name:'Browser limited sales',baseRole:'sales',permissions:['workspace.read','company.read'],
      discountLimitBps:0,active:true,reason:'Browser acceptance role review'
    });
    assert.equal(role.status,200,JSON.stringify(role.data));
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.clearDeviceMetricsOverride',params:{}});
    await go('/distributor/team?view=add');
    await type('input[aria-label="Full name"]','Browser invited worker');
    await type('input[aria-label="Mobile number"]','+12025550192');
    await type('input[aria-label="Email address"]','browser-invited@example.invalid');
    await press('Continue');await find('[data-team-step="2"]');
    await click('input[aria-label="Department"]');await option('Sales & Marketing');
    await press('Create custom designation');
    await type('input[aria-label="Designation name"]','Customer liaison');
    await press('Create designation','[role="dialog"] ');
    await waitFor(()=>js("return document.querySelector('input[aria-label=\"Designation\"]')?.value==='Customer liaison'"),'selected custom designation');
    await press('Continue');await press('Continue');
    await click('input[aria-label="Custom role profile"]');await option('Browser limited sales');
    const available=await js('return [...document.querySelectorAll(".tm-checks input")].map(el=>el.value).sort()');
    assert.deepEqual(available,['company.read','workspace.read']);
    await press('Continue');await find('[data-team-step="5"]');
    assert.match(await js('return document.querySelector("[data-team-step]").innerText'),/Browser limited sales/);
    await press('Create & share invitation','[data-team-step="5"] ');
    await find('input[aria-label="Private invitation link"]');
    assert.ok(await js("return document.querySelector('input[aria-label=\"Private invitation link\"]').value.includes('token=')"));
    const snapshot=(await owner.request('/companies/current/team/directory')).data;
    const employee=snapshot.employees.find(e=>e.email==='browser-invited@example.invalid');
    assert.equal(employee.profileId,role.data.id);
    await go('/distributor/team?view=invitations');
    const selectRevoke=async()=>{
      const el=await waitFor(()=>js('return [...document.querySelectorAll(".tm-row")].find(e=>e.textContent.includes("browser-invited@example.invalid"))?.querySelector("button:last-child")'),'invitation row action');
      await wd('POST','/element/'+el[elemKey]+'/click',{});
    };
    await selectRevoke();await find('[role="dialog"]');await press('Cancel','[role="dialog"] ');
    assert.equal((await owner.request('/companies/current/team/directory')).data.invitations.find(i=>i.employeeId===employee.id).status,'pending');
    await selectRevoke();await press('Confirm','[role="dialog"] ');
    await waitFor(async()=>(await owner.request('/companies/current/team/directory')).data.invitations.find(i=>i.employeeId===employee.id)?.status==='revoked','revoked shared invitation');
  });
  await t.test('owner can cancel and confirm an employee status change from the table',async()=>{
    await go('/distributor/team?view=employees');
    const target='[aria-label="Manage Browser Employee"]';
    await find(target);
    await shot('employee-table');
    for (const button of ['Cancel','Confirm']){
      await click(target);
      const item=await waitFor(()=>js(`return [...document.querySelectorAll('[role=menuitem]')].find(el=>el.innerText.includes('Deactivate employee'))`),'deactivate employee action');
      await wd('POST','/element/'+item[elemKey]+'/click',{});
      await press(button,'[role=dialog] ');
      await waitFor(()=>js("return !document.querySelector('.tm-dialog')"),'confirmation closed');
      if (button==='Cancel') assert.ok(await js("return document.querySelector(arguments[0]).closest('tr').innerText.includes('Active')",target));
    }
    await waitFor(()=>js("return document.querySelector(arguments[0])?.closest('tr').innerText.includes('Inactive')",target),'updated employee row');
    const {data}=await owner.request('/companies/current/team/directory');
    assert.equal(data.employees.find(e=>e.name==='Browser Employee').status,'inactive');
  });
});
