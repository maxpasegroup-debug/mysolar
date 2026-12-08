import * as c from '../../operations/core.js';
import { project } from '../../models/operations/materials.js';

async function post(req, res, permission, work) {
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, permission);
      return c.once(db, ctx, req.body.operationKey, req.path, { ...req.body, actor: ctx.userId }, () =>
        work(db, ctx, req.body)
      );
    })
  );
}

export async function getStockLocations(req, res) {
  return res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'inventory.read');
      return {
        items: (
          await db.query('SELECT * FROM stock_locations WHERE company_id=$1 ORDER BY name', [ctx.companyId])
        ).rows
      };
    })
  );
}

export async function postStockLocations(req, res) {
  c.v.body(req.body, ['operationKey', 'name']);
  await post(req, res, 'inventory.manage', async (db, ctx, d) => {
    const id = c.randomUUID();
    await db.query('INSERT INTO stock_locations(id,company_id,name) VALUES($1,$2,$3)', [
      id,
      ctx.companyId,
      c.plain(d.name, 'stock location', 100, 1)
    ]);
    await c.event(db, ctx, 'inventory', id, 'location_created', d.name);
    return { id, message: 'Company stock location created. Use its exact name when adding a stock item.' };
  });
}

export async function postStockTransfer(req, res) {
  c.v.body(req.body, ['operationKey', 'fromItemId', 'toItemId', 'quantity', 'reference']);
  await post(req, res, 'inventory.manage', async (db, ctx, d) => {
    const from = await c.record(db, ctx, 'inventory', d.fromItemId, { lock: true }),
      to = await c.record(db, ctx, 'inventory', d.toItemId, { lock: true });
    if (
      from.id === to.id ||
      from.location_id === to.location_id ||
      from.sku !== to.sku ||
      from.unit !== to.unit ||
      from.product_id !== to.product_id
    )
      throw c.badInput('Choose the same SKU, catalogue product and unit at two different locations.');
    const q = c.quantity(d.quantity),
      reference = c.plain(d.reference, 'actual transfer reference', 200, 10),
      out = await c.movement(db, ctx, {
        itemId: from.id,
        key: d.operationKey,
        onHand: -q,
        kind: 'transfer_out',
        reason: reference
      }),
      incoming = await c.movement(db, ctx, {
        itemId: to.id,
        key: d.operationKey,
        onHand: q,
        kind: 'transfer_in',
        reason: reference,
        sourceMovementId: out.id,
        incomingLots: out.allocations
      });
    await c.event(db, ctx, 'inventory', from.id, 'location_transfer', reference, false, {
      toItemId: to.id,
      outgoingMovement: out.id,
      incomingMovement: incoming.id
    });
    return {
      message: 'Paired transfer recorded atomically. Cost lots and unknown-cost status were preserved.'
    };
  });
}

export async function postProjectsByIdMaterials(req, res) {
  c.v.body(
    req.body,
    ['operationKey', 'revision', 'itemId', 'quantity', 'reference', 'action'],
    ['operationKey', 'revision', 'itemId', 'quantity', 'reference']
  );
  await post(req, res, 'projects.manage', async (db, ctx, d) => {
    const p = await c.record(db, ctx, 'projects', req.params.id, { lock: true });
    await project(db, ctx, p.id);
    c.expect(p, d.revision);
    const item = await c.relation(db, ctx, 'inventory', c.v.uuid(d.itemId)),
      action = d.action === undefined ? 'save' : c.v.choice(d.action, ['save', 'retire'], 'material action'),
      q = action === 'save' ? c.quantity(d.quantity) : 0n,
      ref = c.plain(d.reference, 'material requirement reference', 200, 10),
      old = (
        await db.query(
          'SELECT * FROM project_materials WHERE company_id=$1 AND project_id=$2 AND item_id=$3',
          [ctx.companyId, p.id, item.id]
        )
      ).rows[0];
    if (action === 'retire') {
      if (!old) throw c.missing();
      if (
        (
          await db.query(
            'SELECT 1 FROM inventory_reservations WHERE company_id=$1 AND material_id=$2 AND remaining_milli>0',
            [ctx.companyId, old.id]
          )
        ).rowCount
      )
        throw c.fail('Release the unused reservations before retiring it.');
      await db.query('UPDATE project_materials SET active=false WHERE company_id=$1 AND id=$2', [
        ctx.companyId,
        old.id
      ]);
      await db.query('UPDATE installation_projects SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
        p.id,
        ctx.companyId
      ]);
      await c.event(db, ctx, 'projects', p.id, 'material_requirement_retired', ref, false, { previous: old });
      return { message: 'Requirement retired with history retained. Readiness must be reviewed again.' };
    }
    await db.query(
      'INSERT INTO project_materials(company_id,project_id,item_id,required_milli,reference) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id,item_id) DO UPDATE SET required_milli=$4,reference=$5,active=true',
      [ctx.companyId, p.id, item.id, String(q), ref]
    );
    await db.query('UPDATE installation_projects SET revision=revision+1 WHERE id=$1 AND company_id=$2', [
      p.id,
      ctx.companyId
    ]);
    await c.event(db, ctx, 'projects', p.id, 'material_requirement_saved', ref, false, {
      itemId: item.id,
      previous: old?.required_milli || null,
      requiredMilli: String(q)
    });
    return {
      message:
        'Material requirement saved. Quantities must be reserved and then consumed through the stock ledger.'
    };
  });
}

export async function postStockProjectsByIdReserve(req, res) {
  c.v.body(req.body, ['operationKey', 'materialId', 'quantity', 'reason']);
  await post(req, res, 'inventory.manage', async (db, ctx, d) => {
    const p = await project(db, ctx, req.params.id),
      m = (
        await db.query(
          'SELECT * FROM project_materials WHERE id=$1 AND project_id=$2 AND company_id=$3 AND active',
          [c.v.uuid(d.materialId), p.id, ctx.companyId]
        )
      ).rows[0];
    if (!m) throw c.missing();
    const q = c.quantity(d.quantity),
      used = (
        await db.query(
          `SELECT (coalesce(sum(remaining_milli),0)+coalesce((SELECT -sum(on_hand_delta) FROM project_stock_movements WHERE company_id=$1 AND resolved_project_id=$2 AND item_id=$3 AND kind IN ('consume','project_return')),0))::text AS q FROM inventory_reservations WHERE company_id=$1 AND (project_id=$2 OR (project_id IS NULL AND order_id=$4)) AND item_id=$3`,
          [ctx.companyId, p.id, m.item_id, p.order_id]
        )
      ).rows[0];
    if (BigInt(used.q) + q > BigInt(m.required_milli))
      throw c.fail('The reservation exceeds the current material plan.');
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO inventory_reservations(id,company_id,item_id,order_id,order_item_id,project_id,material_id,remaining_milli) VALUES($1,$2,$3,$4,NULL,$5,$6,$7)',
      [id, ctx.companyId, m.item_id, p.order_id, p.id, m.id, String(q)]
    );
    await c.movement(db, ctx, {
      itemId: m.item_id,
      key: d.operationKey,
      reserved: q,
      kind: 'reserve',
      reason: c.plain(d.reason, 'reservation reason', 300, 10),
      reservationId: id,
      projectId: p.id
    });
    await c.event(db, ctx, 'projects', p.id, 'materials_reserved', d.reason, false, { id });
    return { id, message: 'Physical material quantity reserved for this project.' };
  });
}

export async function postStockReservationsByIdActions(req, res) {
  c.v.body(req.body, ['operationKey', 'action', 'quantity', 'reason']);
  await post(req, res, 'inventory.manage', async (db, ctx, d) => {
    const r = (
      await db.query(
        'SELECT r.*,coalesce(r.project_id,p.id) AS resolved_project_id FROM inventory_reservations r LEFT JOIN installation_projects p ON p.order_id=r.order_id AND p.company_id=r.company_id WHERE r.id=$1 AND r.company_id=$2 FOR UPDATE OF r',
        [c.v.uuid(req.params.id), ctx.companyId]
      )
    ).rows[0];
    if (!r || !r.resolved_project_id) throw c.missing();
    r.project_id = r.resolved_project_id;
    const action = c.v.choice(d.action, ['consume', 'release'], 'material action');
    if (action === 'consume') {
      await project(db, ctx, r.project_id);
      if (
        r.order_item_id &&
        !(
          await db.query(
            "SELECT 1 FROM business_orders WHERE id=$1 AND company_id=$2 AND status IN ('confirmed','processing','partially_fulfilled')",
            [r.order_id, ctx.companyId]
          )
        ).rowCount
      )
        throw c.fail('Stock can be consumed only for the original confirmed, open order.');
    }
    const q = c.quantity(d.quantity);
    if (q > BigInt(r.remaining_milli)) throw c.fail('This exceeds the remaining reservation.');
    const m = await c.movement(db, ctx, {
      itemId: r.item_id,
      key: d.operationKey,
      onHand: action === 'consume' ? -q : 0n,
      reserved: -q,
      kind: action,
      reservationId: r.id,
      projectId: r.project_id,
      reason: c.plain(d.reason, 'actual movement reference', 300, 10)
    });
    await db.query(
      'UPDATE inventory_reservations SET remaining_milli=remaining_milli-$1,consumed_milli=consumed_milli+$2 WHERE id=$3 AND company_id=$4',
      [String(q), action === 'consume' ? String(q) : '0', r.id, ctx.companyId]
    );
    await c.event(db, ctx, 'projects', r.project_id, 'material_' + action, d.reason, false, {
      movementId: m.id,
      reservationId: r.id
    });
    return {
      id: m.id,
      message: 'Project material movement and cost allocation recorded. Installation completion is separate.'
    };
  });
}

export async function postStockProjectsByIdReturn(req, res) {
  c.v.body(req.body, ['operationKey', 'movementId', 'quantity', 'reason']);
  await post(req, res, 'inventory.manage', async (db, ctx, d) => {
    const p = await c.relation(db, ctx, 'projects', c.v.uuid(req.params.id)),
      source = (
        await db.query(
          "SELECT * FROM project_stock_movements WHERE id=$1 AND company_id=$2 AND resolved_project_id=$3 AND kind='consume'",
          [c.v.uuid(d.movementId), ctx.companyId, p.id]
        )
      ).rows[0];
    if (!source) throw c.missing();
    const reason = c.plain(d.reason, 'actual returned material reference', 300, 10),
      m = await c.movement(db, ctx, {
        itemId: source.item_id,
        key: d.operationKey,
        onHand: c.quantity(d.quantity),
        kind: 'project_return',
        reason,
        projectId: p.id,
        sourceMovementId: source.id
      });
    await c.event(db, ctx, 'projects', p.id, 'material_return_recorded', reason, false, {
      movementId: m.id,
      source: source.id
    });
    return {
      id: m.id,
      message:
        'Actual return restored the original cost allocation to stock. Closed project history was retained; current material/cost balances changed.'
    };
  });
}

export async function postStockSupplierReturn(req, res) {
  c.v.body(req.body, ['operationKey', 'purchaseLineId', 'quantity', 'reference']);
  await post(req, res, 'procurement.receive', async (db, ctx, d) => {
    c.permit(ctx, 'inventory.manage');
    const line = (
      await db.query('SELECT * FROM purchase_order_items WHERE id=$1 AND company_id=$2', [
        c.v.uuid(d.purchaseLineId),
        ctx.companyId
      ])
    ).rows[0];
    if (!line) throw c.missing();
    const already = (
        await db.query(
          "SELECT coalesce(-sum(on_hand_delta),0)::text AS q FROM inventory_movements WHERE company_id=$1 AND purchase_line_id=$2 AND kind='supplier_return'",
          [ctx.companyId, line.id]
        )
      ).rows[0],
      q = c.quantity(d.quantity);
    if (q > BigInt(line.received_milli) - BigInt(already.q))
      throw c.fail('Return exceeds the actual received quantity not already returned.');
    await c.movement(db, ctx, {
      itemId: line.item_id,
      key: d.operationKey,
      onHand: -q,
      kind: 'supplier_return',
      purchaseLineId: line.id,
      reason: c.plain(d.reference, 'actual supplier return reference', 200, 10)
    });
    await c.event(db, ctx, 'purchases', line.purchase_id, 'supplier_return_recorded', d.reference);
    return {
      message:
        'Physical supplier return recorded. Supplier bill balances or credits were not changed automatically.'
    };
  });
}
