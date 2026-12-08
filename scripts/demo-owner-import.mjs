import { createHash } from 'node:crypto';
import { createContact } from '../server/models/operations/crm.js';
import { companyPermissions } from '../server/permissions.js';
import { audit } from '../server/db/pool.js';
import { requireLocalDatabase } from './local-marketplace-seed.mjs';

export async function seedOwnerImport(db, { companyId, ownerId, ids }) {
  requireLocalDatabase();
  const id = ids('import/customer-directory');
  // A rolled-back batch is also final. Never restore a customer removed by an owner.
  if ((await db.query('SELECT id FROM import_batches WHERE id=$1 AND company_id=$2 AND user_id=$3',
    [id, companyId, ownerId])).rowCount) return id;
  const { rows: [owner] } = await db.query(`SELECT c.lifecycle,m.role_id FROM companies c JOIN company_memberships m
    ON m.company_id=c.id AND m.user_id=c.created_by WHERE c.id=$1 AND m.user_id=$2 AND m.role_id='owner' AND m.status='active'`,
  [companyId, ownerId]);
  if (!owner) throw new Error('The demo import requires its workspace owner.');
  const data = { operationKey: ids('import/customer-directory/row'), kind: 'business', name: 'Lagoon Pottery Studio (Demo)',
    email: 'pottery@owner-demo.invalid', phone: '', billingAddress: 'Market Lane, Kochi', serviceAddress: 'Market Lane, Kochi' };
  const rows = [{ row: 2, status: 'ready', message: 'Ready to create', data }];
  const result = await createContact(db, { companyId, userId: ownerId, lifecycle: owner.lifecycle,
    permissions: await companyPermissions(db, owner.role_id, companyId, ownerId) }, data);
  await db.query(`INSERT INTO import_batches(id,company_id,user_id,kind,digest,rows,status,results)
    VALUES ($1,$2,$3,'contacts',$4,$5,'completed',$6)`, [id, companyId, ownerId,
    createHash('sha256').update(JSON.stringify(rows)).digest('hex'), JSON.stringify(rows), JSON.stringify([result])]);
  await audit(db, { actor: ownerId, company: companyId, action: 'crm.import_confirmed', target: id,
    metadata: {kind: 'contacts', count: 1} });
  return id;
}
