import { Router } from 'express';
import { config } from './config.js';
import { requireUser, csrf } from './auth/sessions.js';
import { transaction } from './db/pool.js';
import { enqueueMail } from './mail-queue.js';
import { billingConfiguration } from './commercial/razorpay.js';
import * as controller from './controllers/business/operations-health.js';
import { healthSnapshot } from './models/business/operations-health.js';
export { healthSnapshot } from './models/business/operations-health.js';

export async function monitorTick({availability=null}={}){return transaction(async db=>{if(!(await db.query('SELECT pg_try_advisory_xact_lock(203923424) AS acquired')).rows[0].acquired)return {state:'busy'};const s=await healthSnapshot(db),worker=s.heartbeats.find(x=>x.name==='razorpay_webhooks'),conditions={DATABASE_CAPACITY:BigInt(s.database.bytes)>BigInt(config.dbWarningBytes),CONNECTION_CAPACITY:s.database.connections>=s.database.max_connections*.8,ERROR_BURST:s.errorsLast15Minutes>=10,MAIL_FAILURE:s.mail.some(x=>x.status==='dead'&&x.count>0),REMINDER_WORKER_STALE:!s.reminders?.last_finished_at||Date.parse(s.reminders.last_finished_at)<Date.now()-300000,...(billingConfiguration().available?{RAZORPAY_WEBHOOK_WORKER_STALE:!worker||Date.parse(worker.last_at)<Date.now()-120000}:{}),...(availability?{WEB_UNAVAILABLE:availability.health!==200,APP_NOT_READY:availability.ready!==200}:{})};for(const [code,active]of Object.entries(conditions)){const previous=(await db.query('SELECT * FROM operational_incidents WHERE code=$1 FOR UPDATE',[code])).rows[0];await db.query('INSERT INTO operational_incidents(code,active) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET active=excluded.active,last_changed_at=CASE WHEN operational_incidents.active<>excluded.active THEN now() ELSE operational_incidents.last_changed_at END',[code,active]);if(active&&s.alertingConfigured&&(!previous?.active||!previous.last_alert_at||Date.parse(previous.last_alert_at)<Date.now()-86400000)){await enqueueMail(db,{kind:'operations',email:config.opsAlertRecipient,subject:'MY Solar operations alert: '+code,text:'An operational threshold was reached: '+code+'. Review the protected operations screen. No private business records are included.',expiresAt:new Date(Date.now()+3600000)});await db.query('UPDATE operational_incidents SET last_alert_at=now() WHERE code=$1',[code]);}}await db.query("INSERT INTO process_heartbeats(name,last_at,last_status) VALUES('monitor',now(),'checked') ON CONFLICT(name) DO UPDATE SET last_at=now(),last_status='checked'");return {conditions,alerts:s.alertingConfigured?'queued when required':'disabled; no alerts sent'};});}
export const operationsHealth=Router();
operationsHealth.use(requireUser);
operationsHealth.get('/',controller.getOperationsHealth);
operationsHealth.get('/mail',controller.getMail);
operationsHealth.post('/mail/:id',csrf,controller.postMailById);
