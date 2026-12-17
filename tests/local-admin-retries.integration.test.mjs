import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {seedIdentity} from './helpers/identity.mjs';

test('local development admin can retry immediately with an existing cooldown', {
  skip: !process.env.TEST_DATABASE_URL
}, async t => {
  const app = await isolatedApp(t);
  const {db} = app;
  const email = 'local-retry-operator@example.invalid';
  const password = randomBytes(24).toString('hex') + 'A1!';
  Object.assign(process.env, {
    NODE_ENV: 'development',
    LOCAL_ADMIN_RETRIES: 'true',
    ADMIN_EMAIL: email,
    API_HOST: '127.0.0.1',
    TRUST_PROXY_HOPS: '0'
  });
  await app.applyMigrations(db);
  await app.start();
  const userId = await seedIdentity(db, {name: 'Local test operator', email, password});
  const {privateDigest, digest} = await import('../server/auth/security.js');
  const {seal} = await import('../server/auth/sealed.js');
  const bucketKeys = ['login-ip:127.0.0.1', 'login-account:' + email].map(privateDigest);
  const windowMs = 15 * 60 * 1000;
  const currentWindow = Math.floor(Date.now() / windowMs) * windowMs;
  // Cover a possible window rollover while the test is running.
  for (const start of [currentWindow, currentWindow + windowMs]) {
    await db.query(`INSERT INTO rate_limit_buckets (key_hash, window_start, hits, expires_at)
      SELECT key_hash, $2, 100, $3 FROM unnest($1::text[]) AS key_hash`,
      [bucketKeys, new Date(start), new Date(start + 2 * windowMs)]);
  }
  const client = app.client();
  const admin = {email, password, purpose: 'platform'};
  const signIn = (data, headers) => client.request('/auth/login', 'POST', data, headers);

  await t.test('only the configured developer administrator can retry', async () => {
    for (const payload of [
      {email, password, accountType: 'business'},
      {...admin, email: 'another-operator@example.invalid'}
    ]) {
      const response = await signIn(payload);
      assert.equal(response.status, 429);
      assert.equal(response.data.error.code, 'RATE_LIMITED');
    }
  });

  await t.test('the local exception still checks CSRF, platform grants and passwords', async () => {
    assert.equal((await signIn(admin, {'X-CSRF-Token': ''})).status, 403);
    const noGrant = await signIn(admin);
    assert.equal(noGrant.status, 401);
    assert.equal(noGrant.data.error.code, 'INVALID_CREDENTIALS');
    await db.query('INSERT INTO platform_admin_grants(user_id, reason) VALUES ($1, $2)',
      [userId, 'Disposable development retry test']);
    const wrongPassword = await signIn({...admin, password: 'Incorrect test password 1!'});
    assert.equal(wrongPassword.status, 401);
    assert.equal(wrongPassword.data.error.code, 'INVALID_CREDENTIALS');
    assert.equal((await client.session()).data.user, null);
  });

  await t.test('a valid local sign-in can complete enrolled MFA immediately', async () => {
    const recovery = randomBytes(18).toString('hex');
    await db.query('INSERT INTO account_security(user_id, secret, recovery_hashes) VALUES ($1,$2,$3)',
      [userId, seal('JBSWY3DPEHPK3PXP'), [digest(recovery)]]);
    const challenge = await signIn(admin);
    assert.equal(challenge.status, 403);
    assert.equal(challenge.data.error.code, 'MFA_REQUIRED');
    assert.equal((await signIn({...admin, code: recovery})).status, 200);
    const session = await client.session();
    assert.equal(session.data.user.id, userId);
    assert.ok(session.data.platformPermissions.includes('platform.companies.read'));
    const retained = await db.query('SELECT hits FROM rate_limit_buckets WHERE key_hash=ANY($1)', [bucketKeys]);
    assert.equal(retained.rowCount, 4);
    assert.ok(retained.rows.every(row => row.hits === 100));
  });
});
