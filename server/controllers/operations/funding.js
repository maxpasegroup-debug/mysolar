import { managedContactPredicate, requireManagedPermission } from '../../team/access.js';
import * as c from '../../operations/core.js';
import { assignmentEvent } from '../../operations/work-handoffs.js';
import { links, responsible, money, actualDate, confirmed } from '../../models/operations/funding.js';

async function mutate(req, res, permission, work) {
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, permission === 'decision' ? (ctx.employeeScope ? 'funding.assigned.decision' : 'funding.manage') : permission);
      return c.once(
        db,
        ctx,
        req.body.operationKey,
        req.path,
        { ...req.body, actor: ctx.userId },
        async () => {
          const r = await c.record(db, ctx, 'funding', req.params.id, { lock: true });
          c.expect(r, req.body.revision);
          return work(db, ctx, r, req.body);
        }
      );
    })
  );
}

export async function postFunding(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'kind',
    'contactId',
    'projectId',
    'reference',
    'institution',
    'programme',
    'requestedAmount',
    'assigneeId',
    'followUp',
    'nextAction',
    'notes',
    'customerVisible'
  ]);
  res.status(201).json(
    await c.context(req, async (db, ctx) => {
      if (!c.has(ctx,'funding.manage')) c.permit(ctx,'funding.assigned.create');
      const d = req.body;
      return c.once(db, ctx, d.operationKey, 'funding.create', { ...d, actor: ctx.userId }, async () => {
        if (!c.has(ctx,'funding.manage')) {
          if (d.assigneeId !== ctx.userId || d.customerVisible !== false)
            throw c.badInput('Create a private tracker assigned to yourself.');
          const b = new c.Bindings(), where = managedContactPredicate(ctx,b,'x');
          if (!(await db.query(`SELECT 1 FROM company_contacts x WHERE x.company_id=${b.add(ctx.companyId)} AND x.id=${b.add(c.v.uuid(d.contactId))} AND ${where}`,b.values)).rowCount)
            throw c.missing();
          if (d.projectId) await c.record(db,ctx,'projects',d.projectId);
        }
        const { contact, project } = await links(db, ctx, d.contactId, d.projectId),
          assignee = await responsible(db, ctx, d.assigneeId),
          amount = money(d.requestedAmount, 'requested amount');
        if (amount <= 0n || typeof d.customerVisible !== 'boolean')
          throw c.badInput('Record a positive requested amount and explicit sharing choice.');
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO funding_applications(id,company_id,contact_id,project_id,kind,reference,institution,programme,requested_paise,assignee_id,follow_up,next_action,notes,customer_visible,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
          [
            id,
            ctx.companyId,
            contact.id,
            project?.id || null,
            c.v.choice(d.kind, ['loan', 'subsidy'], 'application type'),
            c.plain(d.reference, 'internal reference', 100, 1),
            c.plain(d.institution, 'lender or administering authority', 150, 1),
            c.plain(d.programme, 'supplied programme name', 150),
            String(amount),
            assignee,
            c.optionalDate(d.followUp),
            c.plain(d.nextAction, 'next action', 300),
            c.paragraph(d.notes),
            d.customerVisible,
            ctx.userId
          ]
        );
        await c.event(
          db,
          ctx,
          'funding',
          id,
          'application_created',
          'No application was submitted to an external institution.',
          false,
          {
            kind: d.kind,
            requestedPaise: String(amount),
            contactId: contact.id,
            projectId: project?.id || null
          }
        );
        await assignmentEvent(db, ctx, 'funding', id, null, assignee, 'Initial application responsibility');
        return {
          id,
          message:
            'Separate application tracker created. No official submission, approval or receipt was inferred.'
        };
      });
    })
  );
}

export async function postFundingByIdUpdate(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'projectId',
    'institution',
    'programme',
    'requestedAmount',
    'assigneeId',
    'followUp',
    'nextAction',
    'notes',
    'customerVisible',
    'reason'
  ]);
  await mutate(req, res, 'funding.manage', async (db, ctx, r, d) => {
    if (['closed', 'withdrawn'].includes(r.status))
      throw c.fail('Reopen this internal tracker before editing its plan.');
    const { project } = await links(db, ctx, r.contact_id, d.projectId),
      amount = money(d.requestedAmount, 'requested amount');
    if (amount <= 0n || amount < BigInt(r.approved_paise) || typeof d.customerVisible !== 'boolean')
      throw c.badInput('Requested amount must cover the recorded approval.');
    const assignee = await responsible(db, ctx, d.assigneeId),
      why = c.plain(d.reason, 'change reason', 300, 10),
      institution = c.plain(d.institution, 'lender or administering authority', 150, 1);
    if (
      (institution !== r.institution || d.programme !== r.programme) &&
      (r.submitted_on || r.decision !== 'pending' || r.disbursed_paise !== '0')
    )
      throw c.fail('Use a new tracker for another institution after submission or a decision.');
    await db.query(
      'UPDATE funding_applications SET project_id=$1,institution=$2,programme=$3,requested_paise=$4,assignee_id=$5,follow_up=$6,next_action=$7,notes=$8,customer_visible=$9,revision=revision+1 WHERE id=$10 AND company_id=$11',
      [
        project?.id || null,
        institution,
        c.plain(d.programme, 'programme', 150),
        String(amount),
        assignee,
        c.optionalDate(d.followUp),
        c.plain(d.nextAction, 'next action', 300),
        c.paragraph(d.notes),
        d.customerVisible,
        r.id,
        ctx.companyId
      ]
    );
    await c.event(db, ctx, 'funding', r.id, 'application_updated', why, false, { previous: r, next: d });
    if (assignee !== r.assignee_id)
      await assignmentEvent(db, ctx, 'funding', r.id, r.assignee_id, assignee, why);
    return {
      message: 'Tracking details updated; requested, approved and disbursed amounts remain separate.'
    };
  });
}

export async function postFundingByIdProgress(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'status',
    'applicationReference',
    'submittedOn',
    'followUp',
    'nextAction',
    'notes',
    'reason'
  ]);
  // Re-authorise inside the write transaction as well as at the UI boundary.
  res.json(
    await c.context(req, async (db, ctx) =>
      c.once(db, ctx, req.body.operationKey, req.path, { ...req.body, actor: ctx.userId }, async () => {
        const r = await c.record(db, ctx, 'funding', req.params.id, { lock: true });
        if (!c.has(ctx, 'funding.manage')) {
          c.permit(ctx, 'funding.assigned.update');
          if (r.assignee_id !== ctx.userId) throw c.missing();
        }
        const d = req.body;
        c.expect(r, d.revision);
        const state = c.v.choice(
            d.status,
            [
              'preparing',
              'submitted',
              'under_review',
              'more_information',
              'decision_recorded',
              'closed',
              'withdrawn'
            ],
            'internal progress'
          ),
          transitions = {
            preparing: ['submitted', 'withdrawn'],
            submitted: ['under_review', 'more_information', 'withdrawn'],
            under_review: ['more_information', 'withdrawn'],
            more_information: ['submitted', 'under_review', 'withdrawn'],
            decision_recorded: ['under_review', 'closed'],
            closed: ['preparing'],
            withdrawn: ['preparing']
          };
        if (state !== r.status && !transitions[r.status]?.includes(state))
          throw c.fail(
            'Use a supported internal progress transition. Record an official decision separately.'
          );
        if (['closed', 'withdrawn'].includes(state) || ['closed', 'withdrawn'].includes(r.status))
          c.permit(ctx, 'funding.manage');
        const reference = c.plain(d.applicationReference, 'actual external application reference', 150),
          submitted = d.submittedOn ? await actualDate(db, d.submittedOn) : null;
        if (!['preparing', 'withdrawn'].includes(state) && (!reference || !submitted))
          throw c.badInput('Record the actual external application reference and submission date.');
        if (r.submitted_on && (reference !== r.application_reference || submitted !== r.submitted_on))
          throw c.fail(
            'The recorded submission identity is retained. Use a new tracker for a different application.'
          );
        const why = c.plain(d.reason, 'progress reason', 300, 10);
        await db.query(
          'UPDATE funding_applications SET status=$1,application_reference=$2,submitted_on=$3,follow_up=$4,next_action=$5,notes=$6,revision=revision+1 WHERE id=$7 AND company_id=$8',
          [
            state,
            reference,
            submitted,
            c.optionalDate(d.followUp),
            c.plain(d.nextAction, 'next action', 300),
            c.paragraph(d.notes),
            r.id,
            ctx.companyId
          ]
        );
        await c.event(db, ctx, 'funding', r.id, 'internal_progress_recorded', why, false, {
          previous: r,
          next: d
        });
        return {
          message:
            'Internal progress recorded. No external submission, approval or money receipt was performed.'
        };
      })
    )
  );
}

export async function postFundingByIdDecision(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'outcome',
    'approvedAmount',
    'recordedOn',
    'reference',
    'reason',
    'confirmRecord'
  ]);
  await mutate(req, res, 'decision', async (db, ctx, r, d) => {
    if(ctx.employeeScope && !c.has(ctx,'funding.manage') && r.assignee_id!==ctx.userId) throw c.missing();
    confirmed(d);
    if (!r.submitted_on || ['closed', 'withdrawn'].includes(r.status))
      throw c.fail('Record the actual submission on an open tracker first.');
    if (r.decision !== 'pending') c.permit(ctx, 'funding.correct');
    const outcome = c.v.choice(d.outcome, ['approved', 'rejected'], 'documented decision'),
      amount = money(d.approvedAmount, 'approved amount');
    if (
      (outcome === 'approved' && amount <= 0n) ||
      (outcome === 'rejected' && amount !== 0n) ||
      amount > BigInt(r.requested_paise) ||
      amount < BigInt(r.disbursed_paise)
    )
      throw c.badInput(
        'Approval must fit the requested amount and existing disbursements; rejection requires zero.'
      );
    const date = await actualDate(db, d.recordedOn);
    if (date < r.submitted_on) throw c.badInput('The decision cannot precede the recorded submission.');
    const ref = c.plain(d.reference, 'actual decision document reference', 200, 1),
      why = c.plain(d.reason, 'decision record reason', 300, 10);
    await db.query(
      "UPDATE funding_applications SET decision=$1,approved_paise=$2,decision_on=$3,decision_reference=$4,status='decision_recorded',revision=revision+1 WHERE id=$5 AND company_id=$6",
      [outcome, String(amount), date, ref, r.id, ctx.companyId]
    );
    await c.event(db, ctx, 'funding', r.id, 'supporting_decision_recorded', why, false, {
      previous: r,
      next: { outcome, approvedPaise: String(amount), recordedOn: date, reference: ref },
      providerVerified: false
    });
    return {
      message:
        'Supporting decision recorded by staff. It is not provider-verified and does not establish receipt of funds.'
    };
  });
}

export async function postFundingByIdDisbursements(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'amount',
    'postedOn',
    'externalReference',
    'recipient',
    'evidenceReference',
    'reason',
    'confirmRecord'
  ]);
  await mutate(req, res, 'funding.manage', async (db, ctx, r, d) => {
    requireManagedPermission(ctx, 'finance.post');
    confirmed(d);
    const amount = money(d.amount, 'actual disbursement');
    if (
      r.decision !== 'approved' ||
      ['closed', 'withdrawn'].includes(r.status) ||
      amount <= 0n ||
      BigInt(r.disbursed_paise) + amount > BigInt(r.approved_paise)
    )
      throw c.fail('Record only actual disbursements within the documented approval on an open tracker.');
    const date = await actualDate(db, d.postedOn);
    if (date < r.decision_on) throw c.badInput('The disbursement date cannot precede the recorded approval.');
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO funding_disbursements(id,company_id,application_id,amount_paise,external_reference,posted_on,recipient,evidence_reference,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        id,
        ctx.companyId,
        r.id,
        String(amount),
        c.plain(d.externalReference, 'actual disbursement transaction reference', 150, 1),
        date,
        c.plain(d.recipient, 'actual funds recipient', 150, 1),
        c.plain(d.evidenceReference, 'actual disbursement evidence reference', 200, 1),
        c.plain(d.reason, 'record reason', 300, 10),
        ctx.userId
      ]
    );
    await c.event(db, ctx, 'funding', r.id, 'disbursement_recorded', d.reason, false, {
      id,
      amountPaise: String(amount),
      previousDisbursedPaise: r.disbursed_paise,
      providerVerified: false
    });
    return {
      id,
      message:
        'Evidence-backed disbursement record saved. No money was transferred or invoice settled; recipient and supporting records remain staff-entered.'
    };
  });
}

export async function postFundingByIdDisbursementsByEntryReverse(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'revision',
    'postedOn',
    'evidenceReference',
    'reason',
    'confirmRecord'
  ]);
  await mutate(req, res, 'funding.correct', async (db, ctx, r, d) => {
    confirmed(d);
    const source = (
      await db.query(
        'SELECT * FROM funding_disbursements WHERE id=$1 AND application_id=$2 AND company_id=$3 AND amount_paise>0',
        [c.v.uuid(req.params.entry), r.id, ctx.companyId]
      )
    ).rows[0];
    if (!source) throw c.missing();
    if ((await db.query('SELECT 1 FROM funding_disbursements WHERE reverses_id=$1', [source.id])).rowCount)
      throw c.fail('This entry already has a correction.');
    const date = await actualDate(db, d.postedOn);
    if (date < source.posted_on) throw c.badInput('Correction cannot precede its source.');
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO funding_disbursements(id,company_id,application_id,amount_paise,posted_on,recipient,evidence_reference,reason,actor_id,reverses_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        id,
        ctx.companyId,
        r.id,
        String(-BigInt(source.amount_paise)),
        date,
        source.recipient,
        c.plain(d.evidenceReference, 'correction evidence', 200, 1),
        c.plain(d.reason, 'correction reason', 300, 10),
        ctx.userId,
        source.id
      ]
    );
    await c.event(db, ctx, 'funding', r.id, 'disbursement_corrected', d.reason, false, {
      id,
      reversesId: source.id,
      amountPaise: String(-BigInt(source.amount_paise))
    });
    return {
      id,
      message:
        'Equal correcting entry appended. This corrects tracking only; it does not record or send a cash refund.'
    };
  });
}
