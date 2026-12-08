import {pathToFileURL} from 'node:url';
import {audit,pool,transaction} from '../server/db/pool.js';
import {definitionId,requireLocalDatabase} from './local-marketplace-seed.mjs';
import {seedOwnerWorkspace} from './demo-owner-workspace.mjs';
import {seedOwnerCommercial} from './demo-owner-commercial.mjs';
import {seedOwnerOperations} from './demo-owner-operations.mjs';
import {seedOwnerOffice} from './demo-owner-office.mjs';
import {seedOwnerImport} from './demo-owner-import.mjs';

const ownerEmail = 'owner@workspace-demo.example.invalid';
const companyName = 'MY SOLAR Demo Workspace';
const seedEvent = 'demo.owner_workspace_seeded';

export async function seedBusinessOwner(db) {
  requireLocalDatabase();
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [seedEvent]);
  const {rows:companies} = await db.query(`SELECT c.id,c.created_by,c.lifecycle,c.marketplace_status
    FROM companies c JOIN users u ON u.id=c.created_by
    JOIN company_memberships m ON m.company_id=c.id AND m.user_id=u.id
    WHERE u.email=$1 AND u.account_type='business' AND u.status='active'
      AND c.name=$2 AND c.business_email=$1 AND m.role_id='owner' AND m.status='active' FOR UPDATE OF c`,
    [ownerEmail,companyName]);
  if (companies.length !== 1) throw new Error(`Expected one registered local business owner ${ownerEmail} with company "${companyName}".`);
  const company = companies[0];
  const ids = label => definitionId('owner-workspace/' + company.id + '/' + label);
  const context = {
    companyId:company.id, ownerId:company.created_by, lifecycle:company.lifecycle, marketplaceStatus:company.marketplace_status,
    staff:{}, customerId:ids('customer'), productId:ids('product/panel'), quotationId:ids('quotation/rooftop'), contactId:ids('contact/customer'), ids
  };
  const alreadySeeded = (await db.query('SELECT 1 FROM audit_events WHERE company_id=$1 AND action=$2',
    [company.id,seedEvent])).rowCount > 0;
  if (!alreadySeeded) {
    if (!['draft','onboarding'].includes(company.lifecycle)
      || (await db.query('SELECT 1 FROM company_subscriptions WHERE company_id=$1',[company.id])).rowCount) {
      throw new Error('This fixture requires the original unactivated local demo workspace.');
    }
    await seedOwnerWorkspace(db,context);
    await seedOwnerCommercial(db,context);
    await seedOwnerOperations(db,context);
    await seedOwnerOffice(db,context);
    await audit(db,{actor:context.ownerId,company:company.id,action:seedEvent,target:company.id,metadata:{fixtureVersion:1}});
  }
  await seedOwnerImport(db,context);
  return {company:companyName,alreadySeeded};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    requireLocalDatabase();
    const result = await transaction(seedBusinessOwner);
    console.log(result.company + (result.alreadySeeded ? ' already contains the owner demo. Existing edits were retained.' : ' is ready with owner demo data.'));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
