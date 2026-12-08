import { withCustomer, quoteRecord } from '../../purchase/service.js';
import { permissionsFor } from '../../permissions.js';
import { ownRecord } from '../../models/operations/customer.js';
import * as v from '../../validation.js';
import { customerHome } from '../../customer/home.js';
import { platformSupport } from '../../support.js';
import { badInput, HttpError } from '../../errors.js';

const overviewPreviewSize = 6;
const sectionPageSize = 24;

export async function getMarketplaceContext(req, res) {
  v.body(req.query, []);
  res.json(
    await withCustomer(req, 'customer.profile', async (db, user) => {
      const permissions = await permissionsFor(db, 'customer');
      const location = permissions.includes('customer.enquiries.own')
        ? (
            await db.query(
              "SELECT state,district,pin FROM customer_enquiries WHERE customer_id=$1 AND pin<>'' ORDER BY created_at DESC,id LIMIT 1",
              [user.id]
            )
          ).rows[0] || null
        : null;
      return { location, support: platformSupport };
    })
  );
}

export async function getOverview(req, res) {
  const { section: requestedSection, offset = '0' } = v.body(req.query, ['section', 'offset'], []);
  if (requestedSection !== undefined)
    v.choice(requestedSection,
      ['enquiries', 'review', 'preferred', 'confirmation', 'orders', 'invoices', 'service', 'projects'],
      'active records section'
    );
  if (req.query.offset !== undefined && !requestedSection)
    throw badInput('Choose an active records section.');
  if (typeof offset !== 'string' || !/^\d+$/.test(offset) || !Number.isSafeInteger(Number(offset)))
    throw badInput('Choose a valid record offset.');
  res.json(
    await withCustomer(req, 'customer.profile', async (db, user) => {
      const permissions = await permissionsFor(db, 'customer'),
        sections = [];
      const authorized = (p) => permissions.includes(p);
      let requestedPage;
      async function section(key, title, from, where, columns, order, href) {
        if (requestedSection && requestedSection !== key) return;
        const select = `SELECT ${columns} ${from} WHERE ${where} ORDER BY ${order}`;
        if (requestedSection) {
          const { rows } = await db.query(`${select} LIMIT $2 OFFSET $3`, [
            user.id, sectionPageSize + 1, Number(offset)
          ]);
          requestedPage = { items: rows.slice(0, sectionPageSize), hasMore: rows.length > sectionPageSize };
          return;
        }
        const { rows: [{ count: total }] } = await db.query(
          `SELECT count(*)::int AS count ${from} WHERE ${where}`, [user.id]
        );
        if (!total) return;
        const { rows: items } = await db.query(`${select} LIMIT $2`, [user.id, overviewPreviewSize]);
        sections.push({ key, title, total, href, items });
      }
      if (authorized('customer.enquiries.own'))
        await section(
          'enquiries',
          'Active enquiries',
          'FROM customer_enquiries e',
          "e.customer_id=$1 AND e.status NOT IN ('closed','cancelled')",
          'e.id,e.title AS label,e.status,e.created_at',
          'e.updated_at DESC,e.id',
          '/customer/enquiries'
        );
      const quoteFrom = 'FROM quotation_versions q JOIN customer_enquiries e ON e.id=q.enquiry_id';
      if (authorized('customer.quotations.own')) {
        await section(
          'review',
          'Quotations to review',
          quoteFrom,
          "e.customer_id=$1 AND q.status='sent' AND q.valid_until>=(now() AT TIME ZONE 'Asia/Kolkata')::date AND q.viewed_at IS NULL AND e.preferred_version_id IS DISTINCT FROM q.id AND e.status NOT IN ('closed','cancelled')",
          "q.id,q.reference AS label,q.issuer_snapshot->>'name' AS company,q.version,q.total_paise,q.tax_mode,q.estimated,q.valid_until,'Not yet marked as viewed' AS status",
          'q.sent_at DESC,q.id',
          '/customer/quotations'
        );
        await section(
          'preferred',
          'Preferred quotations',
          quoteFrom,
          "e.customer_id=$1 AND e.preferred_version_id=q.id AND q.status<>'draft'",
          "q.id,q.reference AS label,q.issuer_snapshot->>'name' AS company,q.total_paise,q.tax_mode,q.estimated,q.valid_until,CASE WHEN q.status='sent' AND q.valid_until<(now() AT TIME ZONE 'Asia/Kolkata')::date THEN 'expired' ELSE 'customer preferred · not an order' END AS status",
          'q.sent_at DESC,q.id',
          '/customer/quotations?status=preferred'
        );
      }
      const owned = (table) =>
        `FROM ${table} r JOIN company_contacts c ON c.id=r.contact_id AND c.company_id=r.company_id`;
      if (authorized('customer.orders.own')) {
        await section(
          'confirmation',
          'Orders awaiting agreement',
          owned('business_orders'),
          "c.user_id=$1 AND r.status='awaiting_confirmation'",
          'r.id,r.reference AS label,r.status,r.acceptance_mode,r.customer_confirmed_at,r.total_paise',
          'r.created_at DESC,r.id',
          '/customer/orders'
        );
        await section(
          'orders',
          'Confirmed orders',
          owned('business_orders'),
          "c.user_id=$1 AND r.status IN ('confirmed','processing','partially_fulfilled','fulfilled')",
          'r.id,r.reference AS label,r.status,r.confirmed_at,r.expected_date',
          'r.created_at DESC,r.id',
          '/customer/orders'
        );
        await section(
          'invoices',
          'Invoices and recorded balances',
          owned('customer_invoices'),
          "c.user_id=$1 AND r.status='issued'",
          `r.id,r.reference AS label,r.status,r.total_paise,r.due_date,(SELECT settled::text FROM invoice_financial_balances f WHERE f.company_id=r.company_id AND f.id=r.id) AS collected,(SELECT outstanding::text FROM invoice_financial_balances f WHERE f.company_id=r.company_id AND f.id=r.id) AS outstanding`,
          'r.due_date,r.id',
          '/customer/invoices'
        );
        await section(
          'service',
          'Open service requests',
          owned('service_requests'),
          "c.user_id=$1 AND r.status<>'closed'",
          'r.id,r.reference AS label,r.status,r.follow_up',
          'r.created_at DESC,r.id',
          '/customer/service'
        );
      }
      if (authorized('customer.installation.own'))
        await section(
          'projects',
          'Installation progress',
          owned('installation_projects'),
          "c.user_id=$1 AND r.status<>'cancelled'",
          `r.id,r.name AS label,r.status,r.scheduled_date,r.completed_at,(SELECT count(*)::int FROM project_milestones m WHERE m.project_id=r.id AND m.company_id=r.company_id AND m.customer_visible AND m.status='done') AS recorded_complete,(SELECT count(*)::int FROM project_milestones m WHERE m.project_id=r.id AND m.company_id=r.company_id AND m.customer_visible) AS milestone_count`,
          'r.created_at DESC,r.id',
          '/customer/installation'
        );
      if (requestedSection) {
        if (!requestedPage) throw new HttpError(403, 'PERMISSION_DENIED', 'Customer access is unavailable.');
        return requestedPage;
      }
      const activity = [];
      if (authorized('customer.enquiries.own'))
        activity.push(
          "SELECT 'enquiries' AS kind,e.id,x.action,x.created_at FROM enquiry_events x JOIN customer_enquiries e ON e.id=x.enquiry_id WHERE e.customer_id=$1 AND x.customer_visible"
        );
      const operationalKinds = [
          ...(authorized('customer.orders.own') ? ['orders', 'invoices', 'service'] : []),
          ...(authorized('customer.installation.own') ? ['projects'] : [])
        ],
        tables = {
          orders: 'business_orders',
          projects: 'installation_projects',
          invoices: 'customer_invoices',
          service: 'service_requests'
        };
      for (const kind of operationalKinds)
        activity.push(
          `SELECT '${kind}' AS kind,r.id,x.action,x.created_at FROM operations_events x JOIN ${tables[kind]} r ON r.id=x.record_id AND r.company_id=x.company_id JOIN company_contacts c ON c.id=r.contact_id AND c.company_id=r.company_id WHERE x.record_type='${kind}' AND x.customer_visible AND c.user_id=$1 ${['orders', 'invoices'].includes(kind) ? "AND r.status<>'draft'" : ''}`
        );
      const recent = activity.length
        ? (
            await db.query(
              `SELECT * FROM (${activity.join(' UNION ALL ')}) events ORDER BY created_at DESC,id LIMIT 8`,
              [user.id]
            )
          ).rows
        : [];
      const notifications = [];
      if (authorized('customer.enquiries.own'))
        notifications.push(
          "SELECT id,'workflow' AS source,'enquiries' AS kind,enquiry_id AS record_id,version_id,message,read_at,created_at FROM workflow_notifications WHERE user_id=$1 AND company_id IS NULL" +
            (authorized('customer.quotations.own') ? '' : ' AND version_id IS NULL')
        );
      for (const kind of operationalKinds)
        notifications.push(
          `SELECT n.id,'operations' AS source,n.record_type AS kind,n.record_id,NULL::uuid AS version_id,n.message,n.read_at,n.created_at FROM operations_notifications n JOIN ${tables[kind]} r ON r.id=n.record_id JOIN company_contacts c ON c.id=r.contact_id AND c.company_id=r.company_id WHERE n.user_id=$1 AND n.company_id IS NULL AND n.record_type='${kind}' AND c.user_id=$1 ${['orders', 'invoices'].includes(kind) ? "AND r.status<>'draft'" : ''}`
        );
      const updates = notifications.length
        ? (
            await db.query(
              `SELECT * FROM (${notifications.join(' UNION ALL ')}) notifications ORDER BY created_at DESC,id LIMIT 5`,
              [user.id]
            )
          ).rows
        : [];
      const companies = (
        await db.query(
          "SELECT c.id,coalesce(nullif(b.public_name,''),c.name) AS name FROM company_contacts x JOIN companies c ON c.id=x.company_id LEFT JOIN company_branding b ON b.company_id=c.id WHERE x.user_id=$1 ORDER BY c.name,c.id",
          [user.id]
        )
      ).rows;
      const unreadCount = notifications.length
        ? (
            await db.query(
              `SELECT count(*)::int AS count FROM (${notifications.join(' UNION ALL ')}) notifications WHERE read_at IS NULL`,
              [user.id]
            )
          ).rows[0].count
        : 0;
      return {
        home: await customerHome(db, user, permissions),
        unreadCount,
        support: platformSupport,
        sections,
        activity: recent,
        notifications: updates.map((n) => ({
          ...n,
          ...(n.version_id ? { kind: 'quotations', record_id: n.version_id } : {})
        })),
        permissions,
        companies
      };
    })
  );
}

export async function getDocumentsByKindById(req, res) {
  v.body(req.query, []);
  const kind = v.choice(
      req.params.kind,
      ['quotations', 'orders', 'projects', 'invoices', 'service'],
      'document type'
    ),
    id = v.uuid(req.params.id);
  res.json(
    await withCustomer(
      req,
      kind === 'quotations'
        ? 'customer.quotations.own'
        : kind === 'projects'
          ? 'customer.installation.own'
          : 'customer.orders.own',
      async (db, user) => {
        const row =
          kind === 'quotations' ? await quoteRecord(db, id, { user }) : await ownRecord(db, user, kind, id);
        const fileAvailable =
          kind !== 'quotations' &&
          Boolean(
            (
              await db.query(
                'SELECT 1 FROM managed_files WHERE company_id=$1 AND record_kind=$2 AND record_id=$3 AND customer_visible AND deleted_at IS NULL LIMIT 1',
                [row.company_id, kind, row.id]
              )
            ).rowCount
          );
        return {
          kind,
          id,
          title: kind === 'projects' ? row.name : row.reference,
          issuedOn: kind === 'quotations' ? row.quote_date : kind === 'invoices' ? row.issue_date : null,
          version: kind === 'quotations' ? row.version : null,
          hasSnapshot: ['quotations', 'orders', 'invoices'].includes(kind),
          fileAvailable,
          exportFormats: ['json', 'csv', 'html'],
          privateReferencesExposed: false,
          message:
            'Download a JSON, CSV or printable copy of your authorized saved record. Only files explicitly shared with you appear below. Private company references are not shared.'
        };
      }
    )
  );
}
