import { handoffPreview, performHandoff, ensureWorkPermissions } from '../../operations/work-handoffs.js';
import * as c from '../../operations/core.js';
import { withCompany } from '../../tenancy/context.js';
import { audit } from '../../db/pool.js';
import { staffRoles, permissionsFor } from '../../permissions.js';
import {
  peopleData,
  reason,
  revision,
  bp,
  salesPolicy,
  categories
} from '../../models/business/people-sales.js';

export function pipelineInput(value) {
  if (!Array.isArray(value) || value.length < 3 || value.length > 20)
    throw c.badInput('Use between 3 and 20 sales stages.');
  const rows = value.map((x) => {
    c.v.body(x, ['code', 'label', 'category', 'next']);
    if (typeof x.code !== 'string' || !/^[a-z][a-z0-9_]{0,29}$/.test(x.code))
      throw c.badInput('Use a short stage code containing lowercase letters, numbers and underscores.');
    if (!Array.isArray(x.next) || x.next.length > 20 || new Set(x.next).size !== x.next.length)
      throw c.badInput('Choose distinct next stages.');
    return {
      code: x.code,
      label: c.plain(x.label, 'stage label', 60, 1),
      category: c.v.choice(x.category, categories, 'sales milestone'),
      next: x.next
    };
  });
  const codes = new Set(rows.map((x) => x.code));
  if (
    codes.size !== rows.length ||
    !['new', 'won', 'lost'].every((code) => rows.some((x) => x.code === code && x.category === code))
  )
    throw c.badInput('Keep distinct New, Won and Lost stages with their matching milestones.');
  for (const x of rows) {
    if (
      x.next.some((code) => !codes.has(code) || code === x.code) ||
      (x.category === 'won' && x.next.length) ||
      (x.category === 'lost' && x.next.some((code) => code !== 'new'))
    )
      throw c.badInput('Use valid next stages. Won is final; Lost may reopen to New.');
    if (!['won', 'lost'].includes(x.category) && !x.next.length)
      throw c.badInput('Each working stage needs a next stage.');
  }
  const reachable = new Set(['new']);
  for (let i = 0; i < rows.length; i++)
    for (const x of rows) if (reachable.has(x.code)) x.next.forEach((code) => reachable.add(code));
  if (reachable.size !== rows.length) throw c.badInput('Every stage must be reachable from New.');
  const finish = new Set(['won', 'lost']);
  for (let i = 0; i < rows.length; i++)
    for (const x of rows) if (x.next.some((code) => finish.has(code))) finish.add(x.code);
  if (finish.size !== rows.length) throw c.badInput('Every working stage must have a path to Won or Lost.');
  return rows;
}
async function owner(req, work) {
  return withCompany(req, 'members.manage', async (db, ctx) => {
    if (ctx.role !== 'owner')
      throw c.badInput('Only the company owner can change people and sales controls.');
    return work(db, ctx);
  });
}
async function changed(db, ctx, action, target, previous, next, why) {
  await audit(db, {
    actor: ctx.userId,
    company: ctx.companyId,
    action: 'controls.' + action,
    target,
    metadata: { previous, next, reason: why }
  });
}

export async function getPeopleSales(req, res) {
  return res.json(await withCompany(req, 'members.read', (db, ctx) => peopleData(db, ctx)));
}

export async function postTeams(req, res) {
  c.v.body(req.body, ['id', 'revision', 'name', 'managerId', 'active', 'reason']);
  const d = req.body;
  res.json(
    await owner(req, async (db, ctx) => {
      const why = reason(d.reason),
        id = d.id ? c.v.uuid(d.id) : c.randomUUID(),
        old = (
          await db.query('SELECT * FROM company_teams WHERE id=$1 AND company_id=$2', [id, ctx.companyId])
        ).rows[0];
      if (d.id && !old) throw c.missing();
      if (old && old.revision !== revision(d.revision)) throw c.fail('Team changed. Refresh first.');
      if (typeof d.active !== 'boolean') throw c.badInput();
      const manager = d.managerId ? c.v.uuid(d.managerId) : null;
      if (
        manager &&
        !(
          await db.query(
            "SELECT 1 FROM company_memberships m JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.company_id=$2 AND m.status='active' AND u.status='active'",
            [manager, ctx.companyId]
          )
        ).rowCount
      )
        throw c.badInput('Choose an active manager in this company.');
      await db.query(
        'INSERT INTO company_teams(id,company_id,name,manager_id,active) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET name=$3,manager_id=$4,active=$5,revision=company_teams.revision+1',
        [id, ctx.companyId, c.plain(d.name, 'team name', 80, 1), manager, d.active]
      );
      await changed(db, ctx, 'team_saved', id, old || null, d, why);
      return { id, message: 'Team saved. Inactive teams remain in assignment history.' };
    })
  );
}

export async function postProfiles(req, res) {
  c.v.body(req.body, [
    'id',
    'revision',
    'name',
    'baseRole',
    'permissions',
    'discountLimitBps',
    'active',
    'reason'
  ]);
  const d = req.body;
  res.json(
    await owner(req, async (db, ctx) => {
      const why = reason(d.reason),
        base = c.v.choice(d.baseRole, staffRoles, 'base role'),
        grants = await permissionsFor(db, base);
      if (grants.includes('quotations.read')) grants.push('quotations.approve');
      if (
        !Array.isArray(d.permissions) ||
        d.permissions.length > 80 ||
        new Set(d.permissions).size !== d.permissions.length ||
        d.permissions.some((p) => !grants.includes(p))
      )
        throw c.badInput(
          'Profile permissions must belong to its base role. Only quotation approval can be explicitly delegated beyond that role.'
        );
      if (d.permissions.includes('quotations.approve') && !d.permissions.includes('quotations.read'))
        throw c.badInput('Quotation approval also requires quotation viewing permission.');
      if (typeof d.active !== 'boolean') throw c.badInput();
      const limit = d.discountLimitBps === null ? null : bp(d.discountLimitBps),
        id = d.id ? c.v.uuid(d.id) : c.randomUUID(),
        old = (
          await db.query('SELECT * FROM company_role_profiles WHERE id=$1 AND company_id=$2', [
            id,
            ctx.companyId
          ])
        ).rows[0];
      if (d.id && !old) throw c.missing();
      if (old && old.revision !== revision(d.revision)) throw c.fail('Role profile changed. Refresh first.');
      if (
        old &&
        old.base_role !== base &&
        (
          await db.query('SELECT 1 FROM company_memberships WHERE company_id=$1 AND role_profile_id=$2', [
            ctx.companyId,
            id
          ])
        ).rowCount
      )
        throw c.fail('An assigned profile cannot change its base role. Create a separate profile.');
      if (old)
        for (const m of (
          await db.query(
            "SELECT user_id FROM company_memberships WHERE company_id=$1 AND role_profile_id=$2 AND status='active'",
            [ctx.companyId, id]
          )
        ).rows)
          await ensureWorkPermissions(db, ctx, m.user_id, d.active ? d.permissions : []);
      await db.query(
        'INSERT INTO company_role_profiles(id,company_id,name,base_role,permissions,discount_limit_bps,active) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO UPDATE SET name=$3,base_role=$4,permissions=$5,discount_limit_bps=$6,active=$7,revision=company_role_profiles.revision+1',
        [id, ctx.companyId, c.plain(d.name, 'profile name', 80, 1), base, d.permissions, limit, d.active]
      );
      await changed(db, ctx, 'profile_saved', id, old || null, d, why);
      return { id, message: 'Company role profile saved. Restrictions apply on the next protected request.' };
    })
  );
}

export async function postPeopleById(req, res) {
  c.v.body(req.body, ['revision', 'teamId', 'managerId', 'profileId', 'reason']);
  const d = req.body;
  res.json(
    await owner(req, async (db, ctx) => {
      const why = reason(d.reason),
        id = c.v.uuid(req.params.id),
        old = (
          await db.query('SELECT * FROM company_memberships WHERE id=$1 AND company_id=$2', [
            id,
            ctx.companyId
          ])
        ).rows[0];
      if (!old) throw c.missing();
      if(old.employee_scope) throw c.fail('Manage this employee’s reporting relationship and permissions in Team Management.');
      if (old.people_revision !== revision(d.revision)) throw c.fail('Employee changed. Refresh first.');
      const team = d.teamId ? c.v.uuid(d.teamId) : null,
        manager = d.managerId ? c.v.uuid(d.managerId) : null,
        profile = d.profileId ? c.v.uuid(d.profileId) : null;
      if (
        team &&
        !(
          await db.query('SELECT 1 FROM company_teams WHERE id=$1 AND company_id=$2 AND active', [
            team,
            ctx.companyId
          ])
        ).rowCount
      )
        throw c.badInput('Choose an active company team.');
      if (
        profile &&
        (old.role_id === 'owner' ||
          !(
            await db.query(
              'SELECT 1 FROM company_role_profiles WHERE id=$1 AND company_id=$2 AND active AND base_role=$3',
              [profile, ctx.companyId, old.role_id]
            )
          ).rowCount)
      )
        throw c.badInput('Choose an active profile matching this employee role. Owner access is protected.');
      if (manager) {
        if (
          manager === id ||
          !(
            await db.query(
              "SELECT 1 FROM company_memberships m JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.company_id=$2 AND m.status='active' AND u.status='active'",
              [manager, ctx.companyId]
            )
          ).rowCount
        )
          throw c.badInput('Choose a different active reporting manager.');
        const cycle = await db.query(
          'WITH RECURSIVE chain AS (SELECT id,reporting_manager_id FROM company_memberships WHERE id=$1 AND company_id=$2 UNION SELECT m.id,m.reporting_manager_id FROM company_memberships m JOIN chain x ON m.id=x.reporting_manager_id WHERE m.company_id=$2) SELECT 1 FROM chain WHERE id=$3',
          [manager, ctx.companyId, id]
        );
        if (cycle.rowCount) throw c.fail('This reporting assignment would create a management cycle.');
      }
      if (old.status === 'active') {
        const grants = profile
          ? (
              await db.query('SELECT permissions FROM company_role_profiles WHERE id=$1 AND company_id=$2', [
                profile,
                ctx.companyId
              ])
            ).rows[0].permissions
          : await permissionsFor(db, old.role_id);
        await ensureWorkPermissions(db, ctx, old.user_id, grants);
      }
      await db.query(
        'UPDATE company_memberships SET team_id=$1,reporting_manager_id=$2,role_profile_id=$3 WHERE id=$4 AND company_id=$5',
        [team, manager, profile, id, ctx.companyId]
      );
      await changed(
        db,
        ctx,
        'person_assigned',
        id,
        { teamId: old.team_id, managerId: old.reporting_manager_id, profileId: old.role_profile_id },
        d,
        why
      );
      return {
        message: 'Team, manager and company role profile saved. Existing work assignments are unchanged.'
      };
    })
  );
}

export async function postPolicy(req, res) {
  c.v.body(req.body, [
    'revision',
    'requireReview',
    'discountLimitBps',
    'qualificationRequired',
    'leadAssignmentMode',
    'pipeline',
    'reason'
  ]);
  const d = req.body;
  res.json(
    await owner(req, async (db, ctx) => {
      const why = reason(d.reason),
        old = await salesPolicy(db, ctx.companyId);
      if (old.revision !== revision(d.revision)) throw c.fail('Sales controls changed. Refresh first.');
      if (typeof d.requireReview !== 'boolean' || typeof d.qualificationRequired !== 'boolean')
        throw c.badInput();
      const assignmentMode = c.v.choice(
          d.leadAssignmentMode || 'manual',
          ['manual', 'round_robin'],
          'lead assignment mode'
        ),
        pipeline = pipelineInput(d.pipeline);
      const used = (
        await db.query('SELECT DISTINCT pipeline_step,stage FROM crm_leads WHERE company_id=$1', [
          ctx.companyId
        ])
      ).rows;
      if (used.some((x) => !pipeline.some((p) => p.code === x.pipeline_step && p.category === x.stage)))
        throw c.fail(
          'A stage already used by leads must retain its code and sales milestone. Rename its label or add another stage.'
        );
      await db.query(
        'UPDATE company_sales_controls SET require_review=$1,discount_limit_bps=$2,qualification_required=$3,pipeline=$4,lead_assignment_mode=$5,revision=revision+1 WHERE company_id=$6',
        [
          d.requireReview,
          bp(d.discountLimitBps),
          d.qualificationRequired,
          JSON.stringify(pipeline),
          assignmentMode,
          ctx.companyId
        ]
      );
      await changed(
        db,
        ctx,
        'sales_policy_saved',
        ctx.companyId,
        old,
        { ...d, leadAssignmentMode: assignmentMode },
        why
      );
      return {
        message: 'Sales controls saved. Pending quotation approvals must be renewed against the new policy.'
      };
    })
  );
}

export async function postPeopleByIdDeparturePreview(req, res) {
  c.v.body(req.body, ['toUserId', 'status']);
  const status = c.v.choice(req.body.status, ['suspended', 'removed'], 'departure access');
  res.json(
    await owner(req, (db, ctx) =>
      handoffPreview(db, ctx, {
        fromId: c.v.uuid(req.params.id),
        toUserId: c.v.uuid(req.body.toUserId),
        status
      })
    )
  );
}

export async function postPeopleByIdDeparture(req, res) {
  c.v.body(req.body, ['operationKey', 'toUserId', 'status', 'workVersion', 'confirm', 'reason']);
  c.v.choice(req.body.status, ['suspended', 'removed'], 'departure access');
  res.json(
    await owner(req, (db, ctx) => performHandoff(db, ctx, { ...req.body, fromId: c.v.uuid(req.params.id) }))
  );
}
