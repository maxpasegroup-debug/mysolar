import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isolatedApp } from './helpers/isolated-app.mjs';
import { freePort, waitFor, workspaceBrowser } from './helpers/workspace-browser.mjs';

test('owner records attendance and payroll for an employee in the production client', {
  skip:!process.env.TEST_DATABASE_URL||process.env.TEAM_BROWSER!=='1',timeout:110000
},async t=>{
  const webPort=await freePort(),origin='http://127.0.0.1:'+webPort;
  const app=await isolatedApp(t,{origin});
  await app.applyMigrations(app.db);
  const api=await app.start(),owner=app.client(),employee=app.client();
  await owner.register('workforce-browser-owner');
  const company=await owner.createCompany('workforce-browser-company');
  await employee.register('workforce-browser-employee');
  await app.db.query(`INSERT INTO company_memberships(id,company_id,user_id,role_id,employee_scope,employee_permissions,employee_name)
    VALUES($1,$2,$3,'sales','tasks','{}','Workforce Employee')`,[randomUUID(),company,employee.user.id]);
  assert.equal((await employee.request('/companies/select','POST',{companyId:company})).status,200);
  await employee.session();
  const {as,go,find,type,press,wd,js,shot}=await workspaceBrowser(t,{api,webPort,artifactDirectory:'.verification/employee-team'});
  const visible = text=>waitFor(()=>js('return document.querySelector("main")?.innerText.includes(arguments[0])',text),text);
  const input = label=>'input[aria-label="'+label+'"]';
  await as(owner);
  await t.test('owner records a day and reviews the attendance register',async()=>{
    await go('/distributor/team?view=attendance');
    await type(input('Minutes worked'),'390');
    await type(input('Note (optional)'),'Verified installation shift');
    await press('Save attendance');
    await visible('Attendance saved.');
    await visible('390 min worked');
    await shot('attendance-owner-desktop');
  });
  await t.test('only the owner can review and publish a draft statement',async()=>{
    await go('/distributor/team?view=payroll');
    await type(input('Item 1 description'),'Installation hours');
    await type(input('Item 1 amount (INR)'),'2300.50');
    await press('Save draft');
    await visible('Payroll draft saved.');
    await visible('Installation hours');
    await shot('payroll-owner-draft');
    await as(employee);
    await go('/distributor/employment?view=payroll');
    await visible('No finalized statement for this month.');
    assert.ok(!(await js('return document.body.innerText')).includes('Installation hours'));
    await as(owner);
    await go('/distributor/team?view=payroll');
    await press('Finalize statement');
    await find('[role="dialog"]');
    await press('Confirm','[role="dialog"] ');
    await visible('Payroll statement finalized.');
    await visible('Installation hours');
  });
  await t.test('employee reads their attendance and finalized pay after a mobile refresh',async()=>{
    await wd('POST','/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}});
    await as(employee);
    await go('/distributor/employment?view=attendance');
    await visible('390 min worked');
    assert.ok(!(await js('return document.body.innerText')).includes('Save attendance'));
    await go('/distributor/employment?view=payroll');
    await visible('Installation hours');
    await wd('POST','/refresh',{});
    await visible('Installation hours');
    const body=await js('return document.body.innerText');
    assert.match(body,/2,300\.50/);
    assert.ok(!body.includes('Edit draft'));
    assert.ok(await js('return document.documentElement.scrollWidth <= innerWidth + 1'));
    await shot('payroll-employee-mobile');
  });
});
