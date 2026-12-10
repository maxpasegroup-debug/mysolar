import { billingConfiguration } from '../../commercial/razorpay.js';
import { randomUUID } from 'node:crypto';
import { withPlatform } from '../platform/index.js';
import { withCompany } from '../../tenancy/context.js';
import { audit } from '../../db/pool.js';
import { badInput } from '../../errors.js';
import * as v from '../../validation.js';
import * as input from '../../commercial/validation.js';
import { features, limitNames } from '../../commercial/policy.js';
import { growthAccess, validateGrowthTerms } from '../../commercial/growth.js';
import {
  settingsData,
  check,
  page,
  missing,
  companyData,
  conflict,
  ownerAgreement
} from '../../models/commercial/index.js';

async function change(db, ctx, action, target, previous, next, reason, company = null) {
  await audit(db, {
    actor: ctx.userId,
    company,
    action: 'commercial.' + action,
    target,
    metadata: {
      previous,
      next,
      reason,
      paymentVerified: false,
      billingEnabled: billingConfiguration().available
    }
  });
}

export async function getSettings(req, res) {
  v.body(req.query, []);
  res.json(await withPlatform(req, 'platform.commercial.read', settingsData));
}

export async function postSettings(req, res) {
  v.body(req.body, ['revision', 'effectiveAt', 'data', 'reason']);
  const revision = input.revision(req.body.revision),
    effective = input.instant(req.body.effectiveAt),
    data = input.settings(req.body.data),
    reason = input.reason(req.body.reason);
  res.status(201).json(
    await withPlatform(req, 'platform.commercial.settings', async (db, ctx) => {
      const control = (await db.query('SELECT revision FROM commercial_control WHERE id=true FOR UPDATE'))
        .rows[0];
      check(control, revision);
      const previous = (
        await db.query('SELECT data,effective_at FROM commercial_settings_versions ORDER BY id DESC LIMIT 1')
      ).rows[0];
      const row = (
        await db.query(
          'INSERT INTO commercial_settings_versions(data,effective_at,created_by,reason) VALUES($1,$2,$3,$4) RETURNING id',
          [data, effective, ctx.userId, reason]
        )
      ).rows[0];
      await db.query('UPDATE commercial_control SET revision=revision+1 WHERE id=true');
      await change(db, ctx, 'settings.versioned', null, previous, { id: row.id, data, effective }, reason);
      return {
        message:
          'Versioned access policy and setup-fee proposal saved. No charge or payment request was created.'
      };
    })
  );
}

export async function getPlans(req, res) {
  v.body(req.query, ['page', 'search'], []);
  const n = page(req.query),
    search = v.text(req.query.search || '', 'search', 100, 0);
  res.json(
    await withPlatform(req, 'platform.commercial.read', async (db) => ({
      items: (
        await db.query(
          "SELECT p.*,v.version,v.terms FROM commercial_plans p JOIN commercial_plan_versions v ON v.id=p.current_version_id WHERE p.code ILIKE '%'||$1||'%' OR v.terms->>'name' ILIKE '%'||$1||'%' ORDER BY p.created_at DESC,p.id LIMIT 20 OFFSET $2",
          [search, (n - 1) * 20]
        )
      ).rows,
      total: (
        await db.query(
          "SELECT count(*)::int AS total FROM commercial_plans p JOIN commercial_plan_versions v ON v.id=p.current_version_id WHERE p.code ILIKE '%'||$1||'%' OR v.terms->>'name' ILIKE '%'||$1||'%'",
          [search]
        )
      ).rows[0].total,
      page: n,
      pageSize: 20,
      features,
      limitNames
    }))
  );
}

export async function getPlansById(req, res) {
  v.body(req.query, []);
  res.json(
    await withPlatform(req, 'platform.commercial.read', async (db) => {
      const p = (await db.query('SELECT * FROM commercial_plans WHERE id=$1', [v.uuid(req.params.id)]))
        .rows[0];
      if (!p) throw missing();
      return {
        plan: p,
        versions: (
          await db.query(
            'SELECT v.*,u.display_name AS operator FROM commercial_plan_versions v JOIN users u ON u.id=v.created_by WHERE plan_id=$1 ORDER BY version DESC LIMIT 50',
            [p.id]
          )
        ).rows,
        features,
        limitNames
      };
    })
  );
}

export async function postPlans(req, res) {
  v.body(req.body, ['code', 'terms', 'reason']);
  const code = v.text(req.body.code, 'plan code', 40).toLowerCase();
  if (!/^[a-z][a-z0-9_-]{2,39}$/.test(code))
    throw badInput('Use a unique plan code with letters, numbers, hyphens or underscores.');
  const terms = input.terms(req.body.terms),
    reason = input.reason(req.body.reason);
  validateGrowthTerms(code, terms);
  res.status(201).json(
    await withPlatform(req, 'platform.commercial.plans', async (db, ctx) => {
      const id = randomUUID(),
        version = randomUUID();
      await db.query('INSERT INTO commercial_plans(id,code,created_by) VALUES($1,$2,$3)', [
        id,
        code,
        ctx.userId
      ]);
      await db.query(
        'INSERT INTO commercial_plan_versions(id,plan_id,version,terms,created_by,reason) VALUES($1,$2,1,$3,$4,$5)',
        [version, id, terms, ctx.userId, reason]
      );
      await db.query('UPDATE commercial_plans SET current_version_id=$1 WHERE id=$2', [version, id]);
      await change(db, ctx, 'plan.created', id, null, { version, terms, status: 'draft' }, reason);
      return {
        id,
        message: 'Inactive draft terms saved. Review and explicitly activate the plan before assigning it.'
      };
    })
  );
}

export async function postPlansByIdVersions(req, res) {
  v.body(req.body, ['revision', 'terms', 'reason']);
  const id = v.uuid(req.params.id),
    terms = input.terms(req.body.terms),
    reason = input.reason(req.body.reason),
    revision = input.revision(req.body.revision);
  res.json(
    await withPlatform(req, 'platform.commercial.plans', async (db, ctx) => {
      const old = (await db.query('SELECT * FROM commercial_plans WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!old) throw missing();
      check(old, revision);
      validateGrowthTerms(old.code, terms);
      const last = (
          await db.query('SELECT version,terms FROM commercial_plan_versions WHERE id=$1', [
            old.current_version_id
          ])
        ).rows[0],
        version = randomUUID();
      await db.query(
        'INSERT INTO commercial_plan_versions(id,plan_id,version,terms,created_by,reason) VALUES($1,$2,$3,$4,$5,$6)',
        [version, id, last.version + 1, terms, ctx.userId, reason]
      );
      await db.query(
        "UPDATE commercial_plans SET current_version_id=$1,status='draft',revision=revision+1 WHERE id=$2",
        [version, id]
      );
      await change(
        db,
        ctx,
        'plan.versioned',
        id,
        { ...old, terms: last.terms },
        { version, terms, status: 'draft' },
        reason
      );
      return {
        message:
          'New draft version saved. Existing subscription snapshots are unchanged; explicitly activate these terms before new assignments.'
      };
    })
  );
}

export async function postPlansByIdState(req, res) {
  v.body(req.body, ['revision', 'status', 'reason']);
  const id = v.uuid(req.params.id),
    revision = input.revision(req.body.revision),
    status = v.choice(req.body.status, ['active', 'inactive'], 'plan state'),
    reason = input.reason(req.body.reason);
  res.json(
    await withPlatform(req, 'platform.commercial.plans', async (db, ctx) => {
      const old = (await db.query('SELECT * FROM commercial_plans WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!old) throw missing();
      check(old, revision);
      const version = (
        await db.query('SELECT terms FROM commercial_plan_versions WHERE id=$1', [old.current_version_id])
      ).rows[0];
      if (status === 'active') input.publishable(version.terms);
      await db.query('UPDATE commercial_plans SET status=$1,revision=revision+1 WHERE id=$2', [status, id]);
      await change(db, ctx, 'plan.state', id, old, { ...old, status, revision: old.revision + 1 }, reason);
      return {
        message:
          'Plan availability changed for new assignments. Existing agreed subscription terms remain unchanged. Billing is disabled.'
      };
    })
  );
}

export async function getSubscriptions(req, res) {
  v.body(req.query, ['page', 'search'], []);
  const n = page(req.query),
    search = v.text(req.query.search || '', 'search', 100, 0);
  res.json(
    await withPlatform(req, 'platform.commercial.read', async (db) => ({
      items: (
        await db.query(
          "SELECT c.id,c.name,s.current_subscription_id,commercial_policy(c.id) AS policy FROM companies c LEFT JOIN company_commercial_state s ON s.company_id=c.id WHERE c.name ILIKE '%'||$1||'%' ORDER BY c.name,c.id LIMIT 20 OFFSET $2",
          [search, (n - 1) * 20]
        )
      ).rows,
      total: (
        await db.query("SELECT count(*)::int AS total FROM companies WHERE name ILIKE '%'||$1||'%'", [search])
      ).rows[0].total,
      page: n,
      pageSize: 20
    }))
  );
}

export async function getCompaniesById(req, res) {
  v.body(req.query, ['page'], []);
  const n = page(req.query),
    id = v.uuid(req.params.id);
  res.json(await withPlatform(req, 'platform.commercial.read', async (db) => companyData(db, id, n)));
}
async function subscriptionEvent(db, ctx, company, id, action, old, next, reason) {
  await db.query(
    'INSERT INTO commercial_subscription_events(company_id,subscription_id,actor_id,action,previous,new_values,reason) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [company, id, ctx.userId, action, old, next, reason]
  );
  await change(db, ctx, 'subscription.' + action, id, old, next, reason, company);
}

export async function postCompaniesByIdSubscriptions(req, res) {
  v.body(req.body, ['revision', 'planId', 'status', 'startAt', 'endAt', 'reason']);
  const company = v.uuid(req.params.id),
    planId = v.uuid(req.body.planId),
    status = v.choice(
      req.body.status,
      ['pending_commercial_activation', 'active'],
      'initial subscription state'
    ),
    start = input.instant(req.body.startAt),
    end = input.instant(req.body.endAt),
    reason = input.reason(req.body.reason),
    revision = input.revision(req.body.revision);
  if (end <= start || Date.parse(end) <= Date.now())
    throw badInput('Choose a future end later than the explicit start.');
  res.status(201).json(
    await withPlatform(
      req,
      status === 'active' ? 'platform.commercial.activate' : 'platform.commercial.subscriptions',
      async (db, ctx) => {
        if (!(await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [company])).rowCount)
          throw missing();
        const state = (
          await db.query('SELECT * FROM company_commercial_state WHERE company_id=$1', [company])
        ).rows[0];
        if ((state?.revision || 0) !== revision) throw conflict();
        const plan = (
          await db.query(
            'SELECT p.*,v.terms FROM commercial_plans p JOIN commercial_plan_versions v ON v.id=p.current_version_id WHERE p.id=$1 FOR SHARE OF p',
            [planId]
          )
        ).rows[0];
        if (!plan || plan.status !== 'active') throw badInput('Choose an explicitly active plan.');
        input.publishable(plan.terms);
        if (
          Date.parse(plan.terms.effectiveFrom) > Date.now() ||
          (plan.terms.effectiveTo && Date.parse(plan.terms.effectiveTo) <= Date.now())
        )
          throw badInput('This plan is outside its assignment dates.');
        if (status === 'trial') {
          if (!plan.terms.trialDays || Date.parse(end) - Date.parse(start) > plan.terms.trialDays * 86400000)
            throw badInput('Trial dates exceed this plan allowance.');
          if (
            (
              await db.query(
                'SELECT 1 FROM company_subscriptions WHERE company_id=$1 AND trial_granted LIMIT 1',
                [company]
              )
            ).rowCount
          )
            throw badInput('A trial has already been granted to this company.');
        }
        const cfg = (
          await db.query(
            'SELECT * FROM commercial_settings_versions WHERE effective_at<=now() ORDER BY effective_at DESC,id DESC LIMIT 1'
          )
        ).rows[0];
        if (!cfg) throw conflict();
        if (state?.current_subscription_id) {
          const previous = (
            await db.query('SELECT * FROM company_subscriptions WHERE id=$1 AND company_id=$2 FOR UPDATE', [
              state.current_subscription_id,
              company
            ])
          ).rows[0];
          await db.query(
            "UPDATE company_subscriptions SET status='cancelled',revision=revision+1 WHERE id=$1",
            [previous.id]
          );
          await subscriptionEvent(
            db,
            ctx,
            company,
            previous.id,
            'superseded',
            previous,
            { ...previous, status: 'cancelled', revision: previous.revision + 1 },
            reason
          );
        }
        const id = randomUUID();
        await db.query(
          'INSERT INTO company_subscriptions(id,company_id,plan_id,plan_version_id,terms,setup_terms,settings_version_id,status,start_at,end_at,trial_granted,created_by,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
          [
            id,
            company,
            planId,
            plan.current_version_id,
            plan.terms,
            cfg.data.setupFee,
            cfg.id,
            status,
            start,
            end,
            false,
            ctx.userId,
            reason
          ]
        );
        await db.query(
          'INSERT INTO company_commercial_state(company_id,current_subscription_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET current_subscription_id=$2,revision=company_commercial_state.revision+1',
          [company, id]
        );
        await subscriptionEvent(
          db,
          ctx,
          company,
          id,
          'assigned',
          null,
          {
            status,
            start,
            end,
            planVersion: plan.current_version_id,
            terms: plan.terms,
            setupFee: cfg.data.setupFee,
            activationSource: 'manual_administration'
          },
          reason
        );
        return {
          id,
          message:
            'Subscription assigned by manual administration. This records access terms, not payment received. No charge was created.'
        };
      }
    )
  );
}

export async function postCompaniesByIdSubscriptionsBySubscriptionIdActions(req, res) {
  v.body(req.body, ['revision', 'action', 'endAt', 'reason']);
  const company = v.uuid(req.params.id),
    id = v.uuid(req.params.subscriptionId),
    revision = input.revision(req.body.revision),
    action = v.choice(
      req.body.action,
      ['activate', 'past_due', 'suspend', 'cancel', 'expire', 'extend_trial'],
      'subscription action'
    ),
    reason = input.reason(req.body.reason);
  res.json(
    await withPlatform(
      req,
      action === 'activate' ? 'platform.commercial.activate' : 'platform.commercial.subscriptions',
      async (db, ctx) => {
        await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [company]);
        const state = (
          await db.query('SELECT current_subscription_id FROM company_commercial_state WHERE company_id=$1', [
            company
          ])
        ).rows[0];
        if (state?.current_subscription_id !== id) throw conflict();
        const old = (
          await db.query('SELECT * FROM company_subscriptions WHERE id=$1 AND company_id=$2 FOR UPDATE', [
            id,
            company
          ])
        ).rows[0];
        check(old, revision);
        const transitions = {
          activate: ['pending_commercial_activation', 'trial', 'past_due', 'suspended'],
          past_due: ['active'],
          suspend: ['active', 'trial', 'past_due', 'pending_commercial_activation'],
          cancel: ['active', 'trial', 'past_due', 'suspended', 'pending_commercial_activation'],
          expire: ['active', 'trial', 'past_due', 'suspended', 'pending_commercial_activation'],
          extend_trial: ['trial']
        };
        if (!transitions[action].includes(old.status))
          throw badInput('This transition is not allowed from the recorded state.');
        let status = {
            activate: 'active',
            past_due: 'past_due',
            suspend: 'suspended',
            cancel: 'cancelled',
            expire: 'expired',
            extend_trial: 'trial'
          }[action],
          end = old.end_at.toISOString();
        if (action === 'extend_trial') {
          end = input.instant(req.body.endAt);
          if (
            Date.parse(old.end_at) <= Date.now() ||
            end <= old.end_at.toISOString() ||
            Date.parse(end) - Date.parse(old.start_at) > 365 * 86400000
          )
            throw badInput('Extend a currently unexpired trial by up to 365 days from its original start.');
        } else if (req.body.endAt !== null)
          throw badInput('End date is only editable for an explicit trial extension.');
        if (action === 'activate' && Date.parse(end) <= Date.now())
          throw badInput(
            'An expired agreement needs a new subscription record; it cannot be reactivated as paid.'
          );
        await db.query(
          'UPDATE company_subscriptions SET status=$1,end_at=$2,revision=revision+1 WHERE id=$3',
          [status, end, id]
        );
        await subscriptionEvent(
          db,
          ctx,
          company,
          id,
          action,
          old,
          {
            ...old,
            status,
            end_at: end,
            revision: old.revision + 1,
            activation_source: 'manual_administration'
          },
          reason
        );
        return {
          message:
            'Administrative subscription action saved. Payment was not verified or requested. Existing business data was preserved.'
        };
      }
    )
  );
}

export async function getHistory(req, res) {
  v.body(req.query, ['page'], []);
  const n = page(req.query);
  res.json(
    await withPlatform(req, 'platform.commercial.read', async (db) => ({
      items: (
        await db.query(
          "SELECT a.id,a.action,a.company_id,a.target_id,a.metadata,a.created_at,u.display_name AS operator FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.action LIKE 'commercial.%' ORDER BY a.id DESC LIMIT 20 OFFSET $1",
          [(n - 1) * 20]
        )
      ).rows,
      total: (await db.query("SELECT count(*)::int AS count FROM audit_events WHERE action LIKE 'commercial.%'")).rows[0].count,
      page: n,
      pageSize: 20
    }))
  );
}

export async function getOwnerCommercial(req, res) {
  v.body(req.query, []);
  res.json(
    await withCompany(req, 'subscription.read', async (db, ctx) => {
      const data = await companyData(db, ctx.companyId);
      return {
        growth: await growthAccess(db, ctx.companyId),
        company: data.company,
        policy: data.policy,
        usage: data.usage,
        current: ownerAgreement(data.current),
        features,
        limitNames,
        billingEnabled: billingConfiguration().available,
        history: data.subscriptions.map(ownerAgreement),
        historyPage: 1
      };
    })
  );
}
