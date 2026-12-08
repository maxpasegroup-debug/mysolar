import * as v from '../../validation.js';
import { HttpError } from '../../errors.js';
import { withPlatform } from '../platform/index.js';
import { audit } from '../../db/pool.js';
import { healthSnapshot } from '../../models/business/operations-health.js';

export async function getOperationsHealth(req, res) {
  return res.json(await withPlatform(req, 'platform.audit.read', healthSnapshot));
}

export async function getMail(req, res) {
  return res.json(
    await withPlatform(req, 'platform.audit.read', async (db) => ({
      items: (
        await db.query(
          'SELECT id,kind,status,attempts,available_at,expires_at,last_code,created_at FROM mail_jobs ORDER BY created_at DESC LIMIT 100'
        )
      ).rows,
      notice:
        'No addresses, tokens or mail content are exposed. Accepted means SMTP acceptance, not recipient receipt.'
    }))
  );
}

export async function postMailById(req, res) {
  v.body(req.body, ['action', 'reason']);
  const action = v.choice(req.body.action, ['retry', 'cancel'], 'mail operation'),
    reason = v.text(req.body.reason, 'reason', 300, 10);
  res.json(
    await withPlatform(req, 'platform.settings.manage', async (db, ctx) => {
      const id = v.uuid(req.params.id),
        j = (
          await db.query(
            'SELECT status,payload IS NOT NULL AS has_payload,expires_at FROM mail_jobs WHERE id=$1 FOR UPDATE',
            [id]
          )
        ).rows[0];
      if (!j || !['pending', 'retry'].includes(j.status) || Date.parse(j.expires_at) <= Date.now())
        throw new HttpError(
          409,
          'MAIL_NOT_RETRYABLE',
          'Only unexpired pending or retry jobs can be changed. Expired or exhausted security messages require a fresh user request.'
        );
      if (action === 'retry' && !j.has_payload)
        throw new HttpError(
          409,
          'MAIL_NOT_RETRYABLE',
          'Request a fresh message through its original authorized workflow.'
        );
      await db.query(
        action === 'retry'
          ? "UPDATE mail_jobs SET available_at=now(),status='retry' WHERE id=$1"
          : "UPDATE mail_jobs SET status='cancelled',payload=NULL,finished_at=now(),last_code='OPERATOR_CANCELLED' WHERE id=$1",
        [id]
      );
      await audit(db, {
        actor: ctx.userId,
        action: 'operations.mail_' + action,
        target: id,
        metadata: { previous: j.status, reason }
      });
      return {
        message:
          action === 'retry'
            ? 'Retry scheduled. Current access and token validity will be checked again before sending.'
            : 'Queued mail cancelled. No delivery is implied.'
      };
    })
  );
}
