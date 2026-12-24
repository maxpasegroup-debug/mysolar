import { managedContactPredicate, managedRecordPredicate, restrictedScope } from '../../team/access.js';
import { fulfilmentSummary } from '../../models/operations/fulfilment.js';
import { retentionDetails } from '../../operations/retention.js';
import { fundingDetails, linkedFunding } from '../../operations/funding.js';
import { installationState } from '../../models/operations/installation.js';
import { financeDetails, invoiceBalance, companyFinance } from '../../operations/finance-ledger.js';
import { projectCoordination, taskCoordination } from '../../operations/project-coordination.js';
import * as c from '../../operations/core.js';
import { growthAccess, PART_TIME_ROLE } from '../../commercial/growth.js';
import { customer360 } from '../../operations/customer-360.js';
import { salesPolicy } from '../../models/business/people-sales.js';
import { workListViews } from '../../models/operations/work-list-views.js';
import { select, dashboard } from '../../models/operations/read.js';

export async function getListByKind(req, res) {
  const kind = req.params.kind,
    q = c.filter(req.query);
  res.json(
    await c.context(req, async (db, ctx) => {
      c.readPermission(ctx, kind);
      const b = new c.Bindings(),
        where = c.scope(ctx, kind, b);
      if (q.search) {
        const term = b.add(q.search);
        where.push(
          kind === 'contacts'
            ? `(r.name ILIKE '%'||${term}||'%' OR r.email ILIKE '%'||${term}||'%' OR r.phone ILIKE '%'||${term}||'%' OR r.service_address ILIKE '%'||${term}||'%' OR (regexp_replace(${term},'[^0-9]','','g')<>'' AND regexp_replace(r.phone,'[^0-9]','','g') LIKE '%'||regexp_replace(${term},'[^0-9]','','g')||'%'))`
            : kind === 'funding'
              ? `(r.reference ILIKE '%'||${term}||'%' OR r.institution ILIKE '%'||${term}||'%' OR r.application_reference ILIKE '%'||${term}||'%' OR EXISTS(SELECT 1 FROM company_contacts fc WHERE fc.id=r.contact_id AND fc.company_id=r.company_id AND fc.name ILIKE '%'||${term}||'%'))`
              : `r.${c.definitions[kind][3]} ILIKE '%'||${term}||'%'`
        );
      }
      const view = c.plain(req.query.view ?? '', 'view', 40);
      if (view && Object.hasOwn(workListViews, kind) && Object.hasOwn(workListViews[kind], view)) {
        where.push(workListViews[kind][view]);
      } else if (view && kind === 'funding') {
        where.push(`r.kind=${b.add(c.v.choice(view, ['loan', 'subsidy'], 'application type'))}`);
      } else if (view && kind === 'orders') {
        throw c.badInput('Choose a valid order view.');
      }
      if (q.status) {
        if (kind === 'leads')
          where.push(`(r.pipeline_step=${b.add(q.status)} OR r.stage=${b.add(q.status)})`);
        else if (
          ['funding', 'orders', 'purchases', 'projects', 'tasks', 'invoices', 'service'].includes(kind)
        )
          where.push(`r.status=${b.add(q.status)}`);
      }
      if (q.assignee && ['funding', 'leads', 'tasks', 'service'].includes(kind))
        where.push(`r.assignee_id=${b.add(q.assignee)}`);
      if (q.priority && ['leads', 'tasks', 'service'].includes(kind))
        where.push(`r.priority=${b.add(q.priority)}`);
      const pipeline = kind === 'leads' ? (await salesPolicy(db, ctx.companyId)).pipeline : undefined;
      const financeReport = kind === 'invoices' ? await companyFinance(db, ctx, q.page) : undefined;
      return {
        financeReport,
        pipeline,
        ...(await c.paged(
          db,
          select[kind],
          `FROM ${c.definitions[kind][0]} r`,
          where.join(' AND '),
          b,
          q.page,
          'r.created_at DESC,r.id'
        )),
        permissions: ctx.permissions
      };
    })
  );
}

export async function getOptions(req, res) {
  c.v.body(req.query, ['type', 'search', 'page'], []);
  const type = c.v.text(req.query.type, 'option type', 30),
    q = c.filter({ search: req.query.search ?? '', page: req.query.page ?? '1' });
  res.json(
    await c.context(req, async (db, ctx) => {
      let from,
        fields,
        where,
        order = 'r.id',
        b = new c.Bindings();
      const company = b.add(ctx.companyId),
        search = b.add(q.search);
      const any = (permissions) => {
        if (!permissions.some((p) => c.has(ctx, p))) throw new Error('OPTIONS_DENIED');
      };
      try {
        if (restrictedScope(ctx) && type === 'employees') {
          // Narrowly scoped employees can retain their own assignment in edit forms.
          from = 'FROM users r';
          fields = 'r.id,r.display_name AS label';
          where = `r.id=${b.add(ctx.userId)} AND ${company}::uuid IS NOT NULL AND r.display_name ILIKE '%'||${search}||'%'`;
        } else if (restrictedScope(ctx) && ['enquiries','quotes','order_items'].includes(type)) {
          throw new Error('OPTIONS_DENIED');
        } else if (type === 'employees') {
          any([
            'crm.manage',
            'orders.manage',
            'projects.manage',
            'tasks.manage',
            'service.manage',
            'funding.manage'
          ]);
          from = 'FROM company_memberships m JOIN users r ON r.id=m.user_id';
          fields = 'r.id,r.display_name AS label,m.role_id AS role';
          where = `m.company_id=${company} AND m.status='active' AND r.status='active' AND r.display_name ILIKE '%'||${search}||'%' AND (m.role_id<>${b.add(PART_TIME_ROLE)} OR ${b.add((await growthAccess(db, ctx.companyId)).enabled)}::boolean)`;
          order = 'r.display_name,r.id';
        } else if (type === 'enquiries') {
          c.permit(ctx, 'crm.manage');
          c.permit(ctx, 'leads.read');
          from = 'FROM customer_enquiries r JOIN enquiry_recipients x ON x.enquiry_id=r.id';
          fields = 'r.id,r.title AS label';
          where = `x.company_id=${company} AND r.title ILIKE '%'||${search}||'%'`;
        } else if (type === 'quotes') {
          c.permit(ctx, 'orders.manage');
          from = 'FROM quotation_versions r';
          fields = "r.id,r.reference||' · v'||r.version AS label";
          where = `r.company_id=${company} AND r.status='sent' AND NOT r.estimated AND r.tax_mode<>'unknown' AND r.valid_until>=(now() AT TIME ZONE 'Asia/Kolkata')::date AND r.reference ILIKE '%'||${search}||'%'`;
        } else if (type === 'order_items') {
          c.permit(ctx, 'inventory.manage');
          from =
            'FROM business_order_items r JOIN business_orders o ON o.id=r.order_id AND o.company_id=r.company_id';
          fields =
            "r.id,o.reference||' · '||r.description||' · '||(r.quantity_milli::numeric/1000)::text||' '||r.unit AS label";
          where = `r.company_id=${company} AND o.status IN ('confirmed','processing','partially_fulfilled') AND (o.reference ILIKE '%'||${search}||'%' OR r.description ILIKE '%'||${search}||'%')`;
        } else {
          const allowed = {
            contacts: [
              'crm.manage',
              'funding.assigned.create',
              'funding.manage',
              'customers.read',
              'projects.manage',
              'service.manage',
              'orders.manage',
              'finance.manage'
            ],
            orders: [
              'orders.read',
              'projects.manage',
              'service.manage',
              'finance.manage',
              'inventory.manage'
            ],
            projects: [
              'funding.manage',
              'projects.read',
              'projects.assigned.read',
              'service.manage',
              'finance.manage'
            ],
            suppliers: ['procurement.read', 'finance.manage'],
            inventory: ['inventory.read', 'procurement.manage', 'projects.manage'],
            purchases: ['procurement.read', 'finance.manage'],
            leads: ['crm.read'],
            service: ['service.read', 'service.assigned'],
            tasks: ['tasks.manage']
          };
          if (!allowed[type]) throw c.missing();
          any(allowed[type]);
          const def = c.definitions[type];
          from = `FROM ${def[0]} r`;
          fields = `r.id,r.${def[3]} AS label`;
          const conditions = [`r.company_id=${company}`, `r.${def[3]} ILIKE '%'||${search}||'%'`];
          if (type === 'contacts' && ctx.employeeScope && (c.has(ctx,'funding.assigned.create') || c.has(ctx,'crm.manage')) && !c.has(ctx,'customers.read') && !c.has(ctx,'funding.manage')) {
            conditions.push(managedContactPredicate(ctx,b,'r'));
          } else if (restrictedScope(ctx)) {
            conditions.push(managedRecordPredicate(ctx,type,b,'r'));
          } else if (
            type === 'projects' &&
            !c.has(ctx, 'projects.read') &&
            !c.has(ctx, 'service.manage') &&
            !c.has(ctx, 'finance.manage') &&
            !c.has(ctx, 'inventory.manage')
          )
            conditions.push(
              `EXISTS(SELECT 1 FROM project_assignments a WHERE a.project_id=r.id AND a.company_id=r.company_id AND a.user_id=${b.add(ctx.userId)})`
            );
          if (!restrictedScope(ctx) && type === 'service' && !c.has(ctx, 'service.read'))
            conditions.push(`r.assignee_id=${b.add(ctx.userId)}`);
          if (type === 'orders')
            conditions.push("r.status IN ('confirmed','processing','partially_fulfilled','fulfilled')");
          if (type === 'leads') conditions.push("r.stage IN ('qualified','opportunity','won')");
          where = conditions.join(' AND ');
        }
      } catch (error) {
        if (error.message === 'OPTIONS_DENIED') throw c.badInput('Your role cannot use this record picker.');
        throw error;
      }
      return c.paged(db, fields, from, where, b, q.page, order);
    })
  );
}

export async function getRecordByKindById(req, res) {
  const kind = req.params.kind,
    q = c.filter(req.query);
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, kind, req.params.id);
      if (kind === 'contacts' && !ctx.permissions.includes('finance.read')) {
        delete row.credit_hold;
        delete row.credit_limit_paise;
      }
      const result = { record: row, kind, permissions: ctx.permissions };
      if (ctx.role === PART_TIME_ROLE) result.growth = await growthAccess(db, ctx.companyId);
      if (kind === 'funding') {
        result.funding = await fundingDetails(db, ctx, row, q.page);
        result.contact = { name: (await c.relation(db, ctx, 'contacts', row.contact_id)).name };
      }
      if (['contacts', 'projects'].includes(kind))
        result.fundingApplications = await linkedFunding(db, ctx, {
          contactId: kind === 'contacts' ? row.id : null,
          projectId: kind === 'projects' ? row.id : null,
          page: q.page
        });
      if (kind === 'service') result.retention = await retentionDetails(db, row, { page: q.page });
      if (kind === 'leads')
        result.attribution =
          (
            await db.query(
              'SELECT source_channel,campaign,referrer_contact_id,first_response_at,last_response_at,response_reference FROM lead_growth_records WHERE lead_id=$1 AND company_id=$2',
              [row.id, ctx.companyId]
            )
          ).rows[0] || null;
      if (kind === 'leads') result.pipeline = (await salesPolicy(db, ctx.companyId)).pipeline;
      const b = new c.Bindings();
      result.history = await c.paged(
        db,
        "e.action,e.notes,e.metadata,e.customer_visible,e.created_at,coalesce(u.display_name,'Ummukulsu AI') AS actor_name",
        'FROM operations_events e LEFT JOIN users u ON u.id=e.actor_id',
        `e.company_id=${b.add(ctx.companyId)} AND e.record_type=${b.add(kind)} AND e.record_id=${b.add(row.id)}`,
        b,
        q.page,
        'e.id DESC'
      );
      const docb = new c.Bindings();
      result.documents = ctx.employeeScope && !ctx.permissions.includes('employee.files.read') ? {items:[], total:0, page:q.page} : await c.paged(
        db,
        'd.id,d.title,d.reference,d.document_date,d.notes',
        'FROM operations_documents d',
        `d.company_id=${docb.add(ctx.companyId)} AND d.record_type=${docb.add(kind)} AND d.record_id=${docb.add(row.id)}`,
        docb,
        q.page,
        'd.created_at DESC,d.id'
      );
      if (kind === 'orders') {
        result.fulfilment = await fulfilmentSummary(db, ctx.companyId, row.id);
        result.fulfilmentMovements = ctx.permissions.includes('inventory.read')
          ? (
              await db.query(
                "SELECT m.id,m.on_hand_delta,i.description FROM inventory_movements m JOIN inventory_reservations r ON r.id=m.reservation_id AND r.company_id=m.company_id JOIN business_order_items i ON i.id=r.order_item_id AND i.company_id=r.company_id WHERE m.company_id=$1 AND r.order_id=$2 AND m.kind='consume' ORDER BY m.created_at DESC LIMIT 100",
                [ctx.companyId, row.id]
              )
            ).rows
          : [];
        result.deliveries = (
          await db.query(
            'SELECT id,order_item_id,kind,quantity_milli,movement_id,reference,created_at FROM order_fulfilment_entries WHERE company_id=$1 AND order_id=$2 ORDER BY created_at DESC LIMIT 100',
            [ctx.companyId, row.id]
          )
        ).rows;
      }
      if (kind === 'orders')
        result.items = (
          await db.query(
            'SELECT id,description,quantity_milli,unit,snapshot FROM business_order_items WHERE company_id=$1 AND order_id=$2 ORDER BY position',
            [ctx.companyId, row.id]
          )
        ).rows;
      if (kind === 'inventory') {
        const stock = await c.stock(db, ctx, row.id);
        result.projectMaterials = (
          await db.query(
            "SELECT m.id,m.project_id,m.required_milli,p.reference FROM project_materials m JOIN installation_projects p ON p.id=m.project_id AND p.company_id=m.company_id WHERE m.company_id=$1 AND m.item_id=$2 AND m.active AND p.status NOT IN ('completed','cancelled') ORDER BY m.id",
            [ctx.companyId, row.id]
          )
        ).rows;
        result.projectReservations = (
          await db.query(
            'SELECT r.id,coalesce(r.project_id,p.id) AS project_id,r.remaining_milli,r.consumed_milli FROM inventory_reservations r LEFT JOIN installation_projects p ON p.order_id=r.order_id AND p.company_id=r.company_id WHERE r.company_id=$1 AND r.item_id=$2 AND coalesce(r.project_id,p.id) IS NOT NULL ORDER BY r.id',
            [ctx.companyId, row.id]
          )
        ).rows;
        result.stock = Object.fromEntries(Object.entries(stock).map(([key, value]) => [key, String(value)]));
        const mb = new c.Bindings();
        result.movements = await c.paged(
          db,
          `m.id,m.resolved_project_id AS project_id,m.source_movement_id,m.kind,m.on_hand_delta,m.reserved_delta,m.reason,m.created_at${c.has(ctx, 'finance.read') || c.has(ctx, 'procurement.read') ? ',m.cost_paise,m.cost_reference' : ''}`,
          'FROM project_stock_movements m',
          `m.company_id=${mb.add(ctx.companyId)} AND m.item_id=${mb.add(row.id)}`,
          mb,
          q.page,
          'm.created_at DESC,m.id'
        );
        const rb = new c.Bindings();
        result.reservations = await c.paged(
          db,
          'r.id,r.project_id,r.material_id,r.order_id,r.order_item_id,r.remaining_milli,r.consumed_milli',
          'FROM inventory_reservations r',
          `r.company_id=${rb.add(ctx.companyId)} AND r.item_id=${rb.add(row.id)}`,
          rb,
          q.page,
          'r.id'
        );
      }
      if (kind === 'purchases')
        result.lines = (
          await db.query(
            'SELECT l.id,l.quantity_milli,l.received_milli,l.unit_price_paise,l.tax_rate,l.amounts,i.name,i.unit FROM purchase_order_items l JOIN inventory_items i ON i.id=l.item_id AND i.company_id=l.company_id WHERE l.company_id=$1 AND l.purchase_id=$2 ORDER BY l.id',
            [ctx.companyId, row.id]
          )
        ).rows;
      if (kind === 'tasks') result.coordination = await taskCoordination(db, ctx, row);
      if (kind === 'projects') {
        result.coordination = await projectCoordination(db, ctx, row, q.page);
        result.installation = await installationState(db, ctx, row);
        result.milestones = (
          await db.query(
            'SELECT code,status,notes,evidence_reference,updated_at FROM project_milestones WHERE company_id=$1 AND project_id=$2',
            [ctx.companyId, row.id]
          )
        ).rows;
        result.team = (
          await db.query(
            'SELECT a.user_id,u.display_name FROM project_assignments a JOIN users u ON u.id=a.user_id WHERE a.company_id=$1 AND a.project_id=$2 ORDER BY u.display_name LIMIT 100',
            [ctx.companyId, row.id]
          )
        ).rows;
      }
      if (['orders', 'invoices', 'leads', 'projects', 'service', 'tasks'].includes(kind) && row.contact_id) {
        const contact = await c.relation(db, ctx, 'contacts', row.contact_id);
        result.contact = {
          name: contact.name,
          phone: contact.phone,
          service_address: contact.service_address
        };
      }
      if (row.supplier_id) {
        const supplier = await c.relation(db, ctx, 'suppliers', row.supplier_id);
        result.supplier = { name: supplier.name };
      }
      if (kind === 'invoices') {
        const cb = new c.Bindings();
        result.collections = await c.paged(
          db,
          'x.id,x.amount_paise,x.method,x.external_reference,x.collected_on,x.reason,x.reverses_id',
          'FROM customer_collections x',
          `x.company_id=${cb.add(ctx.companyId)} AND x.invoice_id=${cb.add(row.id)}`,
          cb,
          q.page,
          'x.created_at DESC,x.id'
        );
        const balance = await invoiceBalance(db, ctx.companyId, row.id);
        result.collected = String(balance.settled);
        result.outstanding = String(balance.outstanding);
      }
      if (kind === 'contacts') {
        if (c.has(ctx, 'customers.manage') && c.has(ctx, 'members.manage')) {
          result.customerInvitations = (
            await db.query(
              "SELECT id,email,CASE WHEN status='pending' AND expires_at<=now() THEN 'expired' ELSE status END AS status,expires_at,delivery FROM customer_access_invitations WHERE company_id=$1 AND contact_id=$2 ORDER BY created_at DESC LIMIT 10",
              [ctx.companyId, row.id]
            )
          ).rows;
        }
        result.customer360 = await customer360(db, ctx, row, q.page);
        result.related = result.customer360.records;
        if (result.customer360.quotations) result.quotations = result.customer360.quotations;
      }
      result.links = [];
      for (const [related, id] of [
        ['contacts', row.contact_id],
        ['orders', row.order_id],
        ['projects', row.project_id],
        ['service', row.service_id],
        ['leads', row.lead_id]
      ]) {
        if (!id) continue;
        try {
          const linked = await c.record(db, ctx, related, id);
          result.links.push({ kind: related, id, label: linked[c.definitions[related][3]] });
        } catch (error) {
          if (![403, 404].includes(error.status)) throw error;
        }
      }
      const staffIds = [row.assignee_id, row.manager_id, row.owner_id].filter(Boolean);
      result.staff = {};
      if (staffIds.length) {
        for (const member of (
          await db.query(
            'SELECT u.id,u.display_name FROM users u JOIN company_memberships m ON m.user_id=u.id WHERE m.company_id=$1 AND u.id=ANY($2::uuid[])',
            [ctx.companyId, staffIds]
          )
        ).rows)
          result.staff[member.id] = member.display_name;
      }
      if (c.has(ctx, 'finance.read') && ['orders', 'invoices', 'projects', 'bills'].includes(kind))
        result.financial = await financeDetails(db, ctx, kind, row);
      return result;
    })
  );
}

export async function postRecordByKindByIdNotes(req, res) {
  c.v.body(req.body, ['notes']);
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, req.params.kind, req.params.id, { write: true });
      const notes = c.paragraph(req.body.notes);
      if (!notes) throw c.badInput('Enter an internal note.');
      await c.event(db, ctx, req.params.kind, row.id, 'internal_note', notes);
      return { message: 'Private company note recorded.' };
    })
  );
}

export async function postRecordByKindByIdDocuments(req, res) {
  c.v.body(req.body, ['operationKey', 'title', 'reference', 'documentDate', 'notes']);
  const d = req.body;
  res.status(201).json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, req.params.kind, req.params.id, { write: true });
      return c.once(
        db,
        ctx,
        d.operationKey,
        'document/' + req.params.kind + '/' + req.params.id,
        d,
        async () => {
          const id = c.randomUUID();
          await db.query(
            'INSERT INTO operations_documents(id,company_id,record_type,record_id,title,reference,document_date,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              id,
              ctx.companyId,
              req.params.kind,
              row.id,
              c.plain(d.title, 'document title', 150, 1),
              c.plain(d.reference, 'document location/reference', 200, 1),
              c.optionalDate(d.documentDate),
              c.paragraph(d.notes),
              ctx.userId
            ]
          );
          await c.event(db, ctx, req.params.kind, row.id, 'document_reference_added');
          return {
            id,
            message: 'Document metadata recorded. No file was uploaded or independently verified.'
          };
        }
      );
    })
  );
}

export async function getDashboard(req, res) {
  res.json(await c.context(req, dashboard));
}
