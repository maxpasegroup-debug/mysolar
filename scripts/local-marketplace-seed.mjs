import { createHash } from 'node:crypto';
import { normalize } from '../server/marketplace/validation.js';

export function requireLocalDatabase() {
  const host = new URL(process.env.DATABASE_URL).hostname;
  if (process.env.NODE_ENV==='production' || !['localhost','127.0.0.1','[::1]'].includes(host)) {
    throw new Error('Demo marketplace data can only be seeded in the local development database.');
  }
}

// Keep the existing catalogue namespace so previously seeded records retain their IDs.
export function definitionId(name) {
  const bytes = createHash('sha256').update('my-solar/reference-catalogue/' + name).digest();
  bytes[6] = (bytes[6] & 15) | 0x80;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const hex = bytes.subarray(0,16).toString('hex');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export async function ensureDemoUser(db, id, email, name, accountType) {
  const created = await db.query(`INSERT INTO users(id,email,display_name,password_hash,status,account_type)
    VALUES ($1,$2,$3,'disabled','disabled',$4) ON CONFLICT(id) DO NOTHING`,[id,email,name,accountType]);
  if (!created.rowCount) {
    const existing = await db.query(`SELECT id FROM users
      WHERE id=$1 AND email=$2 AND status='disabled' AND ($3::text IS NULL OR account_type=$3)`,[id,email,accountType]);
    if (!existing.rowCount) throw new Error('Demo user identifier is already in use.');
  }
}

export async function ensureSeedPublisher(db) {
  const id = definitionId('seed-publisher');
  await ensureDemoUser(db,id,'solar-catalogue@seed.invalid','Reference catalogue import',null);
  return id;
}

export async function insertDemoCompany(db, actor, owner, company) {
  const {id,name,city,state,district,email,description,type,services,coverage,reason,membershipId,areaId} = company;
  const created = await db.query(`INSERT INTO companies
    (id,name,city,business_email,created_by,lifecycle,marketplace_status,storefront_published)
    VALUES ($1,$2,$3,$4,$5,'active','approved',true) ON CONFLICT(id) DO NOTHING`,[id,name,city,email,owner]);
  if (!created.rowCount) {
    const existing = await db.query('SELECT id FROM companies WHERE id=$1 AND created_by=$2',[id,owner]);
    if (!existing.rowCount) throw new Error('Demo company identifier is already in use.');
    return false;
  }

  await db.query(`INSERT INTO company_memberships(id,company_id,user_id,role_id)
    VALUES ($1,$2,$3,'owner')`,[membershipId,id,owner]);
  await db.query(`UPDATE company_profiles SET state=$2,district=$3,business_type=$4
    WHERE company_id=$1`,[id,state,district,type]);
  await db.query(`UPDATE company_branding SET public_email=$2,description=$3,
    primary_color='#232729',secondary_color='#232729',accent_color='#D6EF8D' WHERE company_id=$1`,[id,email,description]);
  // Set the structured district first. The legacy service-area trigger reuses its label.
  await db.query(`INSERT INTO company_service_areas(id,company_id,scope,label,state,district,state_key,district_key)
    VALUES ($1,$2,'district',$3,$4,$5,$6,$7)`,[areaId,id,coverage,state,district,normalize(state),normalize(district)]);
  await db.query(`UPDATE company_business_profiles SET service_areas=ARRAY[$2::text],services=$3,
    rooftop_available=$4,marketplace_requested=true WHERE company_id=$1`,[id,coverage,services,services.includes('rooftop_installation')]);
  await db.query(`INSERT INTO company_reviews(company_id,actor_user_id,kind,previous_state,new_state,reason,revision)
    VALUES ($1,$2,'marketplace','pending','approved',$3,1)`,[id,actor,reason]);
  return true;
}
