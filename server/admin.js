// Database-operator tool only. No HTTP route can issue platform grants.
import { randomUUID } from 'node:crypto';
import { pool, transaction, audit } from './db/pool.js';
import { body, email, text, choice, password } from './validation.js';
import { config } from './config.js';
import { hashPassword, verifyPassword } from './auth/security.js';
import { invalidateAll } from './auth/sessions.js';
import { HttpError } from './errors.js';

class SetupError extends Error {}

async function inputs(command) {
  if (command === 'reset-local') {
    const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
    const database = new URL(config.databaseUrl);
    if (process.env.NODE_ENV !== 'development' || !loopback.has(new URL(config.origin).hostname)
        || !loopback.has(database.hostname) || [...database.searchParams.keys()].some(key => key !== 'options')) {
      throw new SetupError('Admin password reset requires a local development app and database.');
    }
  }
  if (command === 'setup' || command === 'reset-local') {
    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
      throw new SetupError('Set ADMIN_EMAIL and ADMIN_PASSWORD for this operator command.');
    }
    const address = email(process.env.ADMIN_EMAIL);
    if (address === config.privateDemoEmail) throw new SetupError('Private demo accounts cannot be administrators.');
    return { address, credential: password(process.env.ADMIN_PASSWORD), reason: 'Verified Business account operator setup' };
  }
  console.log('Supply one JSON object on stdin containing email and reason. Finish input with EOF.');
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 2048) throw new Error('Input too large');
  }
  const data = body(JSON.parse(input), ['email','reason']);
  return { address: email(data.email), reason: text(data.reason, 'operator reason', 300, 10) };
}

// Operator-only recovery for an existing development grant. Never issue a new grant here.
async function resetLocalPassword(db, user, credential) {
  const grant = user?.account_type === 'business' && await db.query(`
    SELECT 1 FROM platform_admin_grants
    WHERE user_id=$1 AND role_id='platform_admin'
      AND inet_server_addr() IN ('127.0.0.1'::inet, '::1'::inet)
    FOR SHARE`, [user.id]);
  if (!grant?.rowCount) throw new SetupError('An active local Business account with an existing platform admin grant is required.');
  const hash = await hashPassword(credential);
  await db.query('UPDATE users SET password_hash=$1,updated_at=now() WHERE id=$2', [hash, user.id]);
  await db.query('UPDATE password_reset_challenges SET used_at=now() WHERE user_id=$1 AND used_at IS NULL', [user.id]);
  await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1', [user.id]);
  await invalidateAll(db, user.id, 'platform.admin_local_password_reset');
  return 'Local admin password updated. Existing account sessions revoked.';
}

try {
  const command = choice(process.argv[2], ['setup','grant','revoke','reset-local'], 'action');
  const { address, credential, reason } = await inputs(command);
  const action = command === 'setup' ? 'grant' : command;
  const message = await transaction(async db => {
    const result = await db.query(`SELECT id, account_type, email_verified_at, password_hash
      FROM users WHERE email=$1 AND status='active' AND (account_type='business' OR account_type IS NULL)
      FOR UPDATE`, [address]);
    const user = result.rowCount === 1 ? result.rows[0] : null;
    if (command === 'reset-local') return resetLocalPassword(db, user, credential);
    if (command === 'setup') {
      if (user?.account_type !== 'business' || !user.email_verified_at) {
        throw new SetupError('Register and verify an active Business account for ADMIN_EMAIL first.');
      }
      if (!user.password_hash || !await verifyPassword(user.password_hash, credential)) {
        throw new SetupError('ADMIN_PASSWORD must match the current Business account password.');
      }
      const existing = await db.query('SELECT 1 FROM platform_admin_grants WHERE user_id=$1', [user.id]);
      if (existing.rowCount) return 'Platform grant already exists. No changes made.';
    }
    if (!user) throw new Error('Active registered account required');
    if (action === 'grant') {
      await db.query(`INSERT INTO platform_admin_grants(user_id,reason) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET reason=$2,granted_at=now()`, [user.id, reason]);
    } else {
      await db.query('DELETE FROM platform_admin_grants WHERE user_id=$1', [user.id]);
    }
    await db.query('DELETE FROM sessions WHERE user_id=$1', [user.id]);
    await audit(db, {action: 'platform.admin_' + action, target: user.id, metadata: {reason, operatorEvent: randomUUID()}});
    return 'Platform grant updated. Existing account sessions revoked.';
  });
  console.log(message);
} catch (error) {
  if (error instanceof SetupError || (error instanceof HttpError && error.code === 'VALIDATION_ERROR')) {
    console.error(error.message);
  } else {
    console.error('Operator action failed. Confirm operator input, existing account and database configuration.');
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
