import { audit, pool, transaction } from '../server/db/pool.js';
import { seedOrdersAndProjects } from './demo-customer-orders-projects.mjs';
import { seedCustomerInvoicesAndService } from './demo-customer-invoices-service.mjs';
import { definitionId, requireLocalDatabase } from './local-marketplace-seed.mjs';

async function seed(db) {
  const { rows: [customer] } = await db.query(`SELECT u.id, u.display_name FROM users u
    JOIN mobile_credentials m ON m.user_id=u.id
    WHERE m.mobile='+12025550164' AND u.display_name='Solar Test Customer'
      AND u.email LIKE '%@example.invalid' AND u.account_type='customer' AND u.status='active'
    FOR UPDATE OF u`);
  if (!customer) throw new Error('The local Solar Test Customer ending in 0164 is required.');

  const companyId = definitionId('directory/company/Kerala/Ernakulam/Kochi');
  const actorId = definitionId('directory/owner');
  const { rows: [company] } = await db.query(`SELECT c.name,c.city FROM companies c
    JOIN company_memberships m ON m.company_id=c.id AND m.user_id=c.created_by
    JOIN users u ON u.id=m.user_id
    WHERE c.id=$1 AND u.id=$2 AND u.email='directory-owner@seed.invalid' AND u.status='disabled'
      AND m.role_id='owner' AND m.status='active'`, [companyId, actorId]);
  if (!company) throw new Error('Run npm run db:seed:companies to create the local Kochi demo installer.');

  await db.query(`INSERT INTO company_contacts (id, company_id, user_id, kind, name)
    VALUES ($1,$2,$3,'individual',$4)
    ON CONFLICT (company_id,user_id) WHERE user_id IS NOT NULL DO NOTHING`, [
    definitionId('customer-operations/' + customer.id + '/' + companyId + '/contact'),
    companyId, customer.id, customer.display_name
  ]);
  const { rows: [contact] } = await db.query(
    'SELECT id FROM company_contacts WHERE company_id=$1 AND user_id=$2', [companyId, customer.id]
  );

  const chains = await seedOrdersAndProjects(db, {
    customer, companyId, actorId, contactId: contact.id, companyName: company.name, city: company.city
  });
  const { invoices, service } = await seedCustomerInvoicesAndService(db, customer, chains);
  const counts = {
    orders: chains.filter(chain => chain.orderAdded).length,
    projects: chains.filter(chain => chain.projectAdded).length,
    invoices, service
  };
  if (Object.values(counts).some(Boolean)) {
    await audit(db, { actor: actorId, company: companyId, target: contact.id,
      action: 'operations.demo_records_seeded', metadata: counts });
  }
  return counts;
}

try {
  requireLocalDatabase();
  const { orders, projects, invoices, service } = await transaction(seed);
  console.log(`Added ${orders} orders, ${projects} installations, ${invoices} invoices and ${service} service requests to Solar Test Customer.`);
} finally {
  await pool.end();
}
