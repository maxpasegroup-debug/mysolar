import { pool, transaction } from '../server/db/pool.js';
import { definitionId, requireLocalDatabase } from './local-marketplace-seed.mjs';

const samples = [
  { action: 'distributor_viewed', count: 3,
    message: row => `${row.seller} viewed your enquiry for ${row.title}.` },
  { action: 'quotation_issued', count: 4,
    message: row => `${row.seller} sent quotation ${row.reference} for ${row.title}.` },
  { action: 'quotation_revised', count: 3,
    message: row => `${row.seller} issued version ${row.version} of quotation ${row.reference}.` },
  { action: 'quotation_withdrawn', count: 2,
    message: row => `${row.seller} withdrew quotation ${row.reference} for ${row.title}.` }
];

async function seed(db) {
  const { rows: [customer] } = await db.query(`SELECT u.id FROM users u
    JOIN mobile_credentials m ON m.user_id=u.id
    WHERE m.mobile='+12025550164' AND u.display_name='Solar Test Customer'
      AND u.email LIKE '%@example.invalid' AND u.account_type='customer' AND u.status='active'
    FOR UPDATE OF u`);
  if (!customer) throw new Error('The local Solar Test Customer with the demo number ending in 0164 is required.');

  const updates = [];
  for (const sample of samples) {
    const { rows } = await db.query(`SELECT ev.id,ev.enquiry_id,ev.version_id,ev.created_at,
        e.title,r.vendor_snapshot->>'name' AS seller,q.reference,q.version
      FROM enquiry_events ev
      JOIN customer_enquiries e ON e.id=ev.enquiry_id
      JOIN enquiry_recipients r ON r.enquiry_id=e.id AND r.company_id=ev.company_id
      JOIN enquiry_quotations thread ON thread.enquiry_id=e.id AND thread.company_id=r.company_id
      LEFT JOIN quotation_versions q ON q.id=ev.version_id AND q.quotation_id=thread.id
      WHERE e.customer_id=$1 AND ev.customer_visible AND ev.action=$2
        AND (ev.version_id IS NULL OR q.id IS NOT NULL)
        AND EXISTS (SELECT 1 FROM audit_events seed
          WHERE seed.action='purchase.demo_quotation_seeded' AND seed.target_id=thread.id
            AND seed.actor_user_id=ev.actor_id AND ev.created_at<=seed.created_at)
      ORDER BY ev.created_at DESC,ev.id LIMIT $3`, [customer.id, sample.action, sample.count]);
    if (rows.length < sample.count) throw new Error('Run npm run db:seed:quotations to create the sample quotation history first.');
    for (const row of rows) updates.push({ ...row, message: sample.message(row) });
  }

  updates.sort((a, b) => b.created_at - a.created_at);
  let inserted = 0;
  for (const [index, update] of updates.entries()) {
    const id = definitionId('customer-notification/' + customer.id + '/' + update.id);
    // Only initialize the read state on insert so reruns preserve customer actions.
    const result = await db.query(`INSERT INTO workflow_notifications
      (id,user_id,enquiry_id,version_id,message,created_at,read_at)
      VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7::boolean THEN LEAST(now(),$6::timestamptz + interval '1 hour') END)
      ON CONFLICT (id) DO NOTHING`, [
      id, customer.id, update.enquiry_id, update.version_id, update.message, update.created_at, index >= 8
    ]);
    inserted += result.rowCount;
  }
  return inserted;
}

try {
  requireLocalDatabase();
  const added = await transaction(seed);
  console.log(`Added ${added} stored updates to Solar Test Customer.`);
} finally {
  await pool.end();
}
