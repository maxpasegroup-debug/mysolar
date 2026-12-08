import * as c from '../../operations/core.js';
import { installationState } from '../../models/operations/installation.js';

async function change(req, res, permission, operation, work) {
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, permission);
      return c.once(
        db,
        ctx,
        req.body.operationKey,
        operation,
        { ...req.body, projectId: req.params.id, actor: ctx.userId },
        async () => {
          const p = await c.record(db, ctx, 'projects', req.params.id, { lock: true });
          c.expect(p, req.body.revision);
          if (['completed', 'cancelled'].includes(p.status) && operation !== 'utility')
            throw c.fail('This project is closed.');
          const result = await work(db, ctx, p, req.body);
          await db.query(
            'UPDATE installation_projects SET revision=revision+1 WHERE company_id=$1 AND id=$2',
            [ctx.companyId, p.id]
          );
          return result;
        }
      );
    })
  );
}

export async function postProjectsByIdInstallationControl(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'reviewedSurveyId',
    'surveyReference',
    'windowStart',
    'windowEnd',
    'scheduleReference',
    'materialsMode',
    'materialsReference',
    'reason'
  ]);
  await change(req, res, 'projects.manage', 'installation.control', async (db, ctx, p, d) => {
    const survey = c.optionalId(d.reviewedSurveyId);
    if (
      survey &&
      !(
        await db.query('SELECT 1 FROM site_surveys WHERE id=$1 AND company_id=$2 AND project_id=$3', [
          survey,
          ctx.companyId,
          p.id
        ])
      ).rowCount
    )
      throw c.missing();
    const start = c.optionalDate(d.windowStart),
      end = c.optionalDate(d.windowEnd);
    if (start && end && start > end) throw c.badInput('The schedule end must not precede its start.');
    const mode = c.v.choice(d.materialsMode, ['pending', 'stock', 'external', 'none'], 'material plan'),
      ref = c.plain(d.materialsReference, 'material evidence reference', 200);
    if (['external', 'none'].includes(mode) && !ref)
      throw c.badInput('External or no-material scope requires a supporting record.');
    const why = c.plain(d.reason, 'review reason', 300, 10),
      previous = (await installationState(db, ctx, p)).control;
    await db.query(
      'UPDATE project_installation_controls SET reviewed_survey_id=$1,survey_reference=$2,window_start=$3,window_end=$4,schedule_reference=$5,materials_mode=$6,materials_reference=$7 WHERE project_id=$8 AND company_id=$9',
      [
        survey,
        c.plain(d.surveyReference, 'survey review reference', 200, survey ? 1 : 0),
        start,
        end,
        c.plain(d.scheduleReference, 'confirmed schedule reference', 200),
        mode,
        ref,
        p.id,
        ctx.companyId
      ]
    );
    await db.query('UPDATE installation_projects SET scheduled_date=$1 WHERE id=$2 AND company_id=$3', [
      start,
      p.id,
      ctx.companyId
    ]);
    await c.event(db, ctx, 'projects', p.id, 'installation_control_saved', why, false, { previous, next: d });
    return {
      message: 'Survey review, schedule and material scope saved. Recheck readiness before approval.'
    };
  });
}

export async function postProjectsByIdInstallationChecks(req, res) {
  c.v.body(req.body, ['operationKey', 'revision', 'title', 'category', 'required', 'reason']);
  await change(req, res, 'projects.manage', 'installation.check.create', async (db, ctx, p, d) => {
    if (typeof d.required !== 'boolean') throw c.badInput();
    if (
      (
        await db.query(
          'SELECT count(*)::int AS n FROM installation_checks WHERE company_id=$1 AND project_id=$2',
          [ctx.companyId, p.id]
        )
      ).rows[0].n >= 40
    )
      throw c.fail('Use at most forty project checks.');
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO installation_checks(id,company_id,project_id,code,title,category,required) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        id,
        ctx.companyId,
        p.id,
        'custom_' + id,
        c.plain(d.title, 'check title', 200, 1),
        c.v.choice(d.category, ['safety', 'technical', 'commissioning', 'handover'], 'check group'),
        d.required
      ]
    );
    await c.event(
      db,
      ctx,
      'projects',
      p.id,
      'installation_check_added',
      c.plain(d.reason, 'configuration reason', 300, 10),
      false,
      { id, title: d.title, required: d.required }
    );
    return { message: 'Project check added. Existing outcomes and core requirements were preserved.' };
  });
}

export async function postProjectsByIdInstallationChecksByCheckId(req, res) {
  c.v.body(req.body, ['operationKey', 'revision', 'outcome', 'evidenceReference', 'notes']);
  await change(
    req,
    res,
    'projects.progress',
    'installation.check.update/' + req.params.checkId,
    async (db, ctx, p, d) => {
      const old = (
        await db.query('SELECT * FROM installation_checks WHERE id=$1 AND project_id=$2 AND company_id=$3', [
          c.v.uuid(req.params.checkId),
          p.id,
          ctx.companyId
        ])
      ).rows[0];
      if (!old) throw c.missing();
      const outcome = c.v.choice(d.outcome, ['pending', 'pass', 'fail', 'not_applicable'], 'check outcome'),
        ref = c.plain(d.evidenceReference, 'supporting record', 200),
        notes = c.paragraph(d.notes);
      if (['commissioning', 'handover'].includes(old.category) || outcome === 'not_applicable')
        c.permit(ctx, 'projects.manage');
      if (outcome !== 'pending' && (!ref || notes.length < 10))
        throw c.badInput(
          'Record supporting evidence and at least ten characters of observations or non-applicability reason.'
        );
      await db.query(
        'UPDATE installation_checks SET outcome=$1,evidence_reference=$2,notes=$3,recorded_by=$4,recorded_at=now() WHERE id=$5 AND company_id=$6',
        [outcome, ref, notes, ctx.userId, old.id, ctx.companyId]
      );
      await c.event(db, ctx, 'projects', p.id, 'installation_check_recorded', notes, false, {
        previous: old,
        next: d
      });
      return {
        message: 'Check outcome and supporting reference recorded. This is a staff-entered observation.'
      };
    }
  );
}

export async function postProjectsByIdInstallationApprove(req, res) {
  c.v.body(req.body, ['operationKey', 'revision', 'fingerprint', 'confirm', 'reason']);
  await change(req, res, 'projects.manage', 'installation.readiness.approve', async (db, ctx, p, d) => {
    const s = await installationState(db, ctx, p);
    if (d.confirm !== true || !s.ready || s.fingerprint !== d.fingerprint)
      throw c.fail('Review current readiness. Missing checks or changed records require a fresh review.');
    const why = c.plain(d.reason, 'readiness approval', 300, 10);
    await db.query(
      'UPDATE project_installation_controls SET readiness_fingerprint=$1,approved_by=$2,approved_at=now() WHERE company_id=$3 AND project_id=$4',
      [s.fingerprint, ctx.userId, ctx.companyId, p.id]
    );
    await c.event(db, ctx, 'projects', p.id, 'installation_readiness_approved', why, false, {
      fingerprint: s.fingerprint
    });
    return {
      message:
        'Readiness approved for these specific records. Installation and utility approval have not been marked complete.'
    };
  });
}

export async function postProjectsByIdUtility(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'step',
    'status',
    'recordedOn',
    'reference',
    'notes',
    'customerVisible'
  ]);
  await change(req, res, 'projects.manage', 'utility', async (db, ctx, p, d) => {
    if (p.status === 'cancelled') throw c.fail('This project is cancelled.');
    const step = c.v.choice(
        d.step,
        ['application', 'utility_inspection', 'net_meter', 'energisation'],
        'utility step'
      ),
      state = c.v.choice(
        d.status,
        ['not_started', 'pending', 'submitted', 'approved', 'rejected', 'completed', 'not_applicable'],
        'recorded utility state'
      ),
      date = c.optionalDate(d.recordedOn),
      ref = c.plain(d.reference, 'utility supporting record', 200),
      notes = c.paragraph(d.notes);
    if (typeof d.customerVisible !== 'boolean') throw c.badInput();
    if (!['not_started', 'pending'].includes(state) && (!date || !ref || notes.length < 10))
      throw c.badInput('Record the actual dated utility reference and observations.');
    if (
      date &&
      (await db.query("SELECT 1 WHERE $1::date>(now() AT TIME ZONE 'Asia/Kolkata')::date", [date])).rowCount
    )
      throw c.badInput('Do not record a future utility decision as received.');
    const previous =
      (
        await db.query('SELECT * FROM utility_progress WHERE company_id=$1 AND project_id=$2 AND step=$3', [
          ctx.companyId,
          p.id,
          step
        ])
      ).rows[0] || null;
    await db.query(
      'INSERT INTO utility_progress(project_id,company_id,step,status,recorded_on,reference,notes,customer_visible,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(project_id,step) DO UPDATE SET status=$4,recorded_on=$5,reference=$6,notes=$7,customer_visible=$8,recorded_by=$9,updated_at=now()',
      [p.id, ctx.companyId, step, state, date, ref, notes, d.customerVisible, ctx.userId]
    );
    await c.event(db, ctx, 'projects', p.id, 'utility_progress_recorded', notes, false, {
      previous,
      step,
      status: state,
      reference: ref,
      recordedOn: date,
      customerVisible: d.customerVisible
    });
    return {
      message:
        'Separate utility progress recorded. No provider verification, installation completion or energisation was inferred.'
    };
  });
}
