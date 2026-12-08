import { retentionDetails, customerResolution } from '../../operations/retention.js';
import { reopenService } from '../../models/operations/retention.js';
import { invoiceBalance } from '../../operations/finance-ledger.js';
import * as c from '../../operations/core.js';
import { withCustomer } from '../../purchase/service.js';
import { customerFunding } from '../../operations/funding.js';
import { customerBrand } from '../../marketplace/presentation.js';
import { permissionsFor } from '../../permissions.js';
import { customerKinds, ownRecord, publicRecord } from '../../models/operations/customer.js';

const listFields = {
  orders: 'r.reference AS label,r.total_paise,r.expected_date',
  projects: 'r.name AS label,r.reference,r.capacity,r.scheduled_date',
  invoices: 'r.reference AS label,r.total_paise,r.issue_date,r.due_date',
  service: 'r.reference AS label,r.issue,r.priority,r.created_at'
};

export async function getListByKind(req, res) {
  const kind = c.v.choice(req.params.kind, customerKinds, 'customer module'),
    q = c.filter(req.query);
  res.json(
    await withCustomer(
      req,
      kind === 'projects' ? 'customer.installation.own' : 'customer.orders.own',
      async (db, user) => {
        const b = new c.Bindings(),
          where = [`x.user_id=${b.add(user.id)}`];
        if (kind === 'orders' || kind === 'invoices') where.push("r.status<>'draft'");
        return c.paged(
          db,
          `r.id,${listFields[kind]},r.status,r.revision,coalesce(nullif(brand.name,''),company.name) AS company_name`,
          `FROM ${c.definitions[kind][0]} r JOIN company_contacts x ON x.id=r.contact_id AND x.company_id=r.company_id JOIN companies company ON company.id=r.company_id LEFT JOIN marketplace_vendors brand ON brand.id=company.id`,
          where.join(' AND '),
          b,
          q.page,
          'r.created_at DESC,r.id'
        );
      }
    )
  );
}

export async function getRecordByKindById(req, res) {
  const kind = c.v.choice(req.params.kind, customerKinds, 'customer module'),
    q = c.filter(req.query);
  res.json(
    await withCustomer(
      req,
      kind === 'projects' ? 'customer.installation.own' : 'customer.orders.own',
      async (db, user) => {
        const row = await ownRecord(db, user, kind, req.params.id),
          result = { kind, record: publicRecord(kind, row) };
        result.company = await customerBrand(db, row, kind);
        result.links = {};
        const grants = await permissionsFor(db, 'customer');
        const order =
          kind === 'orders'
            ? row
            : (
                await db.query(
                  "SELECT id,quotation_id FROM business_orders WHERE id=$1 AND company_id=$2 AND contact_id=$3 AND status<>'draft'",
                  [row.order_id, row.company_id, row.contact_id]
                )
              ).rows[0];
        if (order && grants.includes('customer.orders.own')) result.links.order = order.id;
        if (order?.quotation_id) {
          const source = (
            await db.query(
              "SELECT q.id,q.enquiry_id FROM quotation_versions q JOIN customer_enquiries e ON e.id=q.enquiry_id WHERE q.id=$1 AND q.company_id=$2 AND e.customer_id=$3 AND q.status<>'draft'",
              [order.quotation_id, row.company_id, user.id]
            )
          ).rows[0];
          if (source) {
            if (grants.includes('customer.quotations.own')) result.links.quotation = source.id;
            if (grants.includes('customer.enquiries.own')) result.links.enquiry = source.enquiry_id;
          }
        }
        if (kind === 'service') {
          result.retention = await retentionDetails(db, row, { customer: true, page: q.page });
          result.serviceAssigneeName =
            (await db.query('SELECT display_name FROM users WHERE id=$1', [row.assignee_id])).rows[0]
              ?.display_name || null;
        }
        if (kind === 'projects') result.fundingApplications = await customerFunding(db, user, row.id);
        const b = new c.Bindings();
        result.history = await c.paged(
          db,
          'e.action,e.notes,e.created_at,u.display_name AS actor_name',
          'FROM operations_events e JOIN users u ON u.id=e.actor_id',
          `e.company_id=${b.add(row.company_id)} AND e.record_type=${b.add(kind)} AND e.record_id=${b.add(row.id)} AND e.customer_visible`,
          b,
          q.page,
          'e.id DESC'
        );
        if (kind === 'projects')
          result.utility = (
            await db.query(
              'SELECT step,status,recorded_on,reference FROM utility_progress WHERE company_id=$1 AND project_id=$2 AND customer_visible ORDER BY step',
              [row.company_id, row.id]
            )
          ).rows;
        if (kind === 'projects')
          result.milestones = (
            await db.query(
              'SELECT m.code,m.title,m.status,m.start_date,m.due_date,m.assignee_id,m.customer_action,m.evidence_reference,m.updated_at,u.display_name AS assignee_name FROM project_milestones m LEFT JOIN users u ON u.id=m.assignee_id WHERE m.project_id=$1 AND m.company_id=$2 AND m.customer_visible ORDER BY m.position',
              [row.id, row.company_id]
            )
          ).rows;
        if (kind === 'invoices') {
          const balance = await invoiceBalance(db, row.company_id, row.id);
          result.collected = String(balance.settled);
          result.outstanding = String(balance.outstanding);
          result.financial = {
            balance,
            credits: (
              await db.query(
                'SELECT reference,amount_paise,posted_on,reverses_id FROM invoice_credit_notes WHERE company_id=$1 AND invoice_id=$2 ORDER BY created_at,id',
                [row.company_id, row.id]
              )
            ).rows,
            refunds: (
              await db.query(
                'SELECT amount_paise,posted_on,method,reverses_id FROM customer_refunds WHERE company_id=$1 AND invoice_id=$2 ORDER BY created_at,id',
                [row.company_id, row.id]
              )
            ).rows
          };
        }
        if (kind === 'invoices') {
          const cb = new c.Bindings();
          result.collections = await c.paged(
            db,
            'x.id,x.amount_paise,x.method,x.collected_on,x.reverses_id,x.created_at',
            'FROM customer_collections x',
            `x.company_id=${cb.add(row.company_id)} AND x.invoice_id=${cb.add(row.id)}`,
            cb,
            q.page,
            'x.created_at DESC,x.id'
          );
          result.providerVerified = false;
        }
        if (kind === 'orders') {
          const grants = await permissionsFor(db, 'customer');
          result.related = {};
          for (const [related, table] of [
            ['projects', 'installation_projects'],
            ['invoices', 'customer_invoices'],
            ['service', 'service_requests']
          ]) {
            if (related === 'projects' && !grants.includes('customer.installation.own')) continue;
            const b = new c.Bindings();
            result.related[related] = await c.paged(
              db,
              `r.id,r.${related === 'projects' ? 'name' : 'reference'} AS label,r.status`,
              `FROM ${table} r JOIN company_contacts x ON x.id=r.contact_id AND x.company_id=r.company_id`,
              `x.user_id=${b.add(user.id)} AND r.order_id=${b.add(row.id)} AND r.company_id=${b.add(row.company_id)} ${related === 'invoices' ? "AND r.status<>'draft'" : ''}`,
              b,
              q.page,
              'r.created_at DESC,r.id'
            );
          }
        }
        return result;
      }
    )
  );
}

export async function postOrdersByIdConfirm(req, res) {
  c.v.body(req.body, ['revision', 'confirmTerms']);
  if (req.body.confirmTerms !== true)
    throw c.badInput('Explicitly confirm the displayed commercial terms before continuing.');
  res.json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => {
      const initial = await ownRecord(db, user, 'orders', req.params.id);
      await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [initial.company_id]);
      const order = await ownRecord(db, user, 'orders', req.params.id, true);
      c.expect(order, req.body.revision);
      if (order.acceptance_mode !== 'in_app' || order.status !== 'awaiting_confirmation')
        throw c.fail('This order is not awaiting in-app customer confirmation.');
      if (order.customer_confirmed_at) return { message: 'Your confirmation is already recorded.' };
      await db.query(
        'UPDATE business_orders SET customer_confirmed_at=now(),revision=revision+1 WHERE id=$1 AND company_id=$2',
        [order.id, order.company_id]
      );
      const ctx = { companyId: order.company_id, userId: user.id };
      await c.event(
        db,
        ctx,
        'orders',
        order.id,
        'customer_confirmed',
        'The customer explicitly confirmed the displayed immutable order terms.',
        true
      );
      await c.notify(
        db,
        ctx,
        'orders',
        order.id,
        'Customer confirmation recorded; authorized distributor acceptance is still required.'
      );
      return {
        message:
          'Your confirmation is recorded. The distributor must still explicitly accept this order. No payment was initiated.'
      };
    })
  );
}

export async function postOrdersByIdService(req, res) {
  c.v.body(req.body, ['operationKey', 'issue', 'priority']);
  const d = req.body;
  res.status(201).json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => {
      let order = await ownRecord(db, user, 'orders', req.params.id);
      if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status))
        throw c.fail('Report service against an explicitly confirmed order.');
      await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [order.company_id]);
      order = await ownRecord(db, user, 'orders', req.params.id, true);
      if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status))
        throw c.fail('The order changed and cannot receive this service request.');
      const ctx = { companyId: order.company_id, userId: user.id };
      return c.once(db, ctx, d.operationKey, 'customer.service/' + order.id, d, async () => {
        const issue = c.paragraph(d.issue);
        if (!issue) throw c.badInput('Describe the problem.');
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO service_requests(id,company_id,contact_id,order_id,reference,issue,priority) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [id, order.company_id, order.contact_id, order.id, 'SR-' + id, issue, c.priority(d.priority)]
        );
        await c.event(db, ctx, 'service', id, 'customer_reported', issue, true);
        await c.notify(db, ctx, 'service', id, 'A customer reported a service request.');
        return {
          id,
          message: 'Service request recorded. No warranty coverage or resolution time has been assumed.'
        };
      });
    })
  );
}

export async function postServiceByIdRespond(req, res) {
  c.v.body(req.body, ['operationKey', 'revision', 'resolutionId', 'accepted', 'rating', 'comment']);
  res.json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => {
      let s = await ownRecord(db, user, 'service', req.params.id);
      await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [s.company_id]);
      s = await ownRecord(db, user, 'service', req.params.id, true);
      return customerResolution(db, user, s, req.body);
    })
  );
}

export async function postServiceByIdReopen(req, res) {
  c.v.body(req.body, ['operationKey', 'revision', 'reason']);
  res.json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => {
      let s = await ownRecord(db, user, 'service', req.params.id);
      await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [s.company_id]);
      s = await ownRecord(db, user, 'service', req.params.id, true);
      const ctx = { companyId: s.company_id, userId: user.id };
      return c.once(
        db,
        ctx,
        req.body.operationKey,
        'service.customer-reopen',
        { ...req.body, userId: user.id, serviceId: s.id },
        async () => {
          c.expect(s, req.body.revision);
          return reopenService(db, ctx, s, req.body.reason);
        }
      );
    })
  );
}

export async function postProjectsByIdService(req, res) {
  c.v.body(req.body, ['operationKey', 'issue', 'priority']);
  res.status(201).json(
    await withCustomer(req, 'customer.installation.own', async (db, user) => {
      let p = await ownRecord(db, user, 'projects', req.params.id);
      await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [p.company_id]);
      p = await ownRecord(db, user, 'projects', p.id, true);
      if (p.status !== 'completed')
        throw c.fail('Use this service flow after the installation is completed.');
      const ctx = { companyId: p.company_id, userId: user.id };
      return c.once(
        db,
        ctx,
        req.body.operationKey,
        'customer.project-service',
        { ...req.body, userId: user.id, projectId: p.id },
        async () => {
          const id = c.randomUUID(),
            issue = c.plain(req.body.issue, 'service issue', 500, 1);
          await db.query(
            'INSERT INTO service_requests(id,company_id,contact_id,order_id,project_id,reference,issue,priority) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
            [
              id,
              p.company_id,
              p.contact_id,
              p.order_id,
              p.id,
              'SR-' + id,
              issue,
              c.priority(req.body.priority)
            ]
          );
          await c.event(db, ctx, 'service', id, 'customer_reported', issue, true);
          await c.notify(db, ctx, 'service', id, 'A completed installation needs service.');
          return {
            id,
            message:
              'Service request recorded and linked to your installation. Warranty coverage is not assumed.'
          };
        }
      );
    })
  );
}
