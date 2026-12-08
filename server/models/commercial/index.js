import { billingConfiguration } from '../../commercial/razorpay.js';
import { HttpError, badInput } from '../../errors.js';
import { policy, features, limitNames, usage } from '../../commercial/policy.js';

export const missing = () => new HttpError(404, 'NOT_FOUND', 'Commercial record not found.');
export const conflict = () =>
  new HttpError(
    409,
    'COMMERCIAL_CHANGED',
    'Commercial configuration changed. Refresh and review the latest values.'
  );
export const check = (row, revision) => {
  if (!row || row.revision !== revision) throw conflict();
};
export const page = (q) => {
  const n = q.page === undefined ? 1 : Number(q.page);
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000) throw badInput('Invalid page.');
  return n;
};
export async function settingsData(db) {
  const control = (await db.query('SELECT revision FROM commercial_control WHERE id=true')).rows[0],
    versions = (
      await db.query(
        'SELECT v.*,u.display_name AS operator FROM commercial_settings_versions v LEFT JOIN users u ON u.id=v.created_by ORDER BY v.id DESC LIMIT 30'
      )
    ).rows,
    active = await policy(db, null);
  if (!control || !versions.length)
    throw new HttpError(
      503,
      'COMMERCIAL_UNAVAILABLE',
      'Commercial configuration is unavailable. Contact the platform administrator.'
    );
  return {
    revision: control.revision,
    latest: versions[0],
    versions,
    active,
    features,
    limitNames,
    billingEnabled: billingConfiguration().available
  };
}
export async function companyData(db, id, n = 1) {
  const company = (await db.query('SELECT id,name,lifecycle FROM companies WHERE id=$1', [id])).rows[0];
  if (!company) throw missing();
  const state = (
    await db.query(
      'SELECT revision,current_subscription_id FROM company_commercial_state WHERE company_id=$1',
      [id]
    )
  ).rows[0] || { revision: 0, current_subscription_id: null };
  return {
    company,
    state,
    current: state.current_subscription_id
      ? (
          await db.query('SELECT * FROM company_subscriptions WHERE id=$1 AND company_id=$2', [
            state.current_subscription_id,
            id
          ])
        ).rows[0]
      : null,
    policy: await policy(db, id),
    usage: await usage(db, id),
    subscriptions: (
      await db.query(
        'SELECT * FROM company_subscriptions WHERE company_id=$1 ORDER BY created_at DESC,id LIMIT 20 OFFSET $2',
        [id, (n - 1) * 20]
      )
    ).rows,
    events: (
      await db.query(
        'SELECT e.*,u.display_name AS operator FROM commercial_subscription_events e JOIN users u ON u.id=e.actor_id WHERE e.company_id=$1 ORDER BY e.id DESC LIMIT 20 OFFSET $2',
        [id, (n - 1) * 20]
      )
    ).rows,
    historyPage: n,
    features,
    limitNames,
    billingEnabled: billingConfiguration().available
  };
}
export function ownerAgreement(s) {
  if (!s) return null;
  const { description, ...setup } = s.setup_terms;
  return {
    id: s.id,
    status: s.status,
    terms: s.terms,
    setup_terms: setup,
    start_at: s.start_at,
    end_at: s.end_at,
    activation_source: s.activation_source
  };
}
