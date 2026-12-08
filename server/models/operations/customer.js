import * as c from '../../operations/core.js';

export const customerKinds = ['orders', 'projects', 'invoices', 'service'];
export async function ownRecord(db, user, kind, id, lock = false) {
  if (!customerKinds.includes(kind)) throw c.missing();
  const row = (
    await db.query(
      `SELECT r.*,x.user_id FROM ${c.definitions[kind][0]} r JOIN company_contacts x ON x.id=r.contact_id AND x.company_id=r.company_id WHERE r.id=$1 AND x.user_id=$2 ${kind === 'orders' ? "AND r.status<>'draft'" : kind === 'invoices' ? "AND r.status<>'draft'" : ''} ${lock ? 'FOR UPDATE OF r' : ''}`,
      [c.v.uuid(id), user.id]
    )
  ).rows[0];
  if (!row) throw c.missing();
  return row;
}
export function publicRecord(kind, r) {
  const fields = {
    orders: [
      'id',
      'reference',
      'status',
      'terms',
      'total_paise',
      'billing_address',
      'service_address',
      'expected_date',
      'acceptance_mode',
      'customer_confirmed_at',
      'confirmed_at',
      'fulfilment_reference',
      'revision',
      'created_at'
    ],
    projects: [
      'id',
      'reference',
      'name',
      'status',
      'location',
      'scope',
      'equipment',
      'capacity',
      'scheduled_date',
      'completed_at',
      'completion_reference',
      'revision'
    ],
    invoices: ['id', 'reference', 'status', 'snapshot', 'total_paise', 'issue_date', 'due_date', 'revision'],
    service: [
      'id',
      'reference',
      'status',
      'issue',
      'priority',
      'follow_up',
      'warranty_terms',
      'warranty_reference',
      'created_at',
      'revision'
    ]
  };
  return Object.fromEntries(fields[kind].map((key) => [key, r[key]]));
}
