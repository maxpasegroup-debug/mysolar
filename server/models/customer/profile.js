import { audit, transaction } from '../../db/pool.js';
import { lockedUser } from '../../auth/sessions.js';
import { permissionsFor } from '../../permissions.js';
import { HttpError } from '../../errors.js';

export function withProfile(req, load) {
  return transaction(async (db) => {
    const user = await lockedUser(db, req);
    const grants = await permissionsFor(db, 'customer');
    if (!grants.includes('customer.profile')) {
      throw new HttpError(403, 'PERMISSION_DENIED', 'Customer profile access is unavailable.');
    }
    return load(db, user, grants);
  });
}

export async function readProfile(db, user) {
  const result = await db.query(
    'SELECT phone,city,preferred_language FROM customer_profiles WHERE user_id=$1',
    [user.id]
  );
  return { name: user.display_name, email: user.email, ...result.rows[0] };
}

export async function updateProfile(db, user, { name, phone, city, language }) {
  await db.query('UPDATE users SET display_name=$1,updated_at=now() WHERE id=$2', [name, user.id]);
  await db.query(
    'UPDATE customer_profiles SET phone=$1,city=$2,preferred_language=$3,updated_at=now() WHERE user_id=$4',
    [phone, city, language, user.id]
  );
  await audit(db, { actor: user.id, action: 'customer.profile_updated', target: user.id });
}
