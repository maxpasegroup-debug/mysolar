import { config } from '../../config.js';

export async function healthSnapshot(db) {
  const database = (
    await db.query(
      "SELECT pg_database_size(current_database())::text AS bytes,(SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database()) AS connections,current_setting('max_connections')::int AS max_connections"
    )
  ).rows[0];
  const heartbeats = (await db.query('SELECT name,last_at,last_status FROM process_heartbeats ORDER BY name'))
    .rows;
  const reminders =
    (
      await db.query(
        "SELECT last_finished_at,last_status FROM automation_worker_state WHERE worker='reminders'"
      )
    ).rows[0] || null;
  const mail = (await db.query('SELECT status,count(*)::int AS count FROM mail_jobs GROUP BY status')).rows;
  const errors = (
    await db.query(
      "SELECT count(*)::int AS count FROM operational_events WHERE created_at>now()-interval '15 minutes'"
    )
  ).rows[0].count;
  return {
    asOf: new Date().toISOString(),
    release: config.releaseId,
    database,
    heartbeats,
    reminders,
    mail,
    errorsLast15Minutes: errors,
    alertingConfigured:
      config.opsAlertsEnabled &&
      Boolean(config.opsAlertRecipient) &&
      config.mailEnabled &&
      Boolean(config.dataEncryptionKey),
    notice:
      'Database size is not a bill. Heartbeats are recorded process evidence, not proof of inbox delivery or production acceptance.'
  };
}
