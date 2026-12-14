import { randomBytes } from 'node:crypto';
import { hashPassword } from '../server/auth/security.js';
import { features } from '../server/commercial/policy.js';
import { terms } from '../server/commercial/validation.js';
import { validateSetupPlan, saveSetupPlan } from '../server/setup/sia-plan.js';
import { staffDetails } from '../server/setup/staff.js';
import { ensureSeedPublisher } from './local-marketplace-seed.mjs';

const reason = 'Fictional local owner workspace for testing. No payment was collected.';
const team = {
  sales: 'Maya Thomas', supervisor: 'Arun Nair', field_engineer: 'Neha Roy',
  inventory_manager: 'Deepak Menon', accounts: 'Tara Joseph', auditor: 'Vivek Shah',
  part_time_sales: 'Anita Paul'
};

// The owner already has a registered login. The other identities are assignment
// and customer fixtures with unissued, independently generated credentials.
async function createPerson(db, id, name, email, accountType) {
  const hash = await hashPassword(randomBytes(32).toString('base64url'));
  await db.query(`INSERT INTO users(id,email,display_name,password_hash,account_type)
    VALUES ($1,$2,$3,$4,$5)`, [id,email,name,hash,accountType]);
  await db.query(`INSERT INTO customer_profiles(user_id,city) VALUES ($1,'Kochi')`, [id]);
}

export async function enableLocalPlan(db, {companyId, ids}, actor) {
  // Keep existing plan definitions intact. A new local definition stays out of the purchasable catalogue.
  let plan = (await db.query(`SELECT p.id,v.id AS version_id,v.terms FROM commercial_plans p
    LEFT JOIN commercial_plan_versions v ON v.id=p.current_version_id WHERE p.code='pro' FOR UPDATE OF p`)).rows[0];
  if (!plan) {
    const planTerms = terms({
      name: 'Local demo PRO', description: reason, price: '0', currency: 'INR', taxMode: 'exempt',
      taxRate: '0', interval: 'annual', trialDays: 0, effectiveFrom: new Date().toISOString(),
      effectiveTo: null, support: '', features: Object.fromEntries(Object.keys(features).map(key => [key,key !== 'custom_domain'])),
      limits: {team: null, publishedOffers: null, siaDaily: 100, siaMonthly: 1000}
    });
    plan = {id: ids('plan'), version_id: ids('plan-version'), terms: planTerms};
    await db.query("INSERT INTO commercial_plans(id,code,status,created_by) VALUES ($1,'pro','inactive',$2)", [plan.id,actor]);
    await db.query(`INSERT INTO commercial_plan_versions(id,plan_id,version,terms,created_by,reason)
      VALUES ($1,$2,1,$3,$4,$5)`, [plan.version_id,plan.id,plan.terms,actor,reason]);
    await db.query('UPDATE commercial_plans SET current_version_id=$2 WHERE id=$1', [plan.id,plan.version_id]);
  }
  if (!plan.version_id) throw new Error('The existing local PRO plan has no terms to assign.');
  const subscription = ids('subscription');
  const result = await db.query(`INSERT INTO company_subscriptions
    (id,company_id,plan_id,plan_version_id,terms,setup_terms,settings_version_id,status,start_at,end_at,created_by,reason)
    SELECT $1,$2,$3,$4,$5,data->'setupFee',id,'active',now(),now()+interval '1 year',$6,$7
    FROM commercial_settings_versions WHERE effective_at<=now() ORDER BY effective_at DESC,id DESC LIMIT 1`,
    [subscription,companyId,plan.id,plan.version_id,plan.terms,actor,reason]);
  if (!result.rowCount) throw new Error('Commercial settings are missing. Run the database migrations first.');
  await db.query('INSERT INTO company_commercial_state(company_id,current_subscription_id) VALUES ($1,$2)', [companyId,subscription]);
  await db.query(`INSERT INTO commercial_subscription_events(company_id,subscription_id,actor_id,action,new_values,reason)
    VALUES ($1,$2,$3,'assigned','{"status":"active","activationSource":"manual_administration"}',$4)`, [companyId,subscription,actor,reason]);
}

export async function seedOwnerWorkspace(db, context) {
  const {companyId,ownerId,customerId,ids,staff} = context;
  const actor = await ensureSeedPublisher(db);
  await enableLocalPlan(db, context, actor);
  const company = (await db.query(`UPDATE companies SET lifecycle='active',marketplace_status='approved',
    storefront_published=true,revision=revision+1,updated_at=now() WHERE id=$1 RETURNING revision`, [companyId])).rows[0];
  for (const [kind,from,to] of [['lifecycle',context.lifecycle,'active'],['marketplace',context.marketplaceStatus,'approved']]) {
    await db.query(`INSERT INTO company_reviews(company_id,actor_user_id,kind,previous_state,new_state,reason,revision)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [companyId,actor,kind,from,to,reason,company.revision]);
  }
  await db.query(`UPDATE company_profiles SET business_type='both',business_preset='both',primary_contact='Demo Business Owner',
    address='14 Demo Park Road',state='Kerala',district='Ernakulam',pin_code='682001' WHERE company_id=$1`, [companyId]);
  await db.query(`UPDATE company_branding SET description='Fictional Kochi team supplying and installing rooftop solar systems.',
    welcome_text='Solar for homes and businesses in Ernakulam',public_email='office@workspace-demo.example.invalid',
    primary_color='#111111',secondary_color='#E6E3DE',accent_color='#F4F45E' WHERE company_id=$1`, [companyId]);
  await db.query(`INSERT INTO company_service_areas(id,company_id,scope,label,state,district,state_key,district_key)
    VALUES ($1,$2,'district','Ernakulam, Kerala','Kerala','Ernakulam','kerala','ernakulam') ON CONFLICT DO NOTHING`, [ids('coverage'),companyId]);
  await db.query(`UPDATE company_business_profiles SET services=ARRAY['solar_panels','inverters','batteries','rooftop_installation','maintenance'],
    rooftop_available=true,service_areas=ARRAY['Ernakulam, Kerala'],marketplace_requested=true WHERE company_id=$1`, [companyId]);
  await db.query(`UPDATE company_onboarding SET profile_saved_at=now(),brand_saved_at=now(),business_saved_at=now(),submitted_at=now()
    WHERE company_id=$1`, [companyId]);
  await db.query(`INSERT INTO company_setup_choices(company_id,offers_mode,team_mode,opening_mode,communications_reviewed,updated_by)
    VALUES ($1,'use_offers','invite_team','reviewed',true,$2) ON CONFLICT DO NOTHING`, [companyId,ownerId]);
  const plan = validateSetupPlan({
    website: '', emergencyContact: '+12025550125', whatsapp: '+12025550125', products: ['solar_panels','inverters','installation','maintenance'],
    otherProducts: '', team: ['sales_executive','supervisor','engineer','warehouse','accountant','auditor'].map(role => ({role,count: role === 'sales_executive' ? 2 : 1}))
  });
  if (!(await db.query('SELECT 1 FROM company_workspace_plans WHERE company_id=$1', [companyId])).rowCount) {
    await saveSetupPlan(db, companyId, ownerId, plan);
  }
  await createPerson(db, customerId, 'Diya Menon (Demo)', 'customer@owner-fixtures.example.invalid', 'customer');
  for (const [role,name] of Object.entries(team)) {
    const id = staff[role] = ids('user/' + role);
    await createPerson(db, id, name, role + '@owner-fixtures.example.invalid', 'business');
    const details = role === 'part_time_sales' ? staffDetails({name,state:'Kerala',city:'Kochi',territory:'Ernakulam'},role) : {};
    await db.query(`INSERT INTO company_memberships(id,company_id,user_id,role_id,staff_details)
      VALUES ($1,$2,$3,$4,$5)`, [ids('membership/' + role),companyId,id,role,details]);
  }
  const manager = ids('membership/supervisor');
  await db.query("INSERT INTO company_teams(id,company_id,name,manager_id) VALUES ($1,$2,'Kochi operations',$3)", [ids('team'),companyId,manager]);
  await db.query(`UPDATE company_memberships SET team_id=$2,reporting_manager_id=CASE WHEN id=$3 THEN NULL ELSE $3::uuid END
    WHERE company_id=$1 AND user_id=ANY($4::uuid[])`, [companyId,ids('team'),manager,Object.values(staff)]);
}
