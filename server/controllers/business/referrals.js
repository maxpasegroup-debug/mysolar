import { randomUUID, createHash } from 'node:crypto';
import { unseal } from '../../auth/sealed.js';
import { withCustomer } from '../../purchase/service.js';
import { withPlatform } from '../platform/index.js';
import { audit } from '../../db/pool.js';
import * as v from '../../validation.js';
import { badInput, HttpError } from '../../errors.js';
import { settings, rules } from '../../models/business/referrals.js';

export async function getMe(req, res) {
  v.body(req.query, []);
  res.json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => {
      const program = await settings(db);
      let code =
        (await db.query('SELECT code FROM customer_referral_codes WHERE user_id=$1', [user.id])).rows[0]
          ?.code || null;
      if (program.enabled && !code) {
        code = randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase();
        await db.query(
          'INSERT INTO customer_referral_codes(user_id,code) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING',
          [user.id, code]
        );
        code = (await db.query('SELECT code FROM customer_referral_codes WHERE user_id=$1', [user.id]))
          .rows[0].code;
      }
      const referrals = (
        await db.query(
          `SELECT r.id,r.status,r.outcome_reference,r.reward_amount_paise,r.payout_status,r.payout_reference,r.paid_at,r.review_reason,r.created_at,
 CASE WHEN r.referrer_user_id=$1 THEN 'referrer' ELSE 'referred' END AS role,
 CASE WHEN r.referrer_user_id=$1 THEN referred.display_name ELSE referrer.display_name END AS other_person,
 EXISTS(SELECT 1 FROM customer_referral_disputes d WHERE d.referral_id=r.id AND d.status='open') AS has_open_dispute
 FROM customer_referrals r JOIN users referrer ON referrer.id=r.referrer_user_id JOIN users referred ON referred.id=r.referred_user_id
 WHERE r.referrer_user_id=$1 OR r.referred_user_id=$1 ORDER BY r.created_at DESC LIMIT 100`,
          [user.id]
        )
      ).rows;
      return {
        program: {
          enabled: program.enabled,
          rewardAmountPaise: program.reward_amount_paise,
          payoutMethod: program.payout_method,
          rulesVersion: program.rules_version,
          rules,
          notice: program.enabled
            ? 'The referral reward is paid outside MY SOLAR. A payout is shown as recorded only after a staff member enters its reference.'
            : 'The programme is not open yet. No referral code or reward is available.'
        },
        code: program.enabled ? code : null,
        shareUrl: program.enabled && code ? '/register?ref=' + encodeURIComponent(code) : null,
        referrals
      };
    })
  );
}

export async function postByIdDispute(req, res) {
  v.body(req.body, ['message']);
  const message = v.text(req.body.message, 'dispute details', 1000, 10),
    id = v.uuid(req.params.id);
  res.status(201).json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => {
      const row = (
        await db.query(
          'SELECT * FROM customer_referrals WHERE id=$1 AND (referrer_user_id=$2 OR referred_user_id=$2) FOR UPDATE',
          [id, user.id]
        )
      ).rows[0];
      if (!row) throw new HttpError(404, 'NOT_FOUND', 'Referral record not found.');
      if (
        (
          await db.query("SELECT 1 FROM customer_referral_disputes WHERE referral_id=$1 AND status='open'", [
            id
          ])
        ).rowCount
      )
        throw new HttpError(409, 'DISPUTE_OPEN', 'A dispute is already open for this referral.');
      await db.query(
        'INSERT INTO customer_referral_disputes(id,referral_id,opened_by,message) VALUES($1,$2,$3,$4)',
        [randomUUID(), id, user.id, message]
      );
      await db.query(
        "UPDATE customer_referrals SET dispute_previous_status=status,status='disputed',payout_status=CASE WHEN payout_status='pending' THEN 'held' ELSE payout_status END,updated_at=now() WHERE id=$1",
        [id]
      );
      return {
        message: 'Dispute recorded. Referral review or unpaid reward is paused while MY SOLAR reviews it.'
      };
    })
  );
}

export async function getSettings(req, res) {
  v.body(req.query, []);
  res.json(
    await withPlatform(req, 'platform.referrals.read', async (db) => ({ program: await settings(db), rules }))
  );
}

export async function getOverview(req, res) {
  v.body(req.query, []);
  res.json(
    await withPlatform(req, 'platform.referrals.read', async (db) => ({
      program: await settings(db),
      rules,
      items: (
        await db.query(
          `SELECT r.id,r.status,r.outcome_reference,r.reward_amount_paise,r.payout_status,r.review_reason,(SELECT d.message FROM customer_referral_disputes d WHERE d.referral_id=r.id AND d.status='open' ORDER BY d.created_at DESC LIMIT 1) AS dispute_message,r.created_at,referrer.display_name AS referrer_name,referred.display_name AS referred_name,p.reference AS project_reference,p.name AS project_name,p.status AS project_status,p.completion_reference,m.status AS handover_status,m.evidence_reference AS handover_reference,(SELECT json_agg(json_build_object('id',f.id,'filename',f.filename) ORDER BY f.created_at DESC) FROM managed_files f WHERE f.record_kind='projects' AND f.record_id=p.id AND f.customer_visible AND f.deleted_at IS NULL) AS shared_files FROM customer_referrals r JOIN users referrer ON referrer.id=r.referrer_user_id JOIN users referred ON referred.id=r.referred_user_id LEFT JOIN installation_projects p ON p.id=r.outcome_project_id LEFT JOIN project_milestones m ON m.project_id=p.id AND m.company_id=p.company_id AND m.code='handover' WHERE r.status IN ('pending_review','disputed') OR (r.status='eligible' AND r.payout_status='pending') ORDER BY r.updated_at,r.id LIMIT 100`
        )
      ).rows
    }))
  );
}

export async function getByReferralIdFilesByFileId(req, res) {
  const referralId = v.uuid(req.params.referralId),
    fileId = v.uuid(req.params.fileId);
  const file = await withPlatform(
    req,
    'platform.referrals.read',
    async (db) =>
      (
        await db.query(
          "SELECT f.filename,f.mime,f.sha256,f.payload FROM customer_referrals r JOIN managed_files f ON f.record_kind='projects' AND f.record_id=r.outcome_project_id WHERE r.id=$1 AND f.id=$2 AND f.customer_visible AND f.deleted_at IS NULL",
          [referralId, fileId]
        )
      ).rows[0]
  );
  if (!file?.payload) throw new HttpError(404, 'NOT_FOUND', 'Shared handover evidence is unavailable.');
  const bytes = Buffer.from(unseal(file.payload), 'base64');
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256)
    throw new HttpError(503, 'FILE_UNAVAILABLE', 'File integrity could not be established.');
  res
    .set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
      'X-Robots-Tag': 'noindex'
    })
    .type(file.mime)
    .send(bytes);
}

export async function postSettings(req, res) {
  v.body(req.body, ['revision', 'enabled', 'rewardAmount', 'payoutMethod', 'reason', 'confirm']);
  const d = req.body;
  if (d.confirm !== true || typeof d.enabled !== 'boolean')
    throw badInput('Review and confirm the referral rules and settings.');
  const amountText =
    d.rewardAmount === '' || d.rewardAmount === null ? null : v.text(d.rewardAmount, 'reward amount', 20, 1);
  if (amountText !== null && !/^\d+(?:\.\d{1,2})?$/.test(amountText))
    throw badInput('Enter the reward in rupees with up to two decimal places.');
  const amount = amountText === null ? null : Math.round(Number(amountText) * 100);
  if (amount !== null && !Number.isSafeInteger(amount)) throw badInput('Reward amount is too large.');
  if (d.enabled && (!amount || amount <= 0 || d.payoutMethod !== 'manual_external'))
    throw badInput('Set a positive reward and manual external payout method before opening the programme.');
  const reason = v.text(d.reason, 'change reason', 300, 10);
  res.json(
    await withPlatform(req, 'platform.referrals.manage', async (db, ctx) => {
      const old = (await db.query('SELECT * FROM referral_program_control WHERE id=true FOR UPDATE')).rows[0];
      if (old.rules_version !== d.revision)
        throw new HttpError(409, 'REVISION_CHANGED', 'Refresh the referral settings before saving.');
      await db.query(
        'UPDATE referral_program_control SET enabled=$1,reward_amount_paise=$2,payout_method=$3,rules_version=rules_version+1,updated_by=$4,updated_at=now() WHERE id=true',
        [d.enabled, amount === null ? null : String(amount), d.enabled ? d.payoutMethod : null, ctx.userId]
      );
      await audit(db, {
        actor: ctx.userId,
        action: 'referrals.program_settings',
        metadata: { enabled: d.enabled, rewardAmount: amount, reason }
      });
      return {
        message: d.enabled
          ? 'Referral programme opened. Verify each completed installation handover before approving a reward.'
          : 'Referral programme paused. Existing referrals remain available for review.'
      };
    })
  );
}

export async function getReview(req, res) {
  v.body(req.query, []);
  res.json(
    await withPlatform(req, 'platform.referrals.read', async (db) => ({
      items: (
        await db.query(`SELECT r.*,referrer.display_name AS referrer_name,referred.display_name AS referred_name,p.reference AS project_reference,p.name AS project_name,p.status AS project_status,p.completion_reference,p.completed_at,
 (SELECT json_agg(json_build_object('filename',f.filename,'createdAt',f.created_at) ORDER BY f.created_at DESC) FROM managed_files f WHERE f.record_kind='projects' AND f.record_id=p.id AND f.customer_visible AND f.deleted_at IS NULL) AS shared_files
 FROM customer_referrals r JOIN users referrer ON referrer.id=r.referrer_user_id JOIN users referred ON referred.id=r.referred_user_id LEFT JOIN installation_projects p ON p.id=r.outcome_project_id WHERE r.status IN ('pending_review','disputed') ORDER BY r.updated_at,r.id LIMIT 100`)
      ).rows,
      program: await settings(db),
      rules
    }))
  );
}

export async function postByIdReview(req, res) {
  v.body(req.body, ['action', 'reference', 'reason', 'revision', 'fraudChecksConfirmed']);
  const d = req.body,
    action = v.choice(d.action, ['approve', 'reject'], 'review action'),
    reference = v.text(d.reference || '', 'review reference', 200, action === 'approve' ? 1 : 0),
    reason = v.text(d.reason, 'review reason', 500, 10),
    id = v.uuid(req.params.id);
  res.json(
    await withPlatform(req, 'platform.referrals.manage', async (db, ctx) => {
      const r = (
        await db.query(
          "SELECT * FROM customer_referrals WHERE id=$1 AND status='pending_review' FOR UPDATE",
          [id]
        )
      ).rows[0];
      if (!r) throw new HttpError(409, 'REFERRAL_STATE', 'This referral is no longer awaiting review.');
      if (action === 'approve') {
        if (d.fraudChecksConfirmed !== true)
          throw badInput('Complete and confirm the fraud checks before approving.');
        const p = (
          await db.query(
            "SELECT p.status,p.completion_reference,m.status AS handover_status,m.evidence_reference,(SELECT count(*)::int FROM managed_files f WHERE f.record_kind='projects' AND f.record_id=p.id AND f.customer_visible AND f.deleted_at IS NULL) AS shared_evidence_count FROM installation_projects p LEFT JOIN project_milestones m ON m.project_id=p.id AND m.company_id=p.company_id AND m.code='handover' WHERE p.id=$1",
            [r.outcome_project_id]
          )
        ).rows[0];
        if (
          !p ||
          p.status !== 'completed' ||
          !p.completion_reference ||
          p.handover_status !== 'done' ||
          !p.evidence_reference ||
          !p.shared_evidence_count
        )
          throw badInput(
            'A completed project, handover evidence reference, customer-shared project file and reviewer evidence reference are required.'
          );
        if (!r.reward_amount_paise)
          throw badInput('This referral has no reward amount snapshot. Do not approve it.');
        await db.query(
          "UPDATE customer_referrals SET status='eligible',payout_status='pending',review_reference=$1,review_reason=$2,fraud_checks_confirmed=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() WHERE id=$5",
          [reference, reason, true, ctx.userId, id]
        );
      } else
        await db.query(
          "UPDATE customer_referrals SET status='rejected',payout_status='not_earned',review_reference=$1,review_reason=$2,reviewed_by=$3,reviewed_at=now(),updated_at=now() WHERE id=$4",
          [reference, reason, ctx.userId, id]
        );
      await audit(db, {
        actor: ctx.userId,
        action: 'referrals.reviewed',
        target: id,
        metadata: { action, reference, reason }
      });
      return {
        message:
          action === 'approve'
            ? 'Handover reviewed and reward approved. Record payout only after the external transfer is actually made.'
            : 'Referral declined with a recorded reason.'
      };
    })
  );
}

export async function postByIdPayout(req, res) {
  v.body(req.body, ['reference', 'paidAt', 'reason', 'confirm']);
  const d = req.body,
    id = v.uuid(req.params.id),
    reference = v.text(d.reference, 'external payout reference', 200, 1),
    paidAt = v.text(d.paidAt, 'payout date', 10, 10),
    reason = v.text(d.reason, 'payout record reason', 300, 10);
  const parsedDate = new Date(paidAt + 'T00:00:00.000Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(paidAt) ||
    Number.isNaN(parsedDate.valueOf()) ||
    parsedDate.toISOString().slice(0, 10) !== paidAt
  )
    throw badInput('Enter a real payout date as YYYY-MM-DD.');
  if (d.confirm !== true) throw badInput('Confirm that an external payout was actually made.');
  res.json(
    await withPlatform(req, 'platform.referrals.manage', async (db, ctx) => {
      const r = (
        await db.query(
          "SELECT * FROM customer_referrals WHERE id=$1 AND status='eligible' AND payout_status='pending' FOR UPDATE",
          [id]
        )
      ).rows[0];
      if (!r) throw new HttpError(409, 'PAYOUT_STATE', 'This referral is not awaiting an external payout.');
      await db.query(
        "UPDATE customer_referrals SET payout_status='recorded',payout_reference=$1,paid_at=$2,updated_at=now() WHERE id=$3",
        [reference, paidAt, id]
      );
      await audit(db, {
        actor: ctx.userId,
        action: 'referrals.payout_recorded',
        target: id,
        metadata: { reference, paidAt, reason, providerVerified: false }
      });
      return {
        message: 'External payout recorded by staff. MY SOLAR did not initiate or verify the transfer.'
      };
    })
  );
}

export async function postByIdResolveDispute(req, res) {
  v.body(req.body, ['action', 'reason']);
  const d = req.body,
    id = v.uuid(req.params.id),
    action = v.choice(d.action, ['approve', 'reject', 'cancel'], 'dispute resolution'),
    reason = v.text(d.reason, 'resolution', 500, 10);
  res.json(
    await withPlatform(req, 'platform.referrals.manage', async (db, ctx) => {
      const r = (
        await db.query("SELECT * FROM customer_referrals WHERE id=$1 AND status='disputed' FOR UPDATE", [id])
      ).rows[0];
      if (!r) throw new HttpError(409, 'REFERRAL_STATE', 'This referral is not disputed.');
      const previous = r.dispute_previous_status || 'awaiting_installation',
        next =
          action === 'cancel'
            ? 'cancelled'
            : action === 'approve' && ['rejected', 'cancelled'].includes(previous)
              ? 'pending_review'
              : previous,
        payout =
          next === 'eligible' ? (r.payout_status === 'held' ? 'pending' : r.payout_status) : 'not_earned';
      await db.query(
        'UPDATE customer_referrals SET status=$1,dispute_previous_status=NULL,payout_status=$2,review_reason=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() WHERE id=$5',
        [next, payout, reason, ctx.userId, id]
      );
      await db.query(
        "UPDATE customer_referral_disputes SET status='resolved',resolution=$1,resolved_by=$2,resolved_at=now() WHERE referral_id=$3 AND status='open'",
        [reason, ctx.userId, id]
      );
      await audit(db, {
        actor: ctx.userId,
        action: 'referrals.dispute_resolved',
        target: id,
        metadata: { action, reason }
      });
      return { message: 'Referral dispute resolution saved.' };
    })
  );
}
