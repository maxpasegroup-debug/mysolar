import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {isolatedApp} from './helpers/isolated-app.mjs';
import {seedIdentity} from './helpers/identity.mjs';

test('local operator recovery preserves the existing platform grant', {
  skip: !process.env.TEST_DATABASE_URL
}, async t => {
  const app = await isolatedApp(t);
  const {db} = app;
  await app.applyMigrations(db);
  await app.start();
  const email = 'local-operator@example.invalid';
  const password = randomBytes(20).toString('hex') + 'A1!';
  const replacement = randomBytes(20).toString('hex') + 'B2!';
  const id = await seedIdentity(db, {name:'Local operator', email, password});
  const reset = (overrides = {}, expected = 1) => {
    const env = {...process.env, NODE_ENV:'development', ADMIN_EMAIL:email,
      ADMIN_PASSWORD:replacement, PRIVATE_DEMO_EMAIL:'', ...overrides};
    const result = spawnSync(process.execPath, ['server/admin.js', 'reset-local'],
      {env, encoding:'utf8', timeout:15000});
    const output = result.stdout + result.stderr;
    assert.ok(!output.includes(env.ADMIN_EMAIL) && !output.includes(env.ADMIN_PASSWORD));
    assert.equal(result.status, expected, output);
    return output;
  };

  await t.test('rejects remote hosts, production, weak passwords and missing grants', async () => {
    assert.match(reset({NODE_ENV:'production', APP_ORIGIN:'https://localhost'}), /local development/);
    assert.match(reset({APP_ORIGIN:'https://site.example.invalid'}), /local development/);
    assert.match(reset({DATABASE_URL:'postgres://db.example.invalid/example'}), /local development/);
    assert.match(reset({DATABASE_URL:process.env.DATABASE_URL+'&host=db.example.invalid'}), /local development/);
    assert.match(reset({ADMIN_PASSWORD:'lower1!'}), /uppercase/);
    assert.match(reset({PRIVATE_DEMO_EMAIL:email}), /Private demo/);
    assert.match(reset(), /existing platform admin grant/);
    assert.equal((await db.query('SELECT 1 FROM platform_admin_grants')).rowCount, 0);
  });

  await db.query("INSERT INTO platform_admin_grants(user_id,reason) VALUES ($1,'Disposable recovery test')", [id]);
  const client = app.client();
  const login = value => client.request('/auth/login','POST',{purpose:'platform',email,password:value});
  await t.test('updates only the granted password and retires old credentials and sessions', async () => {
    assert.equal((await login(password)).status, 200);
    assert.equal((await client.session()).data.user.id,id);
    await db.query("INSERT INTO password_reset_tokens(token_hash,user_id,expires_at) VALUES ('test',$1,now()+interval '1 hour')",[id]);
    await db.query(`INSERT INTO password_reset_challenges(id,user_id,session_hash,code_hash,credential_hash,expires_at)
      VALUES(gen_random_uuid(),$1,'session','code','credential',now()+interval '15 minutes')`,[id]);
    assert.match(reset({},0), /password updated/);
    assert.equal((await client.session()).data.user,null);
    assert.equal((await login(password)).status,401);
    assert.equal((await login(replacement)).status,200);
    assert.ok((await client.session()).data.platformPermissions.includes('platform.companies.read'));
    assert.equal((await db.query('SELECT email_verified_at FROM users WHERE id=$1',[id])).rows[0].email_verified_at,null);
    assert.equal((await db.query('SELECT 1 FROM password_reset_tokens WHERE user_id=$1',[id])).rowCount,0);
    assert.equal((await db.query('SELECT 1 FROM password_reset_challenges WHERE user_id=$1 AND used_at IS NULL',[id])).rowCount,0);
    assert.equal((await db.query("SELECT 1 FROM audit_events WHERE actor_user_id=$1 AND action='platform.admin_local_password_reset'",[id])).rowCount,1);
  });

  await t.test('disabled admins cannot be reset and enrolled MFA remains required', async () => {
    await db.query("UPDATE users SET status='disabled' WHERE id=$1",[id]);
    assert.match(reset(), /existing platform admin grant/);
    await db.query("UPDATE users SET status='active' WHERE id=$1",[id]);
    const {seal} = await import('../server/auth/sealed.js');
    await db.query('INSERT INTO account_security(user_id,secret) VALUES($1,$2)',[id,seal('JBSWY3DPEHPK3PXP')]);
    reset({ADMIN_PASSWORD:password},0);
    await client.session();
    assert.equal((await login(password)).data.error.code,'MFA_REQUIRED');
  });
});
