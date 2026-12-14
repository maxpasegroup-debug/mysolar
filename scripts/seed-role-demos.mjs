import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { audit, pool, transaction } from '../server/db/pool.js';
import { createIdentity } from '../server/auth/registration.js';
import { hashPassword } from '../server/auth/security.js';
import { hashPin } from '../server/auth/pin-security.js';
import { config } from '../server/config.js';
import { definitionId, requireLocalDatabase, ensureSeedPublisher, insertDemoCompany } from './local-marketplace-seed.mjs';
import { seedOrdersAndProjects } from './demo-customer-orders-projects.mjs';
import { seedCustomerInvoicesAndService } from './demo-customer-invoices-service.mjs';
import { enableLocalPlan } from './demo-owner-workspace.mjs';
import { seedSalesExamples } from './role-demo-sales.mjs';
import { seedRequest } from './seed-customer-quotations.mjs';
import { readFile } from 'node:fs/promises';

const total = 108;
const namespace = 'role-showcase-v1';
const id = key => definitionId(namespace + '/' + key);
const mobile = '+12025550186';
const companyName = 'Harbour Solar Studio (Demo)';
const location = {city:'Kochi', state:'Kerala', district:'Ernakulam'};
const emails = Object.fromEntries(['customer','owner','admin'].map(role => [role, role + '@harbour-demo.example.invalid']));

async function seed(db) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [namespace]);
  if ((await db.query('SELECT 1 FROM audit_events WHERE action=$1 AND target_id=$2', ['demo.role_showcase_created',id('company')])).rowCount) {
    return {alreadySeeded:true};
  }
  if (!config.localPinSignup) throw new Error('The existing local PIN flow must be enabled.');
  const actors = {}, credentials = {};
  for (const [role,email] of Object.entries(emails)) {
    const password = randomBytes(18).toString('base64url');
    actors[role] = await createIdentity(db, {name:'Harbour Demo ' + role, email,
      accountType:role === 'customer' ? 'customer' : 'business', passwordHash:await hashPassword(password)});
    credentials[role] = {email,password};
  }
  let pin;
  do { pin = String(randomInt(100000,1000000)); } while (/^(\d)\1{5}$/.test(pin) || '0123456789012345'.includes(pin) || '9876543210987654'.includes(pin));
  await db.query('INSERT INTO mobile_credentials(user_id,mobile,pin_hash) VALUES ($1,$2,$3)',[actors.customer,mobile,await hashPin(pin)]);
  await audit(db,{actor:actors.customer,target:actors.customer,action:'auth.local_pin_signup'});
  credentials.customer = {mobile,pin};
  await db.query('INSERT INTO platform_admin_grants(user_id,reason) VALUES ($1,$2)',[actors.admin,'Requested local role showcase administrator']);
  await audit(db,{action:'platform.admin_grant',target:actors.admin,metadata:{reason:namespace,operatorEvent:randomUUID()}});
  const companyId=id('company'), contactId=id('contact');
  const publisher=await ensureSeedPublisher(db);
  await insertDemoCompany(db,publisher,actors.owner,{...location,id:companyId,name:companyName,email:emails.owner,
    type:'both',services:['rooftop_installation','solar_panels','maintenance'],coverage:'Ernakulam, Kerala',
    description:'Fictional local solar installation workspace.',reason:'Local demonstration listing.',membershipId:id('membership'),areaId:id('area')});
  await enableLocalPlan(db,{companyId,ids:id},publisher);
  const customer={id:actors.customer,display_name:'Harbour Demo customer'};
  await db.query('INSERT INTO company_contacts(id,company_id,user_id,kind,name,email) VALUES ($1,$2,$3,\'individual\',$4,$5)',
    [contactId,companyId,customer.id,customer.display_name,emails.customer]);
  const vendor=(await db.query('SELECT * FROM marketplace_vendors WHERE id=$1',[companyId])).rows[0];
  const chains=await seedOrdersAndProjects(db,{companyId,contactId,customer,actorId:actors.owner,companyName,city:location.city,siteCount:total});
  await seedCustomerInvoicesAndService(db,customer,chains);
  for (const {number} of chains) {
    await seedRequest(db,customer,actors.owner,vendor,location,number%4,number,Date.now(),'Demo rooftop '+number);
  }
  // Named transaction-local settings keep all bulk inserts scoped to these new fixtures.
  for(const [key,value] of Object.entries({...actors,company:companyId,contact:contactId,total:String(total)})) {
    await db.query('SELECT set_config($1,$2,true)', ['demo.'+key,value]);
  }
  await db.query(await readFile(new URL('./role-demo-records.sql',import.meta.url),'utf8'));
  await audit(db,{actor:actors.admin,target:companyId,action:'demo.role_showcase_created',metadata:{recordsPerList:total}});
  return credentials;
}
try {
  requireLocalDatabase();
  if(process.env.NODE_ENV!=='development') throw new Error('Only a local development database is supported.');
  const credentials = await transaction(async db => {
    const result = await seed(db);
    const companyId = id('company');
    if (!(await db.query('SELECT 1 FROM audit_events WHERE action=$1 AND target_id=$2',['demo.role_showcase_team_seeded',companyId])).rowCount) {
      const {rows:[workspace]} = await db.query('SELECT id,created_by FROM companies WHERE id=$1 AND business_email=$2',[companyId,emails.owner]);
      if (!workspace) throw new Error('Missing local demo workspace.');
      await db.query('SELECT set_config($1,$2,true)', ['demo.company',companyId]);
      await db.query(await readFile(new URL('./role-demo-team.sql',import.meta.url),'utf8'));
      await audit(db,{actor:workspace.created_by,target:companyId,action:'demo.role_showcase_team_seeded'});
    }
    if (!(await db.query('SELECT 1 FROM audit_events WHERE action=$1 AND target_id=$2',['demo.role_showcase_sales_seeded',companyId])).rowCount) {
      const {rows:[workspace]} = await db.query('SELECT created_by FROM companies WHERE id=$1 AND business_email=$2',[companyId,emails.owner]);
      await seedSalesExamples(db,companyId,workspace.created_by);
    }
    return result;
  });
  console.log(JSON.stringify(credentials));
} finally {await pool.end();}
