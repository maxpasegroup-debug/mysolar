import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isolatedApp } from './helpers/isolated-app.mjs';

test('registered owner can operate seeded records and rerun the local workspace seed safely', {
  skip: !process.env.TEST_DATABASE_URL, timeout: 120000
}, async t => {
  const env = await isolatedApp(t, { existingCompanyPolicy: true });
  const { db } = env;
  await env.applyMigrations(db);
  // The signup flow queues a verification message. This test reads that job in its isolated schema.
  Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_USER: 'fixture',
    SMTP_PASSWORD: randomBytes(18).toString('hex'), MAIL_FROM: 'fixture@example.invalid'
  });
  await env.start();
  const { seedBusinessOwner } = await import('../scripts/seed-business-owner.mjs');
  const { transaction } = await import('../server/db/pool.js');
  const { unseal } = await import('../server/auth/sealed.js');
  const owner = env.client();
  const email = 'owner@workspace-demo.example.invalid';
  const name = 'MY SOLAR Demo Workspace';
  async function expect(request, status = 200) {
    const result = await request;
    assert.equal(result.status, status, JSON.stringify(result.data));
    return result.data;
  }
  const { challenge } = await expect(owner.request('/auth/business-signup/request', 'POST', { email }), 202);
  const { rows: [job] } = await db.query("SELECT payload FROM mail_jobs WHERE kind='registration_otp' AND reference_hash=$1", [challenge]);
  const [otp] = unseal(job.payload).text.match(/\b\d{6}\b/);
  await expect(owner.request('/auth/business-signup/verify', 'POST', { challenge, otp }));
  await expect(owner.request('/auth/business-signup/complete', 'POST', {
    challenge, name: 'Demo Business Owner', password: randomBytes(30).toString('base64url')+'A1!'
  }), 201);
  await owner.session();
  await expect(owner.request('/companies', 'POST', { name, city: 'Kochi', email, phone: '', businessType: 'both' }), 201);
  await owner.session();
  const companyId = owner.company.id;

  const other = env.client();
  await other.register('independent-owner');
  const otherCompany = await other.createCompany('independent-workspace');
  const mailJobs = async () => (await db.query('SELECT id FROM mail_jobs ORDER BY id')).rows;
  const signupMail = await mailJobs();
  assert.deepEqual(await transaction(seedBusinessOwner), { company: name, alreadySeeded: false });
  assert.deepEqual(await mailJobs(), signupMail);
  await owner.session();

  const ops = '/companies/current/operations';
  async function read(path) {
    const result = await expect(owner.request('/graphql', 'POST', {
      query: 'query OwnerRead($path:String!){read(path:$path)}', variables: { path: ops + path }
    }, { 'X-Company-ID': companyId }));
    assert.equal(result.errors, undefined, JSON.stringify(result.errors));
    return result.data.read;
  }
  const dash = await read('/dashboard');
  assert.equal(dash.boss.team.activeEmployees, 7);
  assert.ok(dash.priorities.every(queue => queue.items.length > 0));
  assert.ok(BigInt(dash.boss.sales.current) > 0n);
  const { items: orders } = await read('/list/orders');
  const draft = orders.find(order => order.status === 'draft');
  assert.ok(draft);
  await expect(owner.request(ops + '/orders/' + draft.id + '/actions', 'POST', {
    revision: draft.revision, action: 'request_confirmation', reference: '', notes: 'Check the quoted terms with the customer.'
  }));
  const { items: invoices } = await read('/list/invoices');
  const invoice = invoices.find(row => row.status === 'draft');
  assert.ok(invoice);
  await expect(owner.request(ops + '/invoices/' + invoice.id + '/actions', 'POST', {
    revision: invoice.revision, action: 'issue', reason: 'Commercial review complete.'
  }));
  async function assertOwnerEdits() {
    assert.equal((await read('/record/orders/' + draft.id)).record.status, 'awaiting_confirmation');
    assert.equal((await read('/record/invoices/' + invoice.id)).record.status, 'issued');
  }
  await assertOwnerEdits();
  assert.equal((await expect(other.request(ops + '/list/orders'))).total, 0);
  await expect(other.request(ops + '/record/orders/' + draft.id), 404);

  // Inventory receipts, finance examples and draft website content must also survive a replay without duplication.
  async function fixtures() {
    return (await db.query(`SELECT
      (SELECT count(*)::int FROM inventory_movements WHERE company_id=$1) AS movements,
      (SELECT count(*)::int FROM customer_collections WHERE company_id=$1) AS collections,
      (SELECT count(*)::int FROM website_versions WHERE company_id=$1) AS websites,
      (SELECT count(*)::int FROM white_label_requests WHERE company_id=$1) AS requests,
      (SELECT count(*)::int FROM operations_notifications WHERE company_id=$1 AND user_id=$2) AS updates,
      (SELECT count(*)::int FROM audit_events WHERE company_id=$1 AND action='demo.owner_workspace_seeded') AS seeds`,
    [companyId, owner.user.id])).rows[0];
  }
  const before = await fixtures();
  assert.ok(Object.values(before).every(count => count > 0));
  assert.equal(before.seeds, 1);
  assert.deepEqual(await transaction(seedBusinessOwner), { company: name, alreadySeeded: true });
  assert.deepEqual(await fixtures(), before);
  await assertOwnerEdits();
  assert.deepEqual(await mailJobs(), signupMail);
  const { rows: [sideEffects] } = await db.query(`SELECT
    (SELECT count(*)::int FROM os_billing_contracts) AS checkout_contracts,
    (SELECT count(*)::int FROM os_billing_payments) AS provider_payments,
    (SELECT count(*)::int FROM automation_rules WHERE company_id=$1 AND email_enabled) AS external_rules,
    (SELECT count(*)::int FROM company_subscriptions WHERE company_id=$2) AS other_subscriptions`,
  [companyId, otherCompany]);
  assert.deepEqual(sideEffects, { checkout_contracts: 0, provider_payments: 0, external_rules: 0, other_subscriptions: 0 });
});
