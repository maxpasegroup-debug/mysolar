import * as c from '../../operations/core.js';
import { withCompany } from '../../tenancy/context.js';
import { withCustomer } from '../../purchase/service.js';
import { ownRecord } from '../../models/operations/customer.js';
import { escapeHtml as e } from '../../html.js';
import { pastDate } from '../../models/business/solar-delivery.js';

export async function getCompaniesCurrentEquipment(req, res) {
  return res.json(
    await withCompany(req, 'orders.read', async (db, ctx) => ({
      items: (
        await db.query(
          'SELECT a.*,o.reference AS order_reference FROM equipment_assets a JOIN business_orders o ON o.id=a.order_id AND o.company_id=a.company_id WHERE a.company_id=$1 ORDER BY a.created_at DESC LIMIT 100',
          [ctx.companyId]
        )
      ).rows,
      orders: (
        await db.query(
          "SELECT id,reference FROM business_orders WHERE company_id=$1 AND status IN ('confirmed','processing','partially_fulfilled','fulfilled') ORDER BY created_at DESC LIMIT 100",
          [ctx.companyId]
        )
      ).rows,
      canManage: ctx.permissions.includes('orders.manage')
    }))
  );
}

export async function postCompaniesCurrentEquipment(req, res) {
  c.v.body(req.body, [
    'orderId',
    'category',
    'brand',
    'model',
    'serial',
    'installedOn',
    'warrantyEnd',
    'warrantyTerms'
  ]);
  const d = req.body;
  res.status(201).json(
    await withCompany(req, 'orders.manage', async (db, ctx) => {
      if (ctx.lifecycle !== 'active') throw c.fail('Activate your company before recording delivery work.');
      const { policy, requireFeature } = await import('../../commercial/policy.js');
      requireFeature(await policy(db, ctx.companyId), 'orders');
      const order = await c.record(db, ctx, 'orders', c.v.uuid(d.orderId));
      if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status))
        throw c.fail('Use a confirmed customer order.');
      const installed = d.installedOn ? await pastDate(db, d.installedOn) : null,
        warranty = d.warrantyEnd ? c.date(d.warrantyEnd) : null;
      if (installed && warranty && warranty < installed)
        throw c.badInput('Warranty end cannot precede recorded installation.');
      const id = c.randomUUID();
      await db.query(
        'INSERT INTO equipment_assets(id,company_id,order_id,category,brand,model,serial,installed_on,warranty_end,warranty_terms,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [
          id,
          ctx.companyId,
          order.id,
          c.plain(d.category, 'equipment category', 100, 1),
          c.plain(d.brand, 'brand', 100),
          c.plain(d.model, 'model', 100),
          c.plain(d.serial, 'serial number', 150, 1),
          installed,
          warranty,
          c.paragraph(d.warrantyTerms),
          ctx.userId
        ]
      );
      await c.event(
        db,
        ctx,
        'orders',
        order.id,
        'equipment_recorded',
        'Distributor-maintained equipment passport.',
        true
      );
      return {
        id,
        message:
          'Equipment record saved. Warranty terms are distributor-supplied, not independently verified.'
      };
    })
  );
}

export async function getCustomerEquipment(req, res) {
  return res.json(
    await withCustomer(req, 'customer.orders.own', async (db, user) => ({
      items: (
        await db.query(
          "SELECT a.id,a.order_id,a.category,a.brand,a.model,a.serial,a.installed_on,a.warranty_end,a.warranty_terms,o.reference AS order_reference FROM equipment_assets a JOIN business_orders o ON o.id=a.order_id AND o.company_id=a.company_id JOIN company_contacts c ON c.id=o.contact_id AND c.company_id=o.company_id WHERE c.user_id=$1 AND o.status<>'draft' ORDER BY a.created_at DESC LIMIT 100",
          [user.id]
        )
      ).rows,
      notice:
        'Recorded equipment and supplied warranty terms. No remote generation, performance or warranty verification is implied.'
    }))
  );
}

export async function getCompaniesCurrentProjectsByIdSurveys(req, res) {
  return res.json(
    await withCompany(req, 'workspace.read', async (db, ctx) => {
      const project = await c.record(db, ctx, 'projects', c.v.uuid(req.params.id));
      return {
        items: (
          await db.query(
            'SELECT id,assessed_on,roof_type,usable_area,shading,roof_condition,electrical_notes,created_at FROM site_surveys WHERE company_id=$1 AND project_id=$2 ORDER BY created_at DESC LIMIT 100',
            [ctx.companyId, project.id]
          )
        ).rows,
        canManage: ctx.permissions.includes('projects.progress'),
        notice: 'Field observations only. This checklist does not calculate a technically suitable system.'
      };
    })
  );
}

export async function postCompaniesCurrentProjectsByIdSurveys(req, res) {
  c.v.body(
    req.body,
    ['assessedOn', 'roofType', 'usableArea', 'shading', 'roofCondition', 'electricalNotes', 'operationKey'],
    ['assessedOn', 'roofType', 'usableArea', 'shading', 'roofCondition', 'electricalNotes']
  );
  const d = req.body;
  res.status(201).json(
    await withCompany(req, 'projects.progress', async (db, ctx) => {
      const { policy, requireFeature } = await import('../../commercial/policy.js');
      requireFeature(await policy(db, ctx.companyId), 'projects');
      const project = await c.record(db, ctx, 'projects', c.v.uuid(req.params.id));
      if (['completed', 'cancelled'].includes(project.status)) throw c.fail('This project is closed.');
      if (ctx.lifecycle !== 'active') throw c.fail('Activate the company before recording surveys.');
      return c.once(
        db,
        ctx,
        d.operationKey || c.randomUUID(),
        'survey/' + project.id,
        { ...d, actor: ctx.userId },
        async () => {
          const id = c.randomUUID();
          await db.query(
            'INSERT INTO site_surveys(id,company_id,project_id,assessed_on,roof_type,usable_area,shading,roof_condition,electrical_notes,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
            [
              id,
              ctx.companyId,
              project.id,
              await pastDate(db, d.assessedOn),
              c.plain(d.roofType, 'roof type', 150, 1),
              c.plain(d.usableArea, 'measured usable area and unit', 150, 1),
              c.plain(d.shading, 'observed shading', 500, 1),
              c.plain(d.roofCondition, 'roof condition', 500, 1),
              c.plain(d.electricalNotes, 'electrical observations', 500, 1),
              ctx.userId
            ]
          );
          await db.query(
            'UPDATE installation_projects SET revision=revision+1 WHERE id=$1 AND company_id=$2',
            [project.id, ctx.companyId]
          );
          await c.event(db, ctx, 'projects', project.id, 'survey_recorded', '', false, { id });
          return {
            id,
            message: 'Survey observations recorded. Engineering design and suitability are not calculated.'
          };
        }
      );
    })
  );
}

export async function getCustomerHandoverById(req, res) {
  const data = await withCustomer(req, 'customer.orders.own', async (db, user) => {
    const order = await ownRecord(db, user, 'orders', c.v.uuid(req.params.id));
    const assets = (
      await db.query(
        'SELECT category,brand,model,serial,installed_on,warranty_end,warranty_terms FROM equipment_assets WHERE company_id=$1 AND order_id=$2 ORDER BY created_at',
        [order.company_id, order.id]
      )
    ).rows;
    const milestones = (
      await db.query(
        'SELECT m.code,m.status FROM project_milestones m JOIN installation_projects p ON p.id=m.project_id AND p.company_id=m.company_id WHERE p.company_id=$1 AND p.order_id=$2 AND m.customer_visible ORDER BY m.position',
        [order.company_id, order.id]
      )
    ).rows;
    const files = (
      await db.query(
        "SELECT id,filename FROM managed_files WHERE company_id=$1 AND record_kind='orders' AND record_id=$2 AND customer_visible AND deleted_at IS NULL",
        [order.company_id, order.id]
      )
    ).rows;
    const projects = (
      await db.query('SELECT id,name,status FROM installation_projects WHERE company_id=$1 AND order_id=$2', [
        order.company_id,
        order.id
      ])
    ).rows;
    const utility = (
      await db.query(
        'SELECT u.step,u.status,u.recorded_on FROM utility_progress u JOIN installation_projects p ON p.id=u.project_id AND p.company_id=u.company_id WHERE p.company_id=$1 AND p.order_id=$2 AND u.customer_visible ORDER BY u.step',
        [order.company_id, order.id]
      )
    ).rows;
    return { order, assets, milestones, files, projects, utility };
  });
  res
    .set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' })
    .type('html')
    .send(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Customer handover record</title><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/organization.css"><script defer src="/src/print-record.js"></script></head><body><main class="public-document"><button class="btn primary" data-print>Print / save as PDF</button><h1>Handover record · ' +
        e(data.order.reference) +
        '</h1><p>This pack summarizes recorded information. It does not certify completed installation, inspection or warranty eligibility.</p><h2>Recorded project status</h2>' +
        data.projects.map((p) => '<p>' + e(p.name) + ': ' + e(p.status) + '</p>').join('') +
        '<p>Utility approval, net-meter installation and energisation are tracked separately. Physical completion does not establish grid connection.</p><h2>Shared utility progress</h2>' +
        data.utility
          .map((u) => '<p>' + e(u.step) + ': ' + e(u.status) + ' ' + e(u.recorded_on || '') + '</p>')
          .join('') +
        '<h2>Equipment passport</h2>' +
        data.assets
          .map(
            (a) =>
              '<article class="panel facility-card"><h3>' +
              e(a.category) +
              '</h3><p>' +
              e(a.brand) +
              ' ' +
              e(a.model) +
              ' · serial ' +
              e(a.serial) +
              '</p><p>Installed: ' +
              e(a.installed_on || 'Not recorded') +
              '; warranty end: ' +
              e(a.warranty_end || 'Not recorded') +
              '</p><p>' +
              e(a.warranty_terms) +
              '</p></article>'
          )
          .join('') +
        '<h2>Recorded milestones</h2>' +
        data.milestones.map((m) => '<p>' + e(m.code) + ': ' + e(m.status) + '</p>').join('') +
        '<h2>Shared order documents</h2>' +
        data.files
          .map((f) => '<p><a href="/api/customer/files/' + e(f.id) + '">' + e(f.filename) + '</a></p>')
          .join('') +
        '</main></body></html>'
    );
}
