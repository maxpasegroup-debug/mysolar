import assert from 'node:assert/strict';
import test from 'node:test';

test('signed-in company GraphQL reads match REST and enforce tenant context',
  {skip: !process.env.TEST_DATABASE_URL, timeout: 120000}, async t => {
    const { isolatedApp } = await import('./helpers/isolated-app.mjs');
    const fixture = await isolatedApp(t, {existingCompanyPolicy: true});
    await fixture.applyMigrations(fixture.db);
    await fixture.start();
    const owner = fixture.client();
    await owner.register('graphql-owner');
    const companyId = await owner.createCompany('graphql-company');
    const other = fixture.client();
    await other.register('graphql-other');
    const otherCompany = await other.createCompany('graphql-other-company');
    const path = '/companies/current/members';
    const query = 'query Members($path: String!) { read(path: $path) }';
    const body = {query, variables: {path}};
    const rest = await owner.request(path);
    assert.equal(rest.status, 200);
    const result = await owner.request('/graphql', 'POST', body, {'X-Company-ID': companyId});
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.deepEqual(result.data.data.read, rest.data);
    await fixture.db.query("UPDATE company_branding SET description='Fixture company',public_email='fixture@example.invalid' WHERE company_id=$1", [companyId]);
    await fixture.db.query("UPDATE companies SET marketplace_status='approved',storefront_published=true WHERE id=$1", [companyId]);
    await fixture.db.query("INSERT INTO company_reviews(company_id,actor_user_id,kind,previous_state,new_state,reason,revision) VALUES($1,$2,'marketplace','pending','approved','Test fixture approval',1)", [companyId,owner.user.id]);
    const detail = await owner.request('/graphql', 'POST', {
      query: 'query Detail($path:String!){read(path:$path)}',
      variables: {path: '/public/vendors/' + companyId.toUpperCase()}
    });
    assert.equal(detail.status, 200, JSON.stringify(detail.data));
    assert.equal(detail.data.data.read.vendor.id, companyId);
    const wrongCompany = await owner.request('/graphql', 'POST', body, {'X-Company-ID': otherCompany});
    assert.equal(wrongCompany.status, 409);
    const wrongAccount = await owner.request('/graphql', 'POST', body, {'X-Company-ID': companyId, 'X-Account-ID': other.user.id});
    assert.equal(wrongAccount.status, 409);
  });
