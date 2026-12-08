import {createHash, randomBytes} from 'node:crypto';
import {audit} from '../server/db/pool.js';
import {reminders} from '../server/automation/catalogue.js';

export async function seedOwnerOffice(db,{companyId,ownerId,staff,ids}) {
  const brand = (await db.query(`SELECT public_name,logo_url,primary_color,secondary_color,accent_color,public_email,public_phone
    FROM company_branding WHERE company_id=$1`, [companyId])).rows[0];
  const page = {
    title: 'Rooftop solar in Kochi', introduction: 'Meet our local installation and maintenance team.',
    about: 'We supply panels, survey rooftops and coordinate installation across Ernakulam. This is a sample company profile.', brand
  };
  await db.query(`INSERT INTO website_versions(id,company_id,template,content,created_by)
    VALUES ($1,$2,'clean',$3,$4)`, [ids('website'),companyId,page,ownerId]);
  await db.query(`INSERT INTO company_websites(company_id,draft_version_id) VALUES ($1,$2)`, [companyId,ids('website')]);

  // Keep external delivery off. Owners can edit schedules in the reminders screen.
  for (const kind of Object.keys(reminders)) {
    await db.query(`INSERT INTO automation_rules(id,company_id,kind,enabled,customers,hour_ist,lead_days,approved_by,approved_at,reason)
      VALUES ($1,$2,$3,$4,false,10,$5,$6,CASE WHEN $4 THEN now() ELSE NULL END,$7)`,
      [ids('reminder/' + kind),companyId,kind,kind === 'task',kind === 'quotation' ? 2 : 0,
        kind === 'task' ? ownerId : null,kind === 'task' ? 'Demo in-app schedule for assigned task deadlines.' : '']);
  }
  await db.query(`INSERT INTO company_partner_relationships
    (id,company_id,partner_name,email,token_hash,expires_at,invited_by,assignee_id,notes)
    VALUES ($1,$2,'Marina Solar Services (Demo)','partners@marina.example.invalid',$3,now()+interval '14 days',$4,$5,
    'Discuss field support for rooftop installations in Ernakulam.')`,
    [ids('partner'),companyId,randomBytes(32).toString('hex'),ownerId,staff.sales]);
  await audit(db,{actor:ownerId,company:companyId,action:'partner.invited',target:ids('partner'),metadata:{demo:true}});
  for (const [key,message] of [
    ['consultation','Sample enquiry about a branded website for Kochi installations.'],
    ['sales-booster','Sales Booster request: Sample enquiry about tracking new rooftop installation leads.']
  ]) {
    const fingerprint = createHash('sha256').update(JSON.stringify([message,'email',ownerId])).digest('hex');
    await db.query(`INSERT INTO white_label_requests(id,company_id,user_id,operation_key,fingerprint,message,contact_preference,request_kind)
      VALUES ($1,$2,$3,$4,$5,$6,'email',$7)`,
      [ids(key),companyId,ownerId,ids('request/' + key),fingerprint,message,key === 'sales-booster' ? 'sales_booster' : 'branding']);
  }
  for (const [kind,key,message] of [
    ['tasks','task/date','Confirm the visit window before the site survey.'],
    ['orders','order/draft','A quotation is ready for order confirmation.'],
    ['leads','lead/library','Harbour Reading Room is waiting for a survey follow-up.'],
    ['funding','funding/loan','The rooftop loan file is ready for your review.']
  ]) {
    await db.query(`INSERT INTO operations_notifications(id,company_id,user_id,record_type,record_id,message)
      VALUES ($1,$2,$3,$4,$5,$6)`, [ids('update/' + key),companyId,ownerId,kind,ids(key),message]);
  }
}
