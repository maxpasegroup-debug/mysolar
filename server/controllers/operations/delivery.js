import { prepareResolution } from '../../operations/retention.js';
import { installationGate } from '../../operations/installation.js';
import * as c from '../../operations/core.js';
import { milestoneCodes, taskCompletionGuard } from '../../operations/project-coordination.js';
import { requireOpenTaskProject } from '../../models/operations/project-coordination.js';
import { assignmentEvent, employeeWork, projectTaskLink } from '../../operations/work-handoffs.js';
import { createService } from '../../models/operations/delivery.js';

export async function postProjects(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'contactId',
    'orderId',
    'leadId',
    'reference',
    'name',
    'location',
    'scope',
    'equipment',
    'capacity',
    'managerId',
    'scheduledDate',
    'reason'
  ]);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'projects.manage');
      return c.once(db, ctx, d.operationKey, 'project.create', d, async () => {
        const contact = await c.relation(db, ctx, 'contacts', c.v.uuid(d.contactId)),
          order = await c.relation(db, ctx, 'orders', c.optionalId(d.orderId)),
          lead = await c.relation(db, ctx, 'leads', c.optionalId(d.leadId));
        if (
          order &&
          (order.contact_id !== contact.id ||
            !['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status))
        )
          throw c.fail('Choose a confirmed order for this customer.');
        if (
          lead &&
          (lead.contact_id !== contact.id || !['qualified', 'opportunity', 'won'].includes(lead.stage))
        )
          throw c.fail('Choose a qualified lead or opportunity for this customer.');
        if (!order && c.plain(d.reason, 'standalone project authorization', 300, 10).length < 10)
          throw c.badInput();
        const manager = await c.employee(db, ctx, c.v.uuid(d.managerId), ['projects.manage']),
          id = c.randomUUID();
        const scope = order
          ? [
              order.terms.quote.installation_scope,
              order.terms.quote.included,
              order.terms.quote.excluded ? 'Excludes: ' + order.terms.quote.excluded : ''
            ]
              .filter(Boolean)
              .join('\n')
          : c.paragraph(d.scope);
        if (!scope) throw c.fail('Record the agreed project scope before creating the project.');
        const equipment = order
          ? order.terms.items
              .map((i) =>
                [i.description, i.quantity, i.unit, i.brand, i.model, i.specifications]
                  .filter(Boolean)
                  .join(' · ')
              )
              .join('\n')
          : c.paragraph(d.equipment);
        await db.query(
          'INSERT INTO installation_projects(id,company_id,contact_id,order_id,lead_id,reference,name,location,scope,equipment,capacity,manager_id,scheduled_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
          [
            id,
            ctx.companyId,
            contact.id,
            order?.id || null,
            lead?.id || null,
            c.plain(d.reference, 'project reference', 80, 1),
            c.plain(d.name, 'project name', 150, 1),
            c.plain(d.location, 'project location', 500, 1),
            scope,
            equipment,
            c.plain(d.capacity, 'supplied capacity', 100),
            manager,
            c.optionalDate(d.scheduledDate)
          ]
        );
        for (const [i, code] of milestoneCodes.entries())
          await db.query(
            'INSERT INTO project_milestones(project_id,company_id,code,title,position,evidence_required,field_editable) VALUES($1,$2,$3,$4,$5,$6,$7)',
            [
              id,
              ctx.companyId,
              code,
              code[0].toUpperCase() + code.slice(1),
              (i + 1) * 10,
              ['inspection', 'commissioning', 'handover'].includes(code),
              ['survey', 'installation'].includes(code)
            ]
          );
        await db.query('INSERT INTO project_assignments(project_id,company_id,user_id) VALUES($1,$2,$3)', [
          id,
          ctx.companyId,
          manager
        ]);
        await c.event(db, ctx, 'projects', id, 'created', c.paragraph(d.reason));
        await c.notify(db, ctx, 'projects', id, 'A project was assigned to you.', { assignee: manager });
        return {
          id,
          message: 'Project created with pending milestones. No installation or approval has been assumed.'
        };
      });
    })
  );
}

export async function postProjectsByIdAssign(req, res) {
  c.v.body(req.body, ['revision', 'userId', 'action']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const p = await c.record(db, ctx, 'projects', req.params.id, { lock: true, write: true });
      c.expect(p, d.revision);
      if (['completed', 'cancelled'].includes(p.status))
        throw c.fail('Assignments are closed for this project.');
      const userId = await c.employee(db, ctx, c.v.uuid(d.userId), [
          'projects.read',
          'projects.assigned.read'
        ]),
        action = c.v.choice(d.action, ['assign', 'remove', 'manager'], 'assignment action');
      if (action === 'remove') {
        const work = await employeeWork(db, ctx.companyId, userId, p.id);
        if (work.tasks.length || work.stages.length || work.service.length)
          throw c.fail(
            'Transfer or close this employee?s outstanding project work before removing them from the team.'
          );
      }
      if (action === 'remove' && userId === p.manager_id)
        throw c.fail('The project manager must remain assigned.');
      if (action === 'manager') await c.employee(db, ctx, userId, ['projects.manage']);
      if (action === 'assign' || action === 'manager')
        await db.query(
          'INSERT INTO project_assignments(project_id,company_id,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [p.id, ctx.companyId, userId]
        );
      else
        await db.query(
          'DELETE FROM project_assignments WHERE project_id=$1 AND company_id=$2 AND user_id=$3',
          [p.id, ctx.companyId, userId]
        );
      if (action === 'manager')
        await db.query('UPDATE installation_projects SET manager_id=$1 WHERE id=$2 AND company_id=$3', [
          userId,
          p.id,
          ctx.companyId
        ]);
      await db.query('UPDATE installation_projects SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        p.id,
        ctx.companyId
      ]);
      await assignmentEvent(
        db,
        ctx,
        'projects',
        p.id,
        action === 'manager' ? p.manager_id : action === 'remove' ? userId : null,
        action === 'remove' ? null : userId,
        'Project team action: ' + action,
        { responsibility: action === 'manager' ? 'project_manager' : 'project_team' }
      );
      await c.notify(db, ctx, 'projects', p.id, 'Your project assignment changed.', { assignee: userId });
      return { message: 'Project team updated.' };
    })
  );
}

export async function postProjectsByIdMilestones(req, res) {
  c.v.body(req.body, ['revision', 'code', 'status', 'notes', 'evidenceReference']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'projects.progress');
      const p = await c.record(db, ctx, 'projects', req.params.id, { lock: true });
      c.expect(p, d.revision);
      if (!['pending', 'active', 'on_hold'].includes(p.status)) throw c.fail('This project is closed.');
      const code = c.plain(d.code, 'stage code', 40, 1),
        stage = (
          await db.query(
            'SELECT * FROM project_milestones WHERE project_id=$1 AND company_id=$2 AND code=$3',
            [p.id, ctx.companyId, code]
          )
        ).rows[0];
      if (!stage) throw c.missing();
      const status = c.v.choice(
          d.status,
          ['pending', 'in_progress', 'blocked', 'done', 'not_applicable'],
          'milestone state'
        ),
        manager = c.has(ctx, 'projects.manage'),
        notes = c.paragraph(d.notes),
        evidence = c.plain(d.evidenceReference, 'record reference', 200);
      if (!manager && (!stage.field_editable || (stage.assignee_id && stage.assignee_id !== ctx.userId)))
        throw c.fail(
          'Field employees may update assigned survey and installation progress. Managers record inspection, commissioning and handover.'
        );
      if (!notes) throw c.fail('Record what was done or why the milestone is not applicable.');
      if (status === 'not_applicable' && notes.length < 10)
        throw c.fail('Explain non-applicability in at least ten characters.');
      if (status === 'not_applicable' && !manager)
        throw c.fail('Only a project manager can record non-applicability.');
      if (status === 'blocked' && notes.length < 10)
        throw c.fail('Explain the blocker in at least ten characters.');
      if (
        ['in_progress', 'done'].includes(status) &&
        stage.start_date &&
        (
          await db.query("SELECT 1 WHERE $1::date>(now() AT TIME ZONE 'Asia/Kolkata')::date", [
            stage.start_date
          ])
        ).rowCount
      )
        throw c.fail('This stage has a future start date. Update its schedule before starting.');
      if (status === 'done' && stage.evidence_required && !evidence)
        throw c.fail(
          'Record a supporting inspection, commissioning or handover reference. Supporting files may be uploaded through the protected project file controls; independent verification is not implied.'
        );
      await installationGate(db, ctx, p, code, status);
      const old = (
        await db.query(
          'SELECT status FROM project_milestones WHERE project_id=$1 AND company_id=$2 AND code=$3',
          [p.id, ctx.companyId, code]
        )
      ).rows[0];
      if (old.status === 'done' && !manager) throw c.fail('A manager must reopen a completed milestone.');
      if (
        ['done', 'not_applicable'].includes(stage.status) &&
        !['done', 'not_applicable'].includes(status) &&
        (
          await db.query(
            "SELECT 1 FROM project_milestones WHERE project_id=$1 AND company_id=$2 AND position>$3 AND status IN ('done','not_applicable') LIMIT 1",
            [p.id, ctx.companyId, stage.position]
          )
        ).rowCount
      )
        throw c.fail('Reopen later completed stages first to preserve the timeline.');
      if (['done', 'not_applicable'].includes(status)) {
        if (
          (
            await db.query(
              "SELECT 1 FROM business_tasks WHERE company_id=$1 AND project_id=$2 AND milestone_code=$3 AND status NOT IN ('completed','cancelled') LIMIT 1",
              [ctx.companyId, p.id, code]
            )
          ).rowCount
        )
          throw c.fail('Finish or explicitly cancel this stage?s outstanding tasks first.');
        if (
          (
            await db.query(
              "SELECT 1 FROM project_milestones WHERE project_id=$1 AND company_id=$2 AND position<$3 AND status NOT IN ('done','not_applicable') LIMIT 1",
              [p.id, ctx.companyId, stage.position]
            )
          ).rowCount
        )
          throw c.fail('Complete earlier milestones or document their non-applicability first.');
      }
      await db.query(
        "UPDATE project_milestones SET status=$1,notes=$2,evidence_reference=$3,updated_by=$4,updated_at=now(),blocker_reason=$8,completed_at=CASE WHEN $1='done' THEN now() ELSE NULL END WHERE project_id=$5 AND company_id=$6 AND code=$7",
        [status, notes, evidence, ctx.userId, p.id, ctx.companyId, code, status === 'blocked' ? notes : '']
      );
      await db.query('UPDATE installation_projects SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        p.id,
        ctx.companyId
      ]);
      await c.event(
        db,
        ctx,
        'projects',
        p.id,
        'milestone_' + code + '_' + status,
        notes,
        stage.customer_visible && status !== 'blocked',
        { stage: code, previous: stage.status, next: status }
      );
      if (status === 'done') {
        const contact = await c.relation(db, ctx, 'contacts', p.contact_id);
        if (stage.customer_visible && contact.user_id)
          await c.notify(
            db,
            ctx,
            'projects',
            p.id,
            'Project milestone recorded: ' + code + '. This is a distributor-entered record.',
            { customer: contact.user_id }
          );
        await c.notify(db, ctx, 'projects', p.id, 'A project milestone was completed.', {
          assignee: p.manager_id
        });
      }
      return {
        message:
          'Milestone record saved. It is a staff-entered progress record, not independent regulatory approval.'
      };
    })
  );
}

export async function postProjectsByIdActions(req, res) {
  c.v.body(req.body, ['revision', 'action', 'reference', 'notes']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const p = await c.record(db, ctx, 'projects', req.params.id, { lock: true, write: true });
      c.expect(p, d.revision);
      const action = c.v.choice(d.action, ['active', 'on_hold', 'completed', 'cancelled'], 'project action'),
        transitions = {
          pending: ['active', 'cancelled'],
          active: ['on_hold', 'completed', 'cancelled'],
          on_hold: ['active', 'cancelled']
        };
      if (!transitions[p.status]?.includes(action)) throw c.fail('This project cannot move to that stage.');
      const reference = c.plain(d.reference, 'completion reference', 200),
        notes = c.paragraph(d.notes);
      if (!notes) throw c.fail('Record the reason or completion notes.');
      if (
        ['completed', 'cancelled'].includes(action) &&
        (
          await db.query(
            'SELECT 1 FROM business_tasks t WHERE t.company_id=$1 AND ' +
              projectTaskLink('t', '$2') +
              " AND t.status NOT IN ('completed','cancelled') LIMIT 1",
            [ctx.companyId, p.id]
          )
        ).rowCount
      )
        throw c.fail(
          'Transfer, finish or explicitly cancel outstanding project tasks before closing this project.'
        );
      if (action === 'completed') {
        await installationGate(db, ctx, p, 'completion', 'done');
        if (
          (
            await db.query(
              'SELECT 1 FROM business_tasks t WHERE t.company_id=$1 AND ' +
                projectTaskLink('t', '$2') +
                " AND t.status NOT IN ('completed','cancelled') LIMIT 1",
              [ctx.companyId, p.id]
            )
          ).rowCount
        )
          throw c.fail(
            'Complete or explicitly cancel all outstanding project tasks before closing the project.'
          );
        if (!reference) throw c.fail('Record the actual completion/handover reference.');
        if (
          (
            await db.query(
              "SELECT 1 FROM project_milestones WHERE project_id=$1 AND company_id=$2 AND status NOT IN ('done','not_applicable') LIMIT 1",
              [p.id, ctx.companyId]
            )
          ).rowCount
        )
          throw c.fail('Every milestone must be completed or have documented non-applicability.');
      }
      await db.query(
        "UPDATE installation_projects SET status=$1,completion_reference=$2,completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END,revision=revision+1 WHERE id=$3 AND company_id=$4",
        [action, reference, p.id, ctx.companyId]
      );
      await c.event(db, ctx, 'projects', p.id, action, notes, true);
      const customer = await c.relation(db, ctx, 'contacts', p.contact_id);
      if (customer.user_id)
        await c.notify(db, ctx, 'projects', p.id, 'Project updated: ' + action.replaceAll('_', ' ') + '.', {
          customer: customer.user_id
        });
      if (customer.user_id && action === 'completed')
        await db.query(
          "UPDATE customer_referrals SET status='pending_review',outcome_project_id=$2,outcome_reference=$3,updated_at=now() WHERE referred_user_id=$1 AND status='awaiting_installation'",
          [customer.user_id, p.id, reference]
        );
      return {
        message:
          action === 'completed'
            ? 'Project completion recorded. Any linked referral is pending handover review; no reward is automatically approved.'
            : 'Project status recorded. No payment or external approval is implied.'
      };
    })
  );
}

export async function postTasks(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'title',
    'description',
    'contactId',
    'orderId',
    'projectId',
    'serviceId',
    'assigneeId',
    'priority',
    'dueDate'
  ]);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'tasks.manage');
      return c.once(db, ctx, d.operationKey, 'task.create', d, async () => {
        const relations = {
            contacts: c.optionalId(d.contactId),
            orders: c.optionalId(d.orderId),
            projects: c.optionalId(d.projectId),
            service: c.optionalId(d.serviceId)
          },
          rows = {};
        for (const [kind, id] of Object.entries(relations)) {
          if (!id) continue;
          c.readPermission(ctx, kind);
          rows[kind] = await c.record(db, ctx, kind, id);
        }
        const customerIds = Object.values(rows).map((r) => r.contact_id || r.id);
        if (new Set(customerIds).size > 1)
          throw c.fail('All linked task records must belong to the same customer.');
        if (
          (rows.projects?.order_id && rows.orders && rows.projects.order_id !== rows.orders.id) ||
          (rows.service?.project_id && rows.projects && rows.service.project_id !== rows.projects.id) ||
          (rows.service?.order_id && rows.orders && rows.service.order_id !== rows.orders.id)
        )
          throw c.fail('Linked task records must describe the same order, project and service work.');
        const assignee = await c.employee(db, ctx, c.v.uuid(d.assigneeId), ['tasks.own']);
        if (rows.projects && !c.has(ctx, 'projects.manage'))
          throw c.fail('Project task assignment requires project management permission.');
        if (
          rows.projects &&
          !(
            await db.query(
              'SELECT 1 FROM project_assignments WHERE project_id=$1 AND company_id=$2 AND user_id=$3',
              [rows.projects.id, ctx.companyId, assignee]
            )
          ).rowCount
        )
          throw c.fail('Assign this employee to the project first.');
        if (rows.service && rows.service.assignee_id !== assignee && !c.has(ctx, 'service.manage'))
          throw c.fail('Assign service work through the service manager.');
        await requireOpenTaskProject(db, ctx, {
          project_id: relations.projects,
          order_id: relations.orders,
          service_id: relations.service
        });
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO business_tasks(id,company_id,title,description,contact_id,order_id,project_id,service_id,assignee_id,priority,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          [
            id,
            ctx.companyId,
            c.plain(d.title, 'task title', 150, 1),
            c.paragraph(d.description),
            relations.contacts,
            relations.orders,
            relations.projects,
            relations.service,
            assignee,
            c.priority(d.priority),
            c.optionalDate(d.dueDate)
          ]
        );
        await c.event(db, ctx, 'tasks', id, 'assigned');
        await c.notify(db, ctx, 'tasks', id, 'A task was assigned to you.', { assignee });
        return { id, message: 'Task assigned.' };
      });
    })
  );
}

export async function postTasksByIdUpdate(req, res) {
  c.v.body(
    req.body,
    ['revision', 'status', 'completionNotes', 'assigneeId', 'evidenceReference', 'reason'],
    ['revision', 'status', 'completionNotes', 'assigneeId']
  );
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const t = await c.record(db, ctx, 'tasks', req.params.id, { lock: true });
      c.expect(t, d.revision);
      if (['completed', 'cancelled'].includes(t.status)) throw c.fail('Closed task history is read-only.');
      const status = c.v.choice(
          d.status,
          ['open', 'in_progress', 'blocked', 'completed', 'cancelled'],
          'task status'
        ),
        allowed = {
          open: ['in_progress', 'blocked', 'cancelled'],
          in_progress: ['blocked', 'completed', 'cancelled'],
          blocked: ['in_progress', 'cancelled'],
          completed: [],
          cancelled: []
        };
      if (status !== t.status && !allowed[t.status].includes(status))
        throw c.fail('This task cannot move to that stage.');
      if (status === 'cancelled') c.permit(ctx, 'tasks.manage');
      const assignee = await c.employee(db, ctx, c.v.uuid(d.assigneeId), ['tasks.own']);
      if (assignee !== t.assignee_id) {
        c.permit(ctx, 'tasks.manage');
        const linked = await requireOpenTaskProject(db, ctx, t);
        if (
          linked &&
          !(
            await db.query(
              'SELECT 1 FROM project_assignments WHERE project_id=$1 AND company_id=$2 AND user_id=$3',
              [linked.id, ctx.companyId, assignee]
            )
          ).rowCount
        )
          throw c.fail('Add the receiving employee to the linked project team first.');
      }
      if (
        t.project_id &&
        !(
          await db.query(
            'SELECT 1 FROM project_assignments WHERE project_id=$1 AND company_id=$2 AND user_id=$3',
            [t.project_id, ctx.companyId, assignee]
          )
        ).rowCount
      )
        throw c.fail('Task assignee must belong to the project team.');
      const notes = c.paragraph(d.completionNotes);
      if (['completed', 'blocked', 'cancelled'].includes(status) && !notes)
        throw c.fail('Enter completion notes or the reason this task is blocked/cancelled.');
      const evidence =
        d.evidenceReference === undefined
          ? t.evidence_reference
          : c.plain(d.evidenceReference, 'evidence reference', 200);
      await taskCompletionGuard(db, ctx, t, status, evidence);
      const why =
        assignee !== t.assignee_id ? c.plain(d.reason || notes, 'reassignment reason', 300, 10) : '';
      await db.query(
        "UPDATE business_tasks SET status=$1,completion_notes=$2,assignee_id=$3,revision=revision+1,evidence_reference=$6,blocker_reason=$7,completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END WHERE id=$4 AND company_id=$5",
        [status, notes, assignee, t.id, ctx.companyId, evidence, status === 'blocked' ? notes : '']
      );
      if (assignee !== t.assignee_id)
        await assignmentEvent(db, ctx, 'tasks', t.id, t.assignee_id, assignee, why);
      await c.event(db, ctx, 'tasks', t.id, status, notes);
      if (assignee !== t.assignee_id)
        await c.notify(db, ctx, 'tasks', t.id, 'A task was reassigned to you.', { assignee });
      return { message: 'Task progress recorded.' };
    })
  );
}

export async function postService(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'contactId',
    'orderId',
    'projectId',
    'productId',
    'reference',
    'issue',
    'priority',
    'assigneeId',
    'followUp',
    'warrantyTerms',
    'warrantyReference'
  ]);
  res.status(201).json(await c.context(req, (db, ctx) => createService(db, ctx, req.body)));
}

export async function postServiceByIdUpdate(req, res) {
  c.v.body(
    req.body,
    [
      'revision',
      'status',
      'assigneeId',
      'followUp',
      'resolution',
      'internalNotes',
      'customerUpdate',
      'resolutionReference'
    ],
    ['revision', 'status', 'assigneeId', 'followUp', 'resolution', 'internalNotes', 'customerUpdate']
  );
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const s = await c.record(db, ctx, 'service', req.params.id, { lock: true });
      c.expect(s, d.revision);
      const manager = c.has(ctx, 'service.manage');
      if (!manager && s.assignee_id !== ctx.userId) throw c.missing();
      const status = c.v.choice(
          d.status,
          ['received', 'triaged', 'assigned', 'in_progress', 'awaiting_customer', 'resolved', 'closed'],
          'service status'
        ),
        allowed = {
          received: ['triaged'],
          triaged: ['assigned', 'awaiting_customer'],
          assigned: ['in_progress', 'awaiting_customer'],
          in_progress: ['awaiting_customer', 'resolved'],
          awaiting_customer: ['assigned', 'in_progress'],
          resolved: ['closed', 'in_progress'],
          closed: []
        };
      await prepareResolution(db, ctx, s, d, status);
      if (status !== s.status && !allowed[s.status].includes(status))
        throw c.fail('Move through the next service stage.');
      if (!manager && ['triaged', 'assigned', 'closed'].includes(status))
        throw c.fail('A service manager must triage, assign and close requests.');
      const assignee = c.optionalId(d.assigneeId);
      if (assignee !== s.assignee_id) {
        c.permit(ctx, 'service.manage');
        if (
          (
            await db.query(
              "SELECT 1 FROM business_tasks WHERE company_id=$1 AND service_id=$2 AND assignee_id=$3 AND status NOT IN ('completed','cancelled') LIMIT 1",
              [ctx.companyId, s.id, s.assignee_id]
            )
          ).rowCount
        )
          throw c.fail(
            'Transfer outstanding service tasks first, or use the reviewed project/employee handoff.'
          );
      }
      await c.employee(db, ctx, assignee, ['service.manage', 'service.assigned']);
      if (['assigned', 'in_progress'].includes(status) && !assignee)
        throw c.fail('Assign a service employee before starting work.');
      const resolution = c.paragraph(d.resolution);
      if (['resolved', 'closed'].includes(status) && !resolution)
        throw c.fail('Record the actual resolution.');
      await db.query(
        'UPDATE service_requests SET status=$1,assignee_id=$2,follow_up=$3,resolution=$4,revision=revision+1 WHERE id=$5 AND company_id=$6',
        [status, assignee, c.optionalDate(d.followUp), resolution, s.id, ctx.companyId]
      );
      await c.event(db, ctx, 'service', s.id, status, c.paragraph(d.internalNotes));
      if (assignee !== s.assignee_id)
        await assignmentEvent(
          db,
          ctx,
          'service',
          s.id,
          s.assignee_id,
          assignee,
          c.paragraph(d.internalNotes) || 'Service responsibility updated by an authorised manager.'
        );
      if (resolution !== s.resolution)
        await c.event(db, ctx, 'service', s.id, 'resolution_recorded', resolution);
      const update = c.paragraph(d.customerUpdate);
      if (status !== s.status) {
        await c.event(db, ctx, 'service', s.id, 'status_' + status, '', true);
        if (!update) {
          const contact = await c.relation(db, ctx, 'contacts', s.contact_id);
          if (contact.user_id)
            await c.notify(
              db,
              ctx,
              'service',
              s.id,
              'Service status updated: ' + status.replaceAll('_', ' ') + '.',
              { customer: contact.user_id }
            );
        }
      }
      if (update) {
        await c.event(db, ctx, 'service', s.id, 'customer_update', update, true);
        const contact = await c.relation(db, ctx, 'contacts', s.contact_id);
        if (contact.user_id)
          await c.notify(db, ctx, 'service', s.id, 'A service update is available.', {
            customer: contact.user_id
          });
      }
      if (assignee && assignee !== s.assignee_id)
        await c.notify(db, ctx, 'service', s.id, 'Service work was assigned to you.', { assignee });
      return {
        message:
          'Service progress saved. Internal notes remain private; only the explicit customer update is shared.'
      };
    })
  );
}
