import * as c from '../../operations/core.js';
import { createService } from '../../models/operations/delivery.js';
import { withCompany } from '../../tenancy/context.js';
import { withCustomer } from '../../purchase/service.js';
import { policy, requireFeature } from '../../commercial/policy.js';
import { audit } from '../../db/pool.js';

export async function getCompaniesCurrentServiceContracts(req, res) {
  return res.json(
    await withCompany(req, 'service.read', async (db, ctx) => ({
      items: (
        await db.query(
          "SELECT s.*,CASE WHEN s.status='cancelled' THEN 'cancelled' WHEN s.end_at<(now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'expired' WHEN s.start_at>(now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'scheduled' ELSE 'active' END AS effective_status,o.reference AS order_reference FROM service_contracts s JOIN business_orders o ON o.id=s.order_id AND o.company_id=s.company_id WHERE s.company_id=$1 ORDER BY s.created_at DESC LIMIT 100",
          [ctx.companyId]
        )
      ).rows,
      orders: ctx.permissions.includes('service.manage')
        ? (
            await db.query(
              "SELECT id,reference FROM business_orders WHERE company_id=$1 AND status IN ('confirmed','processing','partially_fulfilled','fulfilled') ORDER BY created_at DESC LIMIT 100",
              [ctx.companyId]
            )
          ).rows
        : [],
      canManage: ctx.permissions.includes('service.manage'),
      notice:
        'Recorded service commitments only. Expiry and reminders do not renew a contract, charge a customer or verify service completion.'
    }))
  );
}

export async function postCompaniesCurrentServiceContracts(req, res) {
  c.v.body(req.body, ['orderId', 'reference', 'terms', 'startAt', 'endAt', 'nextVisit']);
  const d = req.body;
  res.status(201).json(
    await withCompany(req, 'service.manage', async (db, ctx) => {
      if (ctx.lifecycle !== 'active')
        throw c.fail('Activate your company before recording maintenance work.');
      requireFeature(await policy(db, ctx.companyId), 'service');
      const order = await c.relation(db, ctx, 'orders', c.v.uuid(d.orderId));
      if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status))
        throw c.fail('Use a confirmed customer order.');
      const start = c.date(d.startAt),
        end = c.date(d.endAt),
        next = c.optionalDate(d.nextVisit);
      if (end < start || (next && (next < start || next > end)))
        throw c.badInput('Keep the visit within the agreed contract dates.');
      const id = c.randomUUID();
      await db.query(
        'INSERT INTO service_contracts(id,company_id,order_id,contact_id,reference,terms,start_at,end_at,next_visit,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          id,
          ctx.companyId,
          order.id,
          order.contact_id,
          c.plain(d.reference, 'contract reference', 80, 1),
          c.plain(d.terms, 'agreed maintenance terms', 500, 10),
          start,
          end,
          next,
          ctx.userId
        ]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'service.contract_recorded',
        target: id
      });
      return {
        id,
        message: 'Maintenance commitment recorded. No payment, renewal or completed service is implied.'
      };
    })
  );
}

export async function postCompaniesCurrentServiceContractsByIdVisit(req, res) {
  c.v.body(req.body, ['operationKey', 'confirm']);
  if (req.body.confirm !== true) throw c.badInput('Confirm preparing the agreed visit.');
  res.status(201).json(
    await withCompany(req, 'service.manage', async (db, ctx) => {
      requireFeature(await policy(db, ctx.companyId), 'service');
      const row = (
        await db.query(
          "SELECT * FROM service_contracts WHERE id=$1 AND company_id=$2 AND status='active' AND start_at<=(now() AT TIME ZONE 'Asia/Kolkata')::date AND end_at>=(now() AT TIME ZONE 'Asia/Kolkata')::date FOR UPDATE",
          [c.v.uuid(req.params.id), ctx.companyId]
        )
      ).rows[0];
      if (!row?.next_visit) throw c.fail('Choose a current contract with a maintained visit date.');
      const old = (
        await db.query('SELECT service_id FROM contract_visits WHERE contract_id=$1 AND visit_date=$2', [
          row.id,
          row.next_visit
        ])
      ).rows[0];
      if (old) return { id: old.service_id, message: 'This visit already has a service record.' };
      const result = await createService(db, ctx, {
        operationKey: c.v.uuid(req.body.operationKey),
        contactId: row.contact_id,
        orderId: row.order_id,
        projectId: null,
        productId: null,
        reference: 'AMC-' + row.id + '-' + row.next_visit,
        issue: 'Scheduled maintenance under recorded contract ' + row.reference + '. ' + row.terms,
        priority: 'normal',
        assigneeId: ctx.userId,
        followUp: row.next_visit,
        warrantyTerms: '',
        warrantyReference: ''
      });
      await db.query(
        'INSERT INTO contract_visits(contract_id,visit_date,service_id,company_id) VALUES($1,$2,$3,$4)',
        [row.id, row.next_visit, result.id, ctx.companyId]
      );
      return result;
    })
  );
}

export async function postCompaniesCurrentServiceContractsByIdUpdate(req, res) {
  c.v.body(req.body, ['revision', 'action', 'nextVisit', 'reason']);
  const reason = c.plain(req.body.reason, 'reason', 300, 10);
  res.json(
    await withCompany(req, 'service.manage', async (db, ctx) => {
      const row = (
        await db.query('SELECT * FROM service_contracts WHERE id=$1 AND company_id=$2 FOR UPDATE', [
          c.v.uuid(req.params.id),
          ctx.companyId
        ])
      ).rows[0];
      if (!row) throw c.missing();
      c.expect(row, req.body.revision);
      const action = c.v.choice(req.body.action, ['cancel', 'next_visit'], 'contract action');
      if (row.status === 'cancelled') throw c.fail('This contract is cancelled.');
      if (action === 'cancel') {
        await db.query("UPDATE service_contracts SET status='cancelled',revision=revision+1 WHERE id=$1", [
          row.id
        ]);
      } else {
        requireFeature(await policy(db, ctx.companyId), 'service');
        const visit = (
          await db.query(
            "SELECT 1 FROM contract_visits v JOIN service_requests s ON s.id=v.service_id AND s.company_id=v.company_id WHERE v.contract_id=$1 AND v.visit_date=$2 AND s.status='closed' AND s.closure_basis IN ('customer_confirmed','administrative_exception','legacy')",
            [row.id, row.next_visit]
          )
        ).rowCount;
        if (!visit)
          throw c.fail(
            'Close the recorded visit with customer confirmation or a documented administrative exception before scheduling another.'
          );
        const next = c.date(req.body.nextVisit);
        if (next <= row.next_visit || next > row.end_at)
          throw c.badInput('Choose a later visit within the existing agreement.');
        await db.query('UPDATE service_contracts SET next_visit=$1,revision=revision+1 WHERE id=$2', [
          next,
          row.id
        ]);
      }
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'service.contract_' + action,
        target: row.id,
        metadata: { reason }
      });
      return { message: 'Contract action recorded. Existing terms and service history remain.' };
    })
  );
}

export async function getCustomerServiceContracts(req, res) {
  return res.json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => ({
      items: (
        await db.query(
          "SELECT s.id,s.reference,s.terms,s.start_at,s.end_at,s.next_visit,s.status,o.reference AS order_reference,CASE WHEN s.status='cancelled' THEN 'cancelled' WHEN s.end_at<(now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'expired' WHEN s.start_at>(now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'scheduled' ELSE 'active' END AS effective_status FROM service_contracts s JOIN business_orders o ON o.id=s.order_id AND o.company_id=s.company_id JOIN company_contacts c ON c.id=s.contact_id AND c.company_id=s.company_id WHERE c.user_id=$1 AND o.status<>'draft' ORDER BY s.created_at DESC LIMIT 100",
          [user.id]
        )
      ).rows,
      notice:
        'Distributor-recorded agreements. Contact the company to confirm appointments or discuss a new renewal agreement.'
    }))
  );
}
