import * as c from '../../operations/core.js';
import { reopenService, openTasks, shared, required, actualDate } from '../../models/operations/retention.js';

export async function postServiceByIdRetention(req, res) {
  c.v.body(
    req.body,
    [
      'operationKey',
      'revision',
      'action',
      'reason',
      'dueDate',
      'level',
      'recordedOn',
      'customerVisible',
      'details'
    ],
    ['operationKey', 'revision', 'action']
  );
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const s = await c.record(db, ctx, 'service', req.params.id, { lock: true });
      const action = c.v.choice(
        d.action,
        [
          'reopen',
          'escalate',
          'clear_escalation',
          'close_exception',
          'communication',
          'maintenance',
          'warranty'
        ],
        'service action'
      );
      if (!['communication', 'maintenance'].includes(action)) c.permit(ctx, 'service.manage');
      else if (!c.has(ctx, 'service.manage') && !c.has(ctx, 'service.assigned')) throw c.missing();
      return c.once(
        db,
        ctx,
        d.operationKey,
        'service.retention',
        { ...d, userId: ctx.userId, serviceId: s.id },
        async () => {
          c.expect(s, d.revision);
          if (action === 'reopen') return reopenService(db, ctx, s, d.reason);
          if (action === 'close_exception') {
            if (s.status !== 'resolved') throw c.fail('Propose and share the actual resolution first.');
            await openTasks(db, s);
            const reason = c.plain(d.reason, 'administrative closure reason', 500, 10);
            await db.query(
              "UPDATE service_requests SET status='closed',closure_basis='administrative_exception',revision=revision+1 WHERE id=$1 AND company_id=$2",
              [s.id, ctx.companyId]
            );
            await c.event(db, ctx, 'service', s.id, 'administrative_closure_reason', reason);
            await shared(
              db,
              ctx,
              s,
              'administrative_closure',
              'The company closed this request administratively. Customer confirmation was not received.'
            );
            return { message: 'Administrative closure recorded separately from customer confirmation.' };
          }
          if (action === 'escalate' || action === 'clear_escalation') {
            if (s.status === 'closed') throw c.fail('Reopen the request before escalating.');
            const reason = required(d.reason, 'escalation reason'),
              level = action === 'clear_escalation' ? 0 : Number(d.level),
              due = action === 'clear_escalation' ? null : c.date(d.dueDate);
            if (!Number.isInteger(level) || level < 0 || level > 3 || (action === 'escalate' && level < 1))
              throw c.badInput('Choose escalation level 1 to 3.');
            await db.query(
              'UPDATE service_requests SET escalation_level=$1,escalation_reason=$2,escalation_due=$3,revision=revision+1 WHERE id=$4 AND company_id=$5',
              [level, reason, due, s.id, ctx.companyId]
            );
            await c.event(db, ctx, 'service', s.id, action, reason, false, {
              previousLevel: s.escalation_level,
              level,
              due
            });
            await shared(
              db,
              ctx,
              s,
              action,
              level
                ? 'Your service request has been escalated for review.'
                : 'The escalation review has been completed.'
            );
            await c.notify(db, ctx, 'service', s.id, 'Service escalation updated.', {
              assignee: s.assignee_id
            });
            return {
              message: 'Escalation recorded. No response-time guarantee or external contact is implied.'
            };
          }
          if (typeof d.customerVisible !== 'boolean')
            throw c.badInput('Choose whether to share this record.');
          const on = actualDate(d.recordedOn),
            x = d.details;
          let details;
          if (action === 'communication') {
            c.v.body(x, ['channel', 'direction', 'outcome', 'summary', 'reference']);
            const channel = c.v.choice(
                x.channel,
                ['in_app', 'phone', 'email', 'whatsapp', 'site_visit'],
                'communication channel'
              ),
              outcome = c.v.choice(
                x.outcome,
                ['attempted', 'connected', 'received', 'prepared'],
                'communication outcome'
              );
            if (outcome === 'prepared' && d.customerVisible)
              throw c.badInput('An unsent prepared message must remain private.');
            details = {
              channel,
              direction: c.v.choice(x.direction, ['inbound', 'outbound'], 'communication direction'),
              outcome,
              summary: required(x.summary, 'communication summary'),
              reference: c.plain(x.reference, 'communication evidence', 200),
              source: 'staff_recorded_not_delivery_proof'
            };
          } else if (action === 'maintenance') {
            if (['resolved', 'closed'].includes(s.status))
              throw c.fail('Reopen or create a service visit before recording more work.');
            c.v.body(x, ['summary', 'reference', 'nextVisit']);
            details = {
              summary: required(x.summary, 'maintenance work performed'),
              reference: required(x.reference, 'maintenance evidence', 200),
              nextVisit: c.optionalDate(x.nextVisit)
            };
            if (details.nextVisit && details.nextVisit <= on)
              throw c.badInput('The next suggested visit must follow the performed visit.');
          } else {
            c.v.body(x, ['status', 'equipmentId', 'summary', 'reference', 'replacementSerial']);
            const status = c.v.choice(
              x.status,
              ['claim_recorded', 'submitted', 'approved', 'rejected', 'replacement_recorded'],
              'warranty status'
            );
            const equipmentId = c.v.uuid(x.equipmentId),
              asset = (
                await db.query(
                  'SELECT * FROM equipment_assets WHERE id=$1 AND company_id=$2 AND order_id=$3',
                  [equipmentId, ctx.companyId, s.order_id]
                )
              ).rows[0];
            if (!asset) throw c.missing();
            const prior = (
              await db.query(
                "SELECT details FROM service_retention_records WHERE company_id=$1 AND service_id=$2 AND kind='warranty' AND details->>'equipmentId'=$3 ORDER BY created_at DESC,id DESC LIMIT 1",
                [ctx.companyId, s.id, equipmentId]
              )
            ).rows[0]?.details;
            const allowed = {
              none: ['claim_recorded'],
              claim_recorded: ['submitted'],
              submitted: ['approved', 'rejected'],
              approved: ['replacement_recorded'],
              rejected: ['claim_recorded'],
              replacement_recorded: ['claim_recorded']
            };
            if (!(allowed[prior?.status || 'none'] || []).includes(status))
              throw c.fail('Record the warranty claim and supporting supplier decision in order.');
            const serial = c.plain(x.replacementSerial, 'replacement serial', 100);
            if (status === 'replacement_recorded' && (!serial || serial === asset.serial))
              throw c.badInput('Record the actual different replacement serial.');
            details = {
              status,
              equipmentId,
              originalSerial: asset.serial,
              summary: required(x.summary, 'supplied warranty record'),
              reference: required(x.reference, 'supporting warranty evidence', 200),
              replacementSerial: status === 'replacement_recorded' ? serial : '',
              source: 'supplied_record_not_independently_verified'
            };
          }
          const id = c.randomUUID();
          await db.query(
            'INSERT INTO service_retention_records(id,company_id,service_id,kind,recorded_on,details,customer_visible,actor_id,equipment_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              id,
              ctx.companyId,
              s.id,
              action,
              on,
              details,
              d.customerVisible,
              ctx.userId,
              details.equipmentId || null
            ]
          );
          await db.query('UPDATE service_requests SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
            s.id,
            ctx.companyId
          ]);
          await c.event(
            db,
            ctx,
            'service',
            s.id,
            action + '_recorded',
            d.customerVisible ? details.summary : '',
            d.customerVisible,
            { recordId: id }
          );
          if (d.customerVisible) {
            const contact = await c.relation(db, ctx, 'contacts', s.contact_id);
            if (contact.user_id)
              await c.notify(db, ctx, 'service', s.id, 'A shared service record is available.', {
                customer: contact.user_id
              });
          }
          return {
            id,
            message:
              'Record saved. No external message, inventory movement, financial credit or warranty verification was performed.'
          };
        }
      );
    })
  );
}
