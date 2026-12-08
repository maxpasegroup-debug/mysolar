import { event, movement } from '../server/operations/core.js';
import { calculate } from '../server/purchase/money.js';

const warehouses = { depot: 'Kochi warehouse', field: 'Field service store' };
const inventory = [
  { key: 'panel', product: 'panel', warehouse: 'depot', opening: 20, threshold: 12 },
  { key: 'inverter', product: 'inverter', warehouse: 'depot', opening: 2, threshold: 4 },
  { key: 'battery', product: 'battery', warehouse: 'depot', opening: 6, threshold: 3 },
  { key: 'rail', product: 'rail', warehouse: 'depot', opening: 48, threshold: 12 },
  { key: 'field-panel', product: 'panel', warehouse: 'field', opening: 2, threshold: 4 }
];
const suppliers = [
  { key: 'module', name: 'Daybreak Module Supply (Demo)', contact: 'Maya Nair', city: 'Kochi' },
  { key: 'electrical', name: 'Coastal Electrical Stores (Demo)', contact: 'Dev Menon', city: 'Aluva' }
];
const purchases = [
  { key: 'draft', code: '001', supplier: 'module', product: 'rail', quantity: 20, received: 0, status: 'draft' },
  { key: 'approved', code: '002', supplier: 'electrical', product: 'inverter', quantity: 4, received: 0, status: 'approved' },
  { key: 'partial', code: '003', supplier: 'electrical', product: 'battery', quantity: 6, received: 2, status: 'partially_received' },
  { key: 'received', code: '004', supplier: 'module', product: 'panel', quantity: 8, received: 8, status: 'received' }
];

async function seedInventory(db, ctx, products) {
  const { ids, staff, companyId } = ctx;
  const clerk = { companyId, userId: staff.inventory_manager };
  for (const [key, name] of Object.entries(warehouses)) {
    await db.query('INSERT INTO stock_locations(id,company_id,name) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING',
      [ids('warehouse/' + key), companyId, name]);
  }
  for (const item of inventory) {
    const id = ids('inventory/' + item.key);
    // The stock-location trigger runs before ON CONFLICT. A legitimately deactivated
    // location should never be revalidated just because the seed is rerun.
    if ((await db.query('SELECT 1 FROM inventory_items WHERE id=$1 AND company_id=$2', [id, companyId])).rowCount) continue;
    const product = products[item.product];
    await db.query(`INSERT INTO inventory_items
      (id,company_id,product_id,name,sku,unit,warehouse,location_id,threshold_milli)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, companyId, product.id, product.name, product.model, product.unit, warehouses[item.warehouse],
      ids('warehouse/' + item.warehouse), item.threshold * 1000]);
    await movement(db, clerk, { itemId: id, key: ids('opening/' + item.key), kind: 'opening',
      onHand: BigInt(item.opening) * 1000n, costPaise: BigInt(item.opening * product.cost * 100),
      reason: 'Demo opening count for ' + warehouses[item.warehouse], costReference: 'Opening cost sheet ' + product.model });
    await event(db, clerk, 'inventory', id, 'opening', 'Opening stock count and unit costs recorded.');
  }
}

async function addBill(db, ctx, purchase, purchaseId, calculation) {
  const { companyId, ids } = ctx;
  const accountant = { companyId, userId: ctx.staff.accounts };
  const billId = ids('supplier-bill/' + purchase.key);
  await db.query(`INSERT INTO supplier_bills
    (id,company_id,supplier_id,purchase_id,reference,amount_paise,tax_mode,tax_paise,due_date,evidence_reference)
    VALUES ($1,$2,$3,$4,$5,$6,'exclusive',$7,current_date + 14,$8)`,
  [billId, companyId, ids('supplier/' + purchase.supplier), purchaseId, 'DEMO-BILL-' + purchase.code,
    calculation.totalPaise, calculation.totals.tax, 'Demo supplier invoice ' + purchase.code]);
  await event(db, accountant, 'bills', billId, 'recorded', 'Recorded against the warehouse receipt.');
  const amount = BigInt(calculation.totalPaise) / 2n;
  const paymentId = ids('supplier-payment/' + purchase.key);
  await db.query(`INSERT INTO supplier_payments
    (id,company_id,bill_id,amount_paise,method,external_reference,posted_on,reason,actor_id)
    VALUES ($1,$2,$3,$4,'bank_transfer',$5,current_date,'Sample part-payment for the received modules.',$6)`,
  [paymentId, companyId, billId, String(amount), 'DEMO-SUPPLIER-PAY-' + purchase.code, accountant.userId]);
  await event(db, accountant, 'bills', billId, 'supplier_payment_recorded', 'Sample part-payment.',
    false, { id: paymentId, amountPaise: String(amount) });
}

async function seedPurchases(db, ctx, products) {
  const { ids, companyId, ownerId, staff } = ctx;
  const clerk = { companyId, userId: staff.inventory_manager };
  for (const supplier of suppliers) {
    await db.query(`INSERT INTO suppliers(id,company_id,name,contact,email,address)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
    [ids('supplier/' + supplier.key), companyId, supplier.name, supplier.contact,
      supplier.key + '@supply.example.invalid', supplier.city + ', Kerala']);
  }
  for (const po of purchases) {
    const id = ids('purchase/' + po.key);
    const product = products[po.product];
    const reference = 'DEMO-PO-' + po.code;
    const calculation = calculate([{ quantity: String(po.quantity), unitPrice: String(product.cost), discount: '0', taxRate: '5' }],
      { taxMode: 'exclusive', delivery: '0', installation: '0', chargesTaxRate: '0' });
    const saved = await db.query(`INSERT INTO purchase_orders
      (id,company_id,supplier_id,reference,supplier_reference,expected_date,tax_mode,total_paise,totals,status,revision,approved_by)
      VALUES ($1,$2,$3,$4,$5,current_date + $6::int,'exclusive',$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
    [id, companyId, ids('supplier/' + po.supplier), reference, 'SUP-' + po.code, po.received ? 0 : 5,
      calculation.totalPaise, calculation.totals, po.status, po.received ? 3 : po.status === 'draft' ? 1 : 2,
      po.status === 'draft' ? null : ownerId]);
    if (!saved.rowCount) continue;
    const line = calculation.items[0];
    const lineId = ids('purchase-line/' + po.key);
    const itemId = ids('inventory/' + po.product);
    await db.query(`INSERT INTO purchase_order_items
      (id,company_id,purchase_id,item_id,quantity_milli,received_milli,unit_price_paise,tax_rate,amounts)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [lineId, companyId, id, itemId, po.quantity * 1000, po.received * 1000, line.unitPricePaise, line.taxRate, line.amounts]);
    await event(db, clerk, 'purchases', id, 'drafted');
    if (po.status !== 'draft') await event(db, { companyId, userId: ownerId }, 'purchases', id, 'approved', 'Sample restock approved.');
    if (po.received) {
      await movement(db, clerk, { itemId, key: ids('purchase-receipt/' + po.key), kind: 'receipt',
        onHand: BigInt(po.received) * 1000n, costPaise: BigInt(po.received * product.cost * 100),
        costReference: reference, reason: 'Sample delivery received for ' + reference, purchaseLineId: lineId });
      await event(db, clerk, 'purchases', id, 'received', reference);
    }
    if (po.status === 'received') await addBill(db, ctx, po, id, calculation);
  }
}

export async function seedOwnerStock(db, ctx, products) {
  await seedInventory(db, ctx, products);
  await seedPurchases(db, ctx, products);
}
