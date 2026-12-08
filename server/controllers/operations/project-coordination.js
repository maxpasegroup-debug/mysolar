import * as c from '../../operations/core.js';
import { assignmentEvent, handoffPreview, performHandoff } from '../../operations/work-handoffs.js';
import {
  closedTask,
  requireOpenTaskProject,
  taskProject
} from '../../models/operations/project-coordination.js';

export async function postProjectsByIdStages(req, res) {
  c.v.body(req.body, [
    'revision',
    'code',
    'title',
    'position',
    'startDate',
    'dueDate',
    'assigneeId',
    'customerAction',
    'evidenceRequired',
    'fieldEditable',
    'customerVisible',
    'reason'
  ]);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const p = await c.record(db, ctx, 'projects', req.params.id, { write: true, lock: true });
      c.expect(p, d.revision);
      if (['completed', 'cancelled'].includes(p.status)) throw c.fail('This project is closed.');
      const code = c.plain(d.code, 'stage code', 40, 1);
      if (
        !/^[a-z][a-z0-9_]{0,39}$/.test(code) ||
        !Number.isInteger(d.position) ||
        d.position < 1 ||
        d.position > 10000
      )
        throw c.badInput('Use a short stage code and an order number between 1 and 10000.');
      const why = c.plain(d.reason, 'configuration reason', 300, 10),
        old = (
          await db.query(
            'SELECT * FROM project_milestones WHERE company_id=$1 AND project_id=$2 AND code=$3',
            [ctx.companyId, p.id, code]
          )
        ).rows[0];
      if ([d.evidenceRequired, d.fieldEditable, d.customerVisible].some((x) => typeof x !== 'boolean'))
        throw c.badInput();
      if (
        ['inspection', 'commissioning', 'handover'].includes(code) &&
        (!d.evidenceRequired || d.fieldEditable)
      )
        throw c.fail(
          'Inspection, commissioning and handover require evidence and manager-controlled progress.'
        );
      if (!old || old.position !== d.position) {
        const done = (
          await db.query(
            "SELECT max(position)::int AS position FROM project_milestones WHERE company_id=$1 AND project_id=$2 AND status IN ('done','not_applicable')",
            [ctx.companyId, p.id]
          )
        ).rows[0].position;
        if ((old && ['done', 'not_applicable'].includes(old.status)) || (done !== null && d.position <= done))
          throw c.fail(
            'Completed stage ordering is historical. Place new or moved stages after completed work.'
          );
      }
      const start = c.optionalDate(d.startDate),
        due = c.optionalDate(d.dueDate);
      if (start && due && start > due) throw c.badInput('Start date must not follow the deadline.');
      const assignee = await c.employee(db, ctx, c.optionalId(d.assigneeId), ['projects.progress']);
      if (
        assignee &&
        !(
          await db.query(
            'SELECT 1 FROM project_assignments WHERE project_id=$1 AND company_id=$2 AND user_id=$3',
            [p.id, ctx.companyId, assignee]
          )
        ).rowCount
      )
        throw c.fail('Assign this employee to the project team first.');
      await db.query(
        `INSERT INTO project_milestones(project_id,company_id,code,title,position,start_date,due_date,assignee_id,customer_action,evidence_required,field_editable,customer_visible) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(project_id,code) DO UPDATE SET title=$4,position=$5,start_date=$6,due_date=$7,assignee_id=$8,customer_action=$9,evidence_required=$10,field_editable=$11,customer_visible=$12,updated_at=now(),updated_by=$13`,
        [
          p.id,
          ctx.companyId,
          code,
          c.plain(d.title, 'stage title', 100, 1),
          d.position,
          start,
          due,
          assignee,
          c.plain(d.customerAction || '', 'customer action', 500),
          d.evidenceRequired,
          d.fieldEditable,
          d.customerVisible,
          ctx.userId
        ]
      );
      await db.query('UPDATE installation_projects SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        p.id,
        ctx.companyId
      ]);
      await c.event(db, ctx, 'projects', p.id, 'stage_configured', why, false, {
        stage: code,
        previous: old || null,
        next: d
      });
      if ((old?.assignee_id || null) !== assignee)
        await assignmentEvent(db, ctx, 'projects', p.id, old?.assignee_id || null, assignee, why, {
          stage: code
        });
      return {
        message: 'Stage, responsibility and schedule saved. No completion or external approval was assumed.'
      };
    })
  );
}

export async function postTasksByIdCoordination(req, res) {
  c.v.body(req.body, [
    'revision',
    'startDate',
    'dueDate',
    'milestoneCode',
    'evidenceRequired',
    'evidenceReference',
    'reason'
  ]);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'tasks.manage');
      const t = await c.record(db, ctx, 'tasks', req.params.id, { lock: true });
      c.expect(t, d.revision);
      if (closedTask(t)) throw c.fail('Completed or cancelled tasks are historical.');
      const p = await requireOpenTaskProject(db, ctx, t),
        why = c.plain(d.reason, 'schedule reason', 300, 10),
        start = c.optionalDate(d.startDate),
        due = c.optionalDate(d.dueDate),
        code = d.milestoneCode ? c.plain(d.milestoneCode, 'stage code', 40, 1) : null;
      if (p) {
        await c.record(db, ctx, 'projects', p.id, { write: true });
        if (
          !(
            await db.query(
              'SELECT 1 FROM project_assignments WHERE project_id=$1 AND company_id=$2 AND user_id=$3',
              [p.id, ctx.companyId, t.assignee_id]
            )
          ).rowCount
        )
          throw c.fail('Add the task assignee to the project team first.');
      }
      if (
        code &&
        (!p ||
          !(
            await db.query(
              'SELECT 1 FROM project_milestones WHERE project_id=$1 AND company_id=$2 AND code=$3',
              [p.id, ctx.companyId, code]
            )
          ).rowCount)
      )
        throw c.badInput('Choose a stage on this task’s project.');
      if ((start && due && start > due) || typeof d.evidenceRequired !== 'boolean')
        throw c.badInput('Check the schedule and evidence requirement.');
      await db.query(
        'UPDATE business_tasks SET start_date=$1,due_date=$2,milestone_code=$3,project_id=coalesce(project_id,$4),evidence_required=$5,evidence_reference=$6,revision=revision+1 WHERE id=$7 AND company_id=$8',
        [
          start,
          due,
          code,
          p?.id || null,
          d.evidenceRequired,
          c.plain(d.evidenceReference, 'evidence reference', 200),
          t.id,
          ctx.companyId
        ]
      );
      await c.event(db, ctx, 'tasks', t.id, 'coordination_saved', why, false, {
        previous: {
          start: t.start_date,
          due: t.due_date,
          stage: t.milestone_code,
          evidenceRequired: t.evidence_required
        },
        next: d
      });
      return { message: 'Task schedule, stage and evidence requirements saved.' };
    })
  );
}

export async function postTasksByIdDependencies(req, res) {
  c.v.body(req.body, ['revision', 'dependsOnId', 'action', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'tasks.manage');
      const task = await c.record(db, ctx, 'tasks', req.params.id, { lock: true });
      c.expect(task, d.revision);
      if (closedTask(task)) throw c.fail('Closed tasks cannot change dependencies.');
      await requireOpenTaskProject(db, ctx, task);
      const other = await c.record(db, ctx, 'tasks', d.dependsOnId),
        action = c.v.choice(d.action, ['add', 'remove'], 'dependency action'),
        why = c.plain(d.reason, 'dependency reason', 300, 10);
      if (task.id === other.id) throw c.fail('A task cannot depend on itself.');
      const p = await taskProject(db, ctx, task),
        op = await taskProject(db, ctx, other);
      if (
        p?.id !== op?.id ||
        (!p &&
          [task.contact_id, task.order_id, task.service_id].join('|') !==
            [other.contact_id, other.order_id, other.service_id].join('|'))
      )
        throw c.fail('Dependencies must belong to the same project or customer work.');
      if (p) await c.record(db, ctx, 'projects', p.id, { write: true });
      if (action === 'add') {
        const cycle = await db.query(
          'WITH RECURSIVE chain AS (SELECT depends_on_id FROM task_dependencies WHERE company_id=$1 AND task_id=$2 UNION SELECT d.depends_on_id FROM task_dependencies d JOIN chain x ON d.task_id=x.depends_on_id WHERE d.company_id=$1) SELECT 1 FROM chain WHERE depends_on_id=$3',
          [ctx.companyId, other.id, task.id]
        );
        if (cycle.rowCount) throw c.fail('This dependency would create a cycle.');
        await db.query(
          'INSERT INTO task_dependencies(company_id,task_id,depends_on_id,created_by) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [ctx.companyId, task.id, other.id, ctx.userId]
        );
      } else
        await db.query(
          'DELETE FROM task_dependencies WHERE company_id=$1 AND task_id=$2 AND depends_on_id=$3',
          [ctx.companyId, task.id, other.id]
        );
      await db.query('UPDATE business_tasks SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        task.id,
        ctx.companyId
      ]);
      await c.event(db, ctx, 'tasks', task.id, 'dependency_' + action, why, false, { dependsOnId: other.id });
      return { message: 'Task prerequisite updated. Existing history was preserved.' };
    })
  );
}

export async function postTasksByIdChecklist(req, res) {
  c.v.body(req.body, ['revision', 'label', 'required']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'tasks.manage');
      const t = await c.record(db, ctx, 'tasks', req.params.id, { lock: true });
      c.expect(t, d.revision);
      await requireOpenTaskProject(db, ctx, t);
      if (closedTask(t) || typeof d.required !== 'boolean')
        throw c.fail('Add checklist items only to open tasks.');
      if (
        (
          await db.query(
            'SELECT count(*)::int AS n FROM task_checklist WHERE company_id=$1 AND task_id=$2 AND active',
            [ctx.companyId, t.id]
          )
        ).rows[0].n >= 30
      )
        throw c.fail('Use at most thirty active checklist items.');
      const id = c.randomUUID();
      await db.query(
        'INSERT INTO task_checklist(id,company_id,task_id,label,required) VALUES($1,$2,$3,$4,$5)',
        [id, ctx.companyId, t.id, c.plain(d.label, 'checklist item', 200, 1), d.required]
      );
      await db.query('UPDATE business_tasks SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        t.id,
        ctx.companyId
      ]);
      await c.event(db, ctx, 'tasks', t.id, 'checklist_added', '', false, {
        itemId: id,
        label: d.label,
        required: d.required
      });
      return { message: 'Checklist item added.', id };
    })
  );
}

export async function postTasksByIdChecklistByItemId(req, res) {
  c.v.body(req.body, ['revision', 'done', 'evidenceReference', 'notes', 'retire']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const t = await c.record(db, ctx, 'tasks', req.params.id, { lock: true });
      c.expect(t, d.revision);
      await requireOpenTaskProject(db, ctx, t);
      if (closedTask(t)) throw c.fail('Closed checklist history is read-only.');
      if (typeof d.done !== 'boolean' || typeof d.retire !== 'boolean') throw c.badInput();
      if (d.retire) c.permit(ctx, 'tasks.manage');
      const old = (
        await db.query(
          'SELECT * FROM task_checklist WHERE id=$1 AND task_id=$2 AND company_id=$3 AND active',
          [c.v.uuid(req.params.itemId), t.id, ctx.companyId]
        )
      ).rows[0];
      if (!old) throw c.missing();
      const notes = c.paragraph(d.notes);
      if (d.retire && notes.length < 10)
        throw c.badInput('Explain why this checklist item is no longer required.');
      await db.query(
        'UPDATE task_checklist SET done=$1,active=$2,evidence_reference=$3,notes=$4,completed_by=$5,completed_at=CASE WHEN $1 THEN now() ELSE NULL END WHERE id=$6 AND company_id=$7',
        [
          d.done,
          !d.retire,
          c.plain(d.evidenceReference, 'evidence reference', 200),
          notes,
          d.done ? ctx.userId : null,
          old.id,
          ctx.companyId
        ]
      );
      await db.query('UPDATE business_tasks SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        t.id,
        ctx.companyId
      ]);
      await c.event(db, ctx, 'tasks', t.id, 'checklist_updated', notes, false, {
        itemId: old.id,
        previous: old,
        next: d
      });
      return { message: 'Checklist progress saved.' };
    })
  );
}

export async function postProjectsByIdTransferPreview(req, res) {
  c.v.body(req.body, ['fromUserId', 'toUserId']);
  res.json(
    await c.context(req, (db, ctx) =>
      handoffPreview(db, ctx, {
        projectId: c.v.uuid(req.params.id),
        fromId: c.v.uuid(req.body.fromUserId),
        toUserId: c.v.uuid(req.body.toUserId)
      })
    )
  );
}

export async function postProjectsByIdTransfer(req, res) {
  c.v.body(req.body, ['operationKey', 'fromUserId', 'toUserId', 'workVersion', 'confirm', 'reason']);
  res.json(
    await c.context(req, async (db, ctx) => {
      await c.record(db, ctx, 'projects', req.params.id, { write: true });
      return performHandoff(db, ctx, {
        ...req.body,
        projectId: c.v.uuid(req.params.id),
        fromId: c.v.uuid(req.body.fromUserId)
      });
    })
  );
}
