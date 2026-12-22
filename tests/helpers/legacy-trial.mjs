import { randomUUID } from "node:crypto";

// Migration 050 keeps existing trials readable. Current API entry points cannot issue one.
export async function seedHistoricalTrial(db, companyId, planId, actorId) {
  const id = randomUUID();
  await db.query("BEGIN");
  try {
    await db.query(
      `UPDATE company_subscriptions SET status='cancelled', revision=revision+1
      WHERE id=(SELECT current_subscription_id FROM company_commercial_state WHERE company_id=$1)`,
      [companyId],
    );
    await db.query(
      `INSERT INTO company_subscriptions
      (id,company_id,plan_id,plan_version_id,terms,setup_terms,settings_version_id,status,start_at,end_at,trial_granted,created_by,reason)
      SELECT $1,$2,p.id,v.id,v.terms,s.data->'setupFee',s.id,'trial',now()-interval '1 day',now()+interval '6 days',true,$4,'Historical seven-day fixture'
      FROM commercial_plans p JOIN commercial_plan_versions v ON v.id=p.current_version_id
      CROSS JOIN LATERAL (SELECT id,data FROM commercial_settings_versions WHERE effective_at<=now() ORDER BY effective_at DESC,id DESC LIMIT 1) s
      WHERE p.id=$3`,
      [id, companyId, planId, actorId],
    );
    await db.query(
      `INSERT INTO company_commercial_state(company_id,current_subscription_id) VALUES($1,$2)
      ON CONFLICT(company_id) DO UPDATE SET current_subscription_id=excluded.current_subscription_id,revision=company_commercial_state.revision+1`,
      [companyId, id],
    );
    await db.query("COMMIT");
    return id;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}
