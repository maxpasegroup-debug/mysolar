import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { mockSignupMail } from './helpers/identity.mjs';
import { isolatedApp } from './helpers/isolated-app.mjs';

test('company team directory command integrity', { skip: !process.env.TEST_DATABASE_URL }, async (t) => {
  const env = await isolatedApp(t, { existingCompanyPolicy: true });
  await env.applyMigrations(env.db);
  const mailbox = mockSignupMail(t, nodemailer);
  await env.start();
  const owner = env.client(),
    other = env.client(),
    employee = env.client();
  await owner.register('directory-integrity-owner');
  await other.register('directory-integrity-other');
  const company = await owner.createCompany('integrity-alpha'),
    companyB = await other.createCompany('integrity-beta');
  const base = '/companies/current/team';
  const ok = (result, status) => {
    assert.equal(result.status, status, result.data?.error?.message);
    return result.data;
  };
  ok(await owner.request(base + '/departments', 'POST', { templateCode: 'sales' }), 201);
  const dir = ok(await owner.request(base + '/directory'), 200),
    department = dir.departments[0],
    title = dir.designations[0];
  const normal = {
    departmentId: department.id,
    designationId: title.id,
    role: 'sales',
    permissions: ['crm.read', 'tasks.own'],
    scope: 'records'
  };
  const [profileA, profileB, managerProfile] = [randomUUID(), randomUUID(), randomUUID()];
  for (const [profileId, tenant, role] of [
    [profileA, company, 'sales'],
    [profileB, companyB, 'sales'],
    [managerProfile, company, 'supervisor']
  ])
    await env.db.query(
      "INSERT INTO company_role_profiles(id,company_id,name,base_role,permissions) VALUES($1,$2,$3,$4,ARRAY['tasks.own'])",
      [profileId, tenant, 'Narrow ' + role, role]
    );
  let person;
  await t.test(
    'an owner assigns a tenant-local profile without widening the explicit grant and cannot attach a foreign profile',
    async () => {
      const data = {
        ...normal,
        name: 'Restricted worker',
        email: 'directory-integrity-worker@example.invalid',
        phone: '+12025550111',
        profileId: profileB
      };
      ok(await owner.request(base + '/employees', 'POST', data), 400);
      const saved = ok(
        await owner.request(base + '/employees', 'POST', { ...data, profileId: profileA, delivery: 'share' }),
        201
      );
      assert.equal(saved.employee.profileId, profileA);
      await employee.register('directory-integrity-worker');
      const token = new URLSearchParams(new URL(saved.shareUrl).hash.split('?')[1]).get('token');
      ok(await employee.request('/invitations/accept', 'POST', { token }), 403);
      await env.db.query('UPDATE users SET email_verified_at=now() WHERE id=$1', [employee.user.id]);
      ok(await employee.request('/invitations/accept', 'POST', { token }), 200);
      const session = ok(await employee.session(), 200);
      assert.ok(session.permissions.includes('tasks.own'));
      assert.ok(!session.permissions.includes('crm.read'));
      person = ok(await owner.request(base + '/employees/' + saved.employee.id), 200).employee;
      assert.equal(person.profileId, profileA);
      const updated = ok(
        await owner.request(base + '/employees/' + person.id, 'PATCH', {
          revision: person.revision,
          role: 'supervisor',
          permissions: ['tasks.own'],
          profileId: managerProfile
        }),
        200
      );
      assert.equal(updated.employee.profileId, managerProfile);
      assert.equal(updated.employee.role, 'supervisor');
    }
  );
  await t.test(
    'reserved memberships cannot be added a second time using previous membership or invitation interfaces',
    async () => {
      const who = env.client();
      await who.register('directory-integrity-reserved');
      const e = ok(
        await owner.request(base + '/employees', 'POST', {
          ...normal,
          name: 'Reserved employee',
          email: 'directory-integrity-reserved@example.invalid',
          phone: '+12025550112'
        }),
        201
      ).employee;
      ok(
        await owner.request('/companies/current/invitations', 'POST', {
          email: e.email,
          role: 'sales',
          delivery: 'share'
        }),
        409
      );
      ok(await owner.request('/companies/current/members', 'POST', { email: e.email, role: 'sales' }), 409);
      ok(
        await owner.request('/companies/current/members/' + e.id, 'PATCH', {
          role: 'sales',
          status: 'active'
        }),
        409
      );
      assert.equal(
        (
          await env.db.query(
            'SELECT count(*)::int AS n FROM company_memberships WHERE company_id=$1 AND (employee_email=$2 OR user_id=$3)',
            [company, e.email, who.user.id]
          )
        ).rows[0].n,
        1
      );
    }
  );
  await t.test(
    'an invitation email is queued in the employee transaction and delivered to the named mailbox by the worker',
    async () => {
      const email = 'directory-integrity-mailed@example.invalid';
      const created = ok(
        await owner.request(base + '/employees', 'POST', {
          ...normal,
          name: 'Email recipient',
          email,
          phone: '+12025550116',
          delivery: 'email'
        }),
        201
      );
      assert.equal(created.employee.invitationStatus, 'pending');
      assert.equal(created.shareUrl, undefined);
      const job = (
        await env.db.query(
          "SELECT id,status,payload FROM mail_jobs WHERE kind='employee' AND recipient=$1 AND company_id=$2",
          [email, company]
        )
      ).rows[0];
      assert.equal(job.status, 'pending');
      assert.ok(!job.payload.includes('/invitation'));
      const { mailTick } = await import('../server/mail-queue.js');
      for (let i = 0; i < 8 && !mailbox.some((message) => message.to === email); i++) await mailTick();
      const sent = mailbox.find((message) => message.to === email);
      assert.ok(sent?.text.includes('kind=employee&token='));
      assert.ok(sent.text.includes(email));
    }
  );
  await t.test(
    'an invitation queue failure after the membership insert rolls back the membership, invitation and audit entries',
    async () => {
      const email = 'directory-integrity-rollback@example.invalid';
      await env.db.query(`CREATE FUNCTION reject_test_invite() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN IF NEW.kind='employee' AND NEW.recipient='directory-integrity-rollback@example.invalid' THEN RAISE EXCEPTION 'Injected test failure'; END IF; RETURN NEW; END $$;
   CREATE TRIGGER reject_test_invite BEFORE INSERT ON mail_jobs FOR EACH ROW EXECUTE FUNCTION reject_test_invite()`);
      const count = async () =>
        (
          await env.db.query(
            "SELECT count(*)::int AS n FROM audit_events WHERE company_id=$1 AND action LIKE 'team.%'",
            [company]
          )
        ).rows[0].n;
      const before = await count();
      ok(
        await owner.request(base + '/employees', 'POST', {
          ...normal,
          name: 'Rollback worker',
          email,
          phone: '+12025550113',
          delivery: 'email'
        }),
        500
      );
      assert.equal(await count(), before);
      for (const table of ['company_memberships', 'company_invitations']) {
        const field = table === 'company_memberships' ? 'employee_email' : 'email';
        assert.equal(
          (
            await env.db.query(
              'SELECT count(*)::int AS n FROM ' + table + ' WHERE company_id=$1 AND ' + field + '=$2',
              [company, email]
            )
          ).rows[0].n,
          0
        );
      }
    }
  );
  await t.test(
    'server validates active template archives, photo type, reporting level and invitation email changes',
    async () => {
      const data = {
        ...normal,
        name: 'Person',
        email: 'integrity-bad-record@example.invalid',
        phone: '+12025550114'
      };
      ok(
        await owner.request(base + '/employees', 'POST', {
          ...data,
          photo: 'data:image/svg+xml;base64,PHN2Zz4='
        }),
        400
      );
      ok(
        await owner.request(base + '/designations', 'POST', {
          departmentId: department.id,
          name: 'Owner title',
          level: 1
        }),
        400
      );
      ok(await owner.request(base + '/designations/' + title.id, 'PATCH', { status: 'archived' }), 409);
      const p = ok(await owner.request(base + '/employees', 'POST', { ...data, delivery: 'share' }), 201);
      const oldUrl = p.shareUrl;
      ok(
        await owner.request(base + '/employees/' + p.employee.id, 'PATCH', {
          revision: p.employee.revision,
          email: 'integrity-other-recipient@example.invalid'
        }),
        200
      );
      const [entry] = (
        await env.db.query('SELECT status FROM company_invitations WHERE membership_id=$1', [p.employee.id])
      ).rows;
      assert.equal(entry.status, 'revoked');
      assert.ok(oldUrl);
    }
  );
  await t.test(
    'employee listing paginates and filters on the server, and keeps photos and addresses out of directory metadata',
    async () => {
      const search = async (query) =>
        ok(
          await owner.request(
            '/graphql',
            'POST',
            {
              query: 'query($path:String!){read(path:$path)}',
              variables: { path: base + '/employees?' + new URLSearchParams(query) }
            },
            { 'X-Company-ID': company }
          ),
          200
        ).data.read;
      const q = {
        departmentId: department.id,
        designationId: title.id,
        employmentType: 'full_time',
        pageSize: '1'
      };
      const first = await search(q),
        last = await search({ ...q, page: '99' });
      assert.equal(first.total, 4);
      assert.equal(first.page, 1);
      assert.equal(last.page, 4);
      assert.notEqual(first.employees[0].id, last.employees[0].id);
      assert.equal(first.employees.length, 1);
      assert.ok(Object.hasOwn(first.employees[0], 'photo'));
      assert.ok(!Object.hasOwn(first.employees[0], 'address'));
      for (const term of ['Restricted worker', '2025550111', person.employeeId]) {
        const res = await search({ ...q, search: term, status: 'active' });
        assert.equal(res.total, 1);
        assert.equal(res.employees[0].id, person.id);
      }
      assert.equal((await search({ ...q, branchId: randomUUID() })).total, 0);
      const summary = ok(await owner.request(base + '/directory'), 200);
      assert.ok(
        summary.employees.every(
          (row) =>
            !Object.hasOwn(row, 'photo') && !Object.hasOwn(row, 'address') && !Object.hasOwn(row, 'phone')
        )
      );
      ok(await owner.request(base + '/employees?pageSize=101'), 400);
      ok(await owner.request(base + '/employees?status=all-tenants'), 400);
      const theirs = ok(await other.request(base + '/employees'), 200);
      assert.equal(theirs.total, 0);
    }
  );
  await t.test('departure hands off pending reports, releases department leadership and invalidates the previous employee session', async () => {
    const pending=ok(await owner.request(base+'/employees','POST',{
      ...normal,name:'Pending report',email:'directory-integrity-report@example.invalid',phone:'+12025550322',managerId:person.id
    }),201).employee;
    ok(await owner.request(base+'/departments/'+department.id,'PATCH',{headId:person.id}),200);
    const oldCompany=employee.company.id;
    const departure='/companies/current/controls/people/'+person.id+'/departure';
    const choice={toUserId:owner.user.id,status:'suspended'};
    const plan=ok(await owner.request(departure+'/preview','POST',choice),200);
    assert.ok(plan.work.reports.some(row=>row.id===pending.id));
    ok(await owner.request(departure,'POST',{...choice,workVersion:plan.workVersion,operationKey:randomUUID(),confirm:true,reason:'Hand off department responsibilities'}),200);
    const directory=ok(await owner.request(base+'/directory'),200);
    assert.equal(directory.departments.find(d=>d.id===department.id).headId,null);
    assert.equal(directory.employees.find(e=>e.id===pending.id).managerId,directory.owner.id);
    assert.equal(directory.employees.find(e=>e.id===person.id).status,'inactive');
    assert.equal(directory.activity.filter(row=>row.targetId===department.id && row.action==='team.department.head_changed').length,1);
    ok(await owner.request(base+'/employees/'+person.id+'/status','POST',{status:'active',revision:directory.employees.find(e=>e.id===person.id).revision}),200);
    assert.equal(oldCompany,company);
    assert.equal(ok(await employee.session(),200).user,null);
  });

});
