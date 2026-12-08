import test from 'node:test';
import assert from 'node:assert/strict';
import { connectedFixture } from './helpers/connected-fixture.mjs';

test('import history survives reload, scopes each batch to its actor and protects edited rows on rollback',
  {skip: !process.env.TEST_DATABASE_URL, timeout: 120000}, async t => {
  const { a: owner, b: other, stranger: staff, companyA, db } = await connectedFixture(t);
  const { definitionId } = await import('../scripts/local-marketplace-seed.mjs');
  const { seedOwnerImport } = await import('../scripts/demo-owner-import.mjs');
  const { transaction } = await import('../server/db/pool.js');
  const context = {companyId: companyA, ownerId: owner.user.id, ids: label => definitionId(companyA + '/' + label)};
  const api = '/companies/current/imports';
  async function checked(request, status = 200) {
    const response = await request;
    assert.equal(response.status, status, JSON.stringify(response.data));
    return response.data;
  }
  async function history(actor) {
    const response = await checked(actor.request('/graphql', 'POST', {
      query: 'query History($path:String!){read(path:$path)}', variables: {path: api}
    }, {'X-Company-ID': actor.company.id}));
    assert.equal(response.errors, undefined);
    return response.data.read.items;
  }
  const rollback = (actor, id) => actor.request(api + '/' + id + '/rollback', 'POST', {
    confirm: true, reason: 'Remove the unused demo contact.'
  });
  await checked(owner.request('/companies/current/members', 'POST', {email: staff.user.email, role:'sales'}), 201);
  await checked(staff.request('/companies/select', 'POST', {companyId: companyA}));
  await staff.session();

  const id = await transaction(db => seedOwnerImport(db, context));
  await owner.session();
  const [batch] = await history(owner);
  assert.equal(batch.id, id);
  assert.equal(batch.imported, 1);
  assert.equal(batch.can_rollback, true);
  assert.ok(!Object.hasOwn(batch, 'rows') && !Object.hasOwn(batch, 'digest'));
  for (const actor of [other, staff]) {
    assert.deepEqual(await history(actor), []);
    await checked(rollback(actor, id), 400);
  }
  await checked(rollback(owner, id));
  assert.equal(await transaction(db => seedOwnerImport(db, context)), id);
  const [removed] = await history(owner);
  assert.equal(removed.status, 'rolled_back');
  assert.equal(removed.can_rollback, false);
  assert.equal((await db.query("SELECT id FROM company_contacts WHERE company_id=$1 AND email='pottery@owner-demo.invalid'", [companyA])).rowCount, 0);

  const preview = await checked(owner.request(api + '/preview', 'POST', {
    kind: 'contacts', csv: 'name,email\nFirst customer,first@imports.invalid\nSecond customer,second@imports.invalid'
  }));
  const imported = await checked(owner.request(api + '/' + preview.id + '/confirm', 'POST', {digest: preview.digest, confirm: true}));
  await checked(owner.request('/companies/current/operations/contacts/' + imported.results[1].id + '/update', 'POST', {
    revision: 1, kind: 'individual', name: 'Second customer updated', email: 'second@imports.invalid',
    phone: '', billingAddress: '', serviceAddress: ''
  }));
  const edited = (await history(owner)).find(item => item.id === preview.id);
  assert.equal(edited.imported, 2);
  assert.equal(edited.can_rollback, false);
  await checked(rollback(owner, preview.id), 409);
  const { rows } = await db.query('SELECT name FROM company_contacts WHERE company_id=$1 AND id=ANY($2::uuid[]) ORDER BY name',
    [companyA, imported.results.map(record => record.id)]);
  assert.deepEqual(rows.map(row => row.name), ['First customer', 'Second customer updated']);
});
