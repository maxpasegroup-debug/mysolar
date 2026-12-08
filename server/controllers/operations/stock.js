import * as c from '../../operations/core.js';
import { units } from '../../marketplace/validation.js';
import { calculate } from '../../purchase/money.js';

export async function postInventoryByIdThreshold(req, res) {
  c.v.body(req.body, ['threshold']);
  res.json(
    await c.context(req, async (db, ctx) => {
      await c.record(db, ctx, 'inventory', req.params.id, { lock: true, write: true });
      await db.query('UPDATE inventory_items SET threshold_milli=$1 WHERE id=$2 AND company_id=$3', [
        String(c.decimal(req.body.threshold, 3, 'low-stock threshold', 999999999999n)),
        req.params.id,
        ctx.companyId
      ]);
      await c.event(db, ctx, 'inventory', req.params.id, 'threshold_changed');
      return { message: 'Low-stock threshold saved. Stock quantities are unchanged.' };
    })
  );
}

export async function postInventory(req, res) {
  c.v.body(req.body, ['operationKey', 'productId', 'name', 'sku', 'unit', 'warehouse', 'threshold']);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'inventory.manage');
      return c.once(db, ctx, d.operationKey, 'inventory.create', d, async () => {
        const productId = c.optionalId(d.productId);
        if (
          productId &&
          !(await db.query('SELECT id FROM catalogue_products WHERE id=$1', [productId])).rowCount
        )
          throw c.missing();
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO inventory_items(id,company_id,product_id,name,sku,unit,warehouse,threshold_milli) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            id,
            ctx.companyId,
            productId,
            c.plain(d.name, 'item name', 150, 1),
            c.plain(d.sku, 'SKU', 100, 1),
            c.v.choice(d.unit, units, 'unit'),
            c.plain(d.warehouse, 'warehouse', 100, 1),
            String(c.decimal(d.threshold, 3, 'low-stock threshold', 999999999999n))
          ]
        );
        await c.event(db, ctx, 'inventory', id, 'item_created');
        return {
          id,
          message:
            'Inventory item created with zero recorded stock. Record physical opening stock separately.'
        };
      });
    })
  );
}

export async function postInventoryByIdAdjust(req, res) {
  c.v.body(
    req.body,
    ['operationKey', 'kind', 'direction', 'quantity', 'reason', 'unitCost', 'costReference'],
    ['operationKey', 'kind', 'direction', 'quantity', 'reason']
  );
  const d = req.body;
  res.json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'inventory.adjust');
      return c.once(db, ctx, d.operationKey, 'inventory.adjust/' + req.params.id, d, async () => {
        const item = await c.record(db, ctx, 'inventory', req.params.id, { lock: true }),
          kind = c.v.choice(d.kind, ['opening', 'adjustment'], 'movement kind'),
          direction = c.v.choice(d.direction, ['add', 'remove'], 'adjustment direction'),
          qty = c.quantity(d.quantity),
          reason = c.plain(d.reason, 'adjustment reason', 300, 10);
        if (
          kind === 'opening' &&
          (direction !== 'add' ||
            (
              await db.query('SELECT 1 FROM inventory_movements WHERE company_id=$1 AND item_id=$2 LIMIT 1', [
                ctx.companyId,
                item.id
              ])
            ).rowCount)
        )
          throw c.fail(
            'Opening stock is allowed once, before any movements. Use a reasoned adjustment afterwards.'
          );
        await c.movement(db, ctx, {
          itemId: item.id,
          key: d.operationKey,
          onHand: direction === 'add' ? qty : -qty,
          kind,
          reason,
          costPaise:
            d.unitCost !== undefined && d.unitCost !== ''
              ? (c.decimal(d.unitCost, 2, 'supplied unit cost') * qty + 500n) / 1000n
              : null,
          costReference:
            d.unitCost !== undefined && d.unitCost !== ''
              ? c.plain(d.costReference, 'cost evidence reference', 200, 1)
              : ''
        });
        await c.event(db, ctx, 'inventory', item.id, kind, reason);
        return { message: 'Physical stock movement recorded.' };
      });
    })
  );
}

export async function postInventoryByIdReserve(req, res) {
  c.v.body(req.body, ['operationKey', 'orderItemId', 'quantity', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'inventory.manage');
      return c.once(db, ctx, d.operationKey, 'inventory.reserve/' + req.params.id, d, async () => {
        const item = await c.record(db, ctx, 'inventory', req.params.id, { lock: true });
        const orderItem = (
          await db.query(
            "SELECT i.*,o.status FROM business_order_items i JOIN business_orders o ON o.id=i.order_id AND o.company_id=i.company_id WHERE i.id=$1 AND i.company_id=$2 AND o.status IN ('confirmed','processing','partially_fulfilled') FOR UPDATE OF o",
            [c.v.uuid(d.orderItemId), ctx.companyId]
          )
        ).rows[0];
        if (!orderItem) throw c.fail('Select a line from a confirmed, unfulfilled order.');
        if (item.unit !== orderItem.unit || item.product_id !== orderItem.product_id)
          throw c.fail('The inventory product and unit must match the agreed order line.');
        const used = (
          await db.query(
            'SELECT coalesce(sum(remaining_milli+consumed_milli),0)::text AS quantity FROM inventory_reservations WHERE company_id=$1 AND order_item_id=$2',
            [ctx.companyId, orderItem.id]
          )
        ).rows[0];
        const qty = c.quantity(d.quantity);
        if (BigInt(used.quantity) + qty > BigInt(orderItem.quantity_milli))
          throw c.fail('Reservation exceeds the agreed order quantity.');
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO inventory_reservations(id,company_id,item_id,order_id,order_item_id,remaining_milli) VALUES($1,$2,$3,$4,$5,$6)',
          [id, ctx.companyId, item.id, orderItem.order_id, orderItem.id, String(qty)]
        );
        await c.movement(db, ctx, {
          itemId: item.id,
          key: d.operationKey,
          reserved: qty,
          kind: 'reserve',
          reason: c.plain(d.reason, 'reservation reason', 300, 1),
          reservationId: id
        });
        await c.event(db, ctx, 'inventory', item.id, 'reserved');
        return { id, message: 'Available physical stock reserved for the confirmed order.' };
      });
    })
  );
}

export async function postReservationsByIdActions(req, res) {
  c.v.body(req.body, ['operationKey', 'action', 'quantity', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'inventory.manage');
      return c.once(db, ctx, d.operationKey, 'reservation.action/' + req.params.id, d, async () => {
        const r = (
          await db.query(
            'SELECT r.*,o.status AS order_status FROM inventory_reservations r JOIN business_orders o ON o.id=r.order_id AND o.company_id=r.company_id WHERE r.id=$1 AND r.company_id=$2 FOR UPDATE OF r',
            [c.v.uuid(req.params.id), ctx.companyId]
          )
        ).rows[0];
        if (!r) throw c.missing();
        const action = c.v.choice(d.action, ['release', 'consume'], 'stock action'),
          qty = c.quantity(d.quantity);
        if (qty > BigInt(r.remaining_milli)) throw c.fail('Quantity exceeds the remaining reservation.');
        if (
          action === 'consume' &&
          !['confirmed', 'processing', 'partially_fulfilled'].includes(r.order_status)
        )
          throw c.fail('Stock can be consumed only for a confirmed, open order.');
        await c.movement(db, ctx, {
          itemId: r.item_id,
          key: d.operationKey,
          onHand: action === 'consume' ? -qty : 0n,
          reserved: -qty,
          projectId:
            r.project_id ||
            (
              await db.query('SELECT id FROM installation_projects WHERE company_id=$1 AND order_id=$2', [
                ctx.companyId,
                r.order_id
              ])
            ).rows[0]?.id ||
            null,
          kind: action,
          reason: c.plain(d.reason, 'movement reason', 300, 1),
          reservationId: r.id
        });
        await db.query(
          'UPDATE inventory_reservations SET remaining_milli=remaining_milli-$1,consumed_milli=consumed_milli+$2 WHERE id=$3 AND company_id=$4',
          [String(qty), action === 'consume' ? String(qty) : '0', r.id, ctx.companyId]
        );
        await c.event(db, ctx, 'inventory', r.item_id, action);
        return { message: 'Reservation movement recorded; order fulfilment remains an explicit action.' };
      });
    })
  );
}

export async function postSuppliers(req, res) {
  c.v.body(req.body, ['operationKey', 'name', 'contact', 'email', 'phone', 'address']);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'procurement.manage');
      return c.once(db, ctx, d.operationKey, 'supplier.create', d, async () => {
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO suppliers(id,company_id,name,contact,email,phone,address) VALUES($1,$2,$3,$4,$5,$6,$7)',
          [
            id,
            ctx.companyId,
            c.plain(d.name, 'supplier name', 150, 1),
            c.plain(d.contact, 'contact person', 100),
            d.email === '' ? '' : c.v.email(d.email),
            c.v.phone(d.phone),
            c.plain(d.address, 'address', 500)
          ]
        );
        await c.event(db, ctx, 'suppliers', id, 'created');
        return { id, message: 'Private supplier saved.' };
      });
    })
  );
}

export async function postPurchases(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'supplierId',
    'reference',
    'supplierReference',
    'expectedDate',
    'taxMode',
    'items'
  ]);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'procurement.manage');
      return c.once(db, ctx, d.operationKey, 'purchase.create', d, async () => {
        const supplier = await c.relation(db, ctx, 'suppliers', c.v.uuid(d.supplierId)),
          taxMode = c.v.choice(d.taxMode, ['unknown', 'inclusive', 'exclusive', 'exempt'], 'tax treatment');
        if (!Array.isArray(d.items) || !d.items.length || d.items.length > 20)
          throw c.badInput('Add one to twenty purchase lines.');
        const lines = [];
        for (const x of d.items) {
          c.v.body(x, ['itemId', 'quantity', 'unitPrice', 'taxRate']);
          const item = await c.relation(db, ctx, 'inventory', c.v.uuid(x.itemId));
          lines.push({
            item,
            quantity: x.quantity,
            qty: c.quantity(x.quantity),
            unitPrice: x.unitPrice,
            taxRate: x.taxRate
          });
        }
        if (new Set(lines.map((x) => x.item.id)).size !== lines.length)
          throw c.badInput('Combine duplicate stock items into one purchase line.');
        const priced = lines.every((x) => x.unitPrice !== '');
        if (!priced && lines.some((x) => x.unitPrice !== '' || x.taxRate !== ''))
          throw c.badInput('Supply costs for every line, or leave all costs and rates blank.');
        const calculation = priced
          ? calculate(
              lines.map((x) => ({
                quantity: x.quantity,
                unitPrice: x.unitPrice,
                discount: '0',
                taxRate: x.taxRate
              })),
              {
                taxMode,
                delivery: '0',
                installation: '0',
                chargesTaxRate: ['inclusive', 'exclusive'].includes(taxMode) ? '0' : ''
              }
            )
          : null;
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO purchase_orders(id,company_id,supplier_id,reference,supplier_reference,expected_date,tax_mode,total_paise,totals) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [
            id,
            ctx.companyId,
            supplier.id,
            c.plain(d.reference, 'purchase reference', 80, 1),
            c.plain(d.supplierReference, 'supplier reference', 150),
            c.optionalDate(d.expectedDate),
            taxMode,
            calculation?.totalPaise ?? null,
            calculation?.totals ?? null
          ]
        );
        for (let i = 0; i < lines.length; i++) {
          const x = lines[i],
            price = calculation?.items[i];
          await db.query(
            'INSERT INTO purchase_order_items(id,company_id,purchase_id,item_id,quantity_milli,unit_price_paise,tax_rate,amounts) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
            [
              c.randomUUID(),
              ctx.companyId,
              id,
              x.item.id,
              String(x.qty),
              price?.unitPricePaise ?? null,
              price?.taxRate ?? '',
              price?.amounts ?? null
            ]
          );
        }
        await c.event(db, ctx, 'purchases', id, 'drafted');
        await c.notify(db, ctx, 'purchases', id, 'A purchase order awaits owner approval.');
        return { id, message: 'Purchase order draft saved. Stock is unchanged.' };
      });
    })
  );
}

export async function postPurchasesByIdActions(req, res) {
  c.v.body(req.body, ['revision', 'action', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, 'purchases', req.params.id, { lock: true });
      c.permit(ctx, 'procurement.approve');
      c.expect(row, d.revision);
      const action = c.v.choice(d.action, ['approve', 'cancel'], 'purchase action');
      if (
        (action === 'approve' && row.status !== 'draft') ||
        (action === 'cancel' && !['draft', 'approved', 'partially_received'].includes(row.status))
      )
        throw c.fail('This purchase action is not available at the current stage.');
      const reason = c.plain(d.reason, 'approval or cancellation notes', 300, 10);
      await db.query(
        "UPDATE purchase_orders SET status=$1,approved_by=CASE WHEN $1='approved' THEN $2 ELSE approved_by END,revision=revision+1 WHERE id=$3 AND company_id=$4",
        [action === 'approve' ? 'approved' : 'cancelled', ctx.userId, row.id, ctx.companyId]
      );
      await c.event(db, ctx, 'purchases', row.id, action, reason);
      return { message: 'Purchase decision recorded. Already received quantities remain in the ledger.' };
    })
  );
}

export async function postPurchasesByIdReceive(req, res) {
  c.v.body(req.body, ['operationKey', 'lineId', 'quantity', 'reference']);
  const d = req.body;
  res.json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'procurement.receive');
      return c.once(db, ctx, d.operationKey, 'purchase.receive/' + req.params.id, d, async () => {
        const po = await c.record(db, ctx, 'purchases', req.params.id, { lock: true });
        if (!['approved', 'partially_received'].includes(po.status))
          throw c.fail('Only approved, outstanding purchases can receive goods.');
        const line = (
          await db.query(
            'SELECT * FROM purchase_order_items WHERE id=$1 AND purchase_id=$2 AND company_id=$3 FOR UPDATE',
            [c.v.uuid(d.lineId), po.id, ctx.companyId]
          )
        ).rows[0];
        if (!line) throw c.missing();
        const qty = c.quantity(d.quantity);
        if (qty > BigInt(line.quantity_milli) - BigInt(line.received_milli))
          throw c.fail('Receipt exceeds the outstanding quantity. Over-receipt exceptions are unavailable.');
        const reference = c.plain(d.reference, 'actual receipt or delivery reference', 200, 1);
        await c.movement(db, ctx, {
          itemId: line.item_id,
          key: d.operationKey,
          onHand: qty,
          kind: 'receipt',
          purchaseLineId: line.id,
          costReference: 'Purchase ' + po.reference + ' / ' + reference,
          costPaise:
            line.amounts?.net && po.tax_mode !== 'unknown'
              ? (BigInt(line.amounts.net) * (BigInt(line.received_milli) + qty) +
                  BigInt(line.quantity_milli) / 2n) /
                  BigInt(line.quantity_milli) -
                (BigInt(line.amounts.net) * BigInt(line.received_milli) + BigInt(line.quantity_milli) / 2n) /
                  BigInt(line.quantity_milli)
              : null,
          reason: 'Purchase ' + po.reference + ' / ' + reference
        });
        await db.query(
          'UPDATE purchase_order_items SET received_milli=received_milli+$1 WHERE id=$2 AND company_id=$3',
          [String(qty), line.id, ctx.companyId]
        );
        const outstanding = (
          await db.query(
            'SELECT 1 FROM purchase_order_items WHERE company_id=$1 AND purchase_id=$2 AND received_milli<quantity_milli LIMIT 1',
            [ctx.companyId, po.id]
          )
        ).rowCount;
        await db.query(
          'UPDATE purchase_orders SET status=$1,revision=revision+1 WHERE id=$2 AND company_id=$3',
          [outstanding ? 'partially_received' : 'received', po.id, ctx.companyId]
        );
        await c.event(db, ctx, 'purchases', po.id, 'received', reference);
        await c.notify(db, ctx, 'purchases', po.id, 'Goods receipt recorded.');
        return { message: 'Receipt and physical stock movement recorded together.' };
      });
    })
  );
}
