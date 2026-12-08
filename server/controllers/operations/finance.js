import { invoiceBalance, orderFinance } from '../../operations/finance-ledger.js';
import * as c from '../../operations/core.js';
import { balance } from '../../models/operations/finance.js';

export async function postInvoicesByIdDueDate(req, res) {
  c.v.body(req.body, ['revision', 'dueDate']);
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, 'invoices', req.params.id, { lock: true, write: true });
      c.expect(row, req.body.revision);
      if (row.status !== 'draft') throw c.fail('Only a private draft can change its due date.');
      const due = c.date(req.body.dueDate);
      if (
        !(await db.query("SELECT 1 WHERE $1::date>=(now() AT TIME ZONE 'Asia/Kolkata')::date", [due]))
          .rowCount
      )
        throw c.fail('Choose today or a future due date.');
      await db.query(
        'UPDATE customer_invoices SET due_date=$1,revision=revision+1 WHERE id=$2 AND company_id=$3',
        [due, row.id, ctx.companyId]
      );
      await c.event(db, ctx, 'invoices', row.id, 'due_date_changed');
      return { message: 'Draft due date saved. Issued amounts and line items remain immutable.' };
    })
  );
}

export async function postInvoices(req, res) {
  c.v.body(
    req.body,
    ['operationKey', 'orderId', 'reference', 'dueDate', 'amount', 'label'],
    ['operationKey', 'orderId', 'reference', 'dueDate']
  );
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'finance.manage');
      return c.once(db, ctx, d.operationKey, 'invoice.create', d, async () => {
        const order = await c.relation(db, ctx, 'orders', c.v.uuid(d.orderId));
        if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(order.status))
          throw c.fail('Invoices require an explicitly confirmed order.');
        const dueDate = c.date(d.dueDate);
        if (
          !(await db.query("SELECT 1 WHERE $1::date>=(now() AT TIME ZONE 'Asia/Kolkata')::date", [dueDate]))
            .rowCount
        )
          throw c.fail('The invoice due date cannot precede its issue date.');
        const partial = d.amount !== undefined && d.amount !== '';
        if (
          !partial &&
          (
            await db.query(
              "SELECT 1 FROM customer_invoices WHERE company_id=$1 AND order_id=$2 AND status='draft' LIMIT 1",
              [ctx.companyId, order.id]
            )
          ).rowCount
        )
          throw c.fail(
            'This order already has a private invoice draft. Review it, or explicitly enter a partial amount for a separate stage invoice.'
          );
        const f = await orderFinance(db, ctx.companyId, order.id),
          amount = partial ? c.decimal(d.amount, 2, 'invoice gross amount') : BigInt(order.total_paise);
        if (amount <= 0n || amount > BigInt(f.unbilled))
          throw c.fail('Invoice amount must be positive and cannot exceed the unbilled contract value.');
        const allocation = {
          kind: partial ? 'partial' : 'full',
          label: c.plain(d.label || 'Agreed order', 'invoice stage / scope', 150, 1),
          amountPaise: String(amount),
          sourceOrderTotalPaise: order.total_paise,
          notice:
            'Operational gross allocation. Original order terms below are source agreement terms, not a partial-invoice tax breakdown.'
        };
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO customer_invoices(id,company_id,order_id,contact_id,reference,snapshot,total_paise,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            id,
            ctx.companyId,
            order.id,
            order.contact_id,
            c.plain(d.reference, 'invoice reference', 80, 1),
            {
              terms: order.terms,
              billing_address: order.billing_address,
              order_reference: order.reference,
              allocation
            },
            String(amount),
            dueDate
          ]
        );
        await c.event(db, ctx, 'invoices', id, 'drafted');
        return {
          id,
          message:
            'Operational invoice draft created from the exact agreed order. No tax compliance certification is implied.'
        };
      });
    })
  );
}

export async function postInvoicesByIdActions(req, res) {
  c.v.body(req.body, ['revision', 'action', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, 'invoices', req.params.id, { lock: true, write: true });
      c.expect(row, d.revision);
      const action = c.v.choice(d.action, ['issue', 'void'], 'invoice action'),
        reason = c.plain(d.reason, 'issue or void reason', 300, 1);
      if (
        (action === 'issue' && row.status !== 'draft') ||
        (action === 'void' && !['draft', 'issued'].includes(row.status))
      )
        throw c.fail('This invoice action is not available.');
      if (action === 'void' && BigInt(await balance(db, ctx, row.id)) !== 0n)
        throw c.fail('Reverse recorded collections with authorization before voiding an invoice.');
      if (
        action === 'void' &&
        (
          await db.query(
            'SELECT 1 FROM invoice_credit_notes WHERE company_id=$1 AND invoice_id=$2 UNION ALL SELECT 1 FROM customer_refunds WHERE company_id=$1 AND invoice_id=$2 LIMIT 1',
            [ctx.companyId, row.id]
          )
        ).rowCount
      )
        throw c.fail(
          'This invoice has posted adjustments. Keep its history and use credit notes instead of voiding it.'
        );
      if (action === 'issue') {
        const f = await orderFinance(db, ctx.companyId, row.order_id),
          o = await c.relation(db, ctx, 'orders', row.order_id);
        if (BigInt(f.invoiced) + BigInt(row.total_paise) > BigInt(o.total_paise))
          throw c.fail(
            'Issuing this draft would exceed the remaining contract value. Other invoices may have been issued first.'
          );
        if (
          !(
            await db.query("SELECT 1 WHERE $1::date>=(now() AT TIME ZONE 'Asia/Kolkata')::date", [
              row.due_date
            ])
          ).rowCount
        )
          throw c.fail('Update the draft due date before issuing this invoice.');
        const order = await c.relation(db, ctx, 'orders', row.order_id);
        if (order.status === 'cancelled') throw c.fail('A cancelled order cannot be invoiced.');
      }
      await db.query(
        "UPDATE customer_invoices SET status=$1,issue_date=CASE WHEN $1='issued' THEN (now() AT TIME ZONE 'Asia/Kolkata')::date ELSE issue_date END,revision=revision+1 WHERE id=$2 AND company_id=$3",
        [action === 'issue' ? 'issued' : 'void', row.id, ctx.companyId]
      );
      await c.event(db, ctx, 'invoices', row.id, action, reason);
      const contact = await c.relation(db, ctx, 'contacts', row.contact_id);
      if (contact.user_id)
        await c.notify(db, ctx, 'invoices', row.id, 'Invoice ' + action + ' recorded.', {
          customer: contact.user_id
        });
      return {
        message: 'Invoice status saved. Payment status is calculated only from recorded collections.'
      };
    })
  );
}

export async function postInvoicesByIdCollections(req, res) {
  c.v.body(req.body, ['operationKey', 'amount', 'method', 'externalReference', 'collectedOn', 'reason']);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'finance.manage');
      return c.once(db, ctx, d.operationKey, 'collection.create/' + req.params.id, d, async () => {
        const row = await c.record(db, ctx, 'invoices', req.params.id, { lock: true });
        if (row.status !== 'issued') throw c.fail('Collections require an issued invoice.');
        const amount = c.decimal(d.amount, 2, 'collection amount');
        if (amount <= 0n || amount > BigInt((await invoiceBalance(db, ctx.companyId, row.id)).outstanding))
          throw c.fail('Collection must be positive and cannot exceed the outstanding amount.');
        const collectedOn = c.date(d.collectedOn);
        if (
          !(
            await db.query("SELECT 1 WHERE $1::date<=(now() AT TIME ZONE 'Asia/Kolkata')::date", [
              collectedOn
            ])
          ).rowCount
        )
          throw c.fail('Do not record a future collection as received.');
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO customer_collections(id,company_id,invoice_id,amount_paise,method,external_reference,collected_on,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [
            id,
            ctx.companyId,
            row.id,
            String(amount),
            c.v.choice(d.method, ['cash', 'bank_transfer', 'cheque', 'other'], 'collection method'),
            c.plain(d.externalReference, 'external reference', 150),
            collectedOn,
            c.plain(d.reason, 'transaction/receipt record', 300, 1),
            ctx.userId
          ]
        );
        await c.event(db, ctx, 'invoices', row.id, 'collection_recorded');
        const contact = await c.relation(db, ctx, 'contacts', row.contact_id);
        if (contact.user_id)
          await c.notify(
            db,
            ctx,
            'invoices',
            row.id,
            'A manual collection entry was recorded. No bank/provider verification is implied.',
            { customer: contact.user_id }
          );
        return {
          id,
          message:
            'Collection entry recorded. This is a manual transaction record, not a bank/provider confirmation.'
        };
      });
    })
  );
}

export async function postCollectionsByIdReverse(req, res) {
  c.v.body(req.body, ['operationKey', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'finance.reverse');
      return c.once(db, ctx, d.operationKey, 'collection.reverse/' + req.params.id, d, async () => {
        const row = (
          await db.query('SELECT * FROM customer_collections WHERE id=$1 AND company_id=$2 FOR UPDATE', [
            c.v.uuid(req.params.id),
            ctx.companyId
          ])
        ).rows[0];
        if (!row || row.reverses_id) throw c.missing();
        await c.record(db, ctx, 'invoices', row.invoice_id, { lock: true });
        if (
          (
            await db.query('SELECT id FROM customer_collections WHERE reverses_id=$1 AND company_id=$2', [
              row.id,
              ctx.companyId
            ])
          ).rowCount
        )
          throw c.fail('This collection has already been reversed.');
        if (BigInt(await balance(db, ctx, row.invoice_id)) < BigInt(row.amount_paise))
          throw c.fail('Reverse refund records first before correcting the related collection.');
        await db.query(
          "INSERT INTO customer_collections(id,company_id,invoice_id,amount_paise,method,collected_on,reason,reverses_id,actor_id,advance_id) VALUES($1,$2,$3,$4,'reversal',(now() AT TIME ZONE 'Asia/Kolkata')::date,$5,$6,$7,$8)",
          [
            c.randomUUID(),
            ctx.companyId,
            row.invoice_id,
            String(-BigInt(row.amount_paise)),
            c.plain(d.reason, 'reversal reason', 300, 10),
            row.id,
            ctx.userId,
            row.advance_id
          ]
        );
        await c.event(db, ctx, 'invoices', row.invoice_id, 'collection_reversed');
        return { message: 'An equal reversal was appended. The original collection is retained.' };
      });
    })
  );
}

export async function postBills(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'supplierId',
    'purchaseId',
    'reference',
    'amount',
    'taxMode',
    'taxAmount',
    'dueDate',
    'evidenceReference'
  ]);
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'finance.manage');
      return c.once(db, ctx, d.operationKey, 'bill.create', d, async () => {
        const supplier = await c.relation(db, ctx, 'suppliers', c.v.uuid(d.supplierId)),
          purchase = await c.relation(db, ctx, 'purchases', c.optionalId(d.purchaseId));
        if (purchase && purchase.supplier_id !== supplier.id)
          throw c.fail('The purchase order belongs to a different supplier.');
        const amount = c.decimal(d.amount, 2, 'bill total'),
          taxMode = c.v.choice(d.taxMode, ['unknown', 'inclusive', 'exclusive', 'exempt'], 'tax treatment'),
          tax = d.taxAmount === '' ? null : c.decimal(d.taxAmount, 2, 'reported tax amount');
        if (amount <= 0n || (tax !== null && tax > amount))
          throw c.fail('Enter a positive gross bill amount with a tax amount no greater than the total.');
        if (
          (taxMode === 'unknown' && tax !== null) ||
          (['inclusive', 'exclusive'].includes(taxMode) && tax === null) ||
          (taxMode === 'exempt' && tax !== 0n)
        )
          throw c.fail(
            'Unknown tax needs a blank amount; inclusive/exclusive need the supplied amount; exempt needs explicit zero. The bill amount must be the gross total.'
          );
        const id = c.randomUUID();
        await db.query(
          'INSERT INTO supplier_bills(id,company_id,supplier_id,purchase_id,reference,amount_paise,tax_mode,tax_paise,due_date,evidence_reference) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [
            id,
            ctx.companyId,
            supplier.id,
            purchase?.id || null,
            c.plain(d.reference, 'supplier bill reference', 100, 1),
            String(amount),
            taxMode,
            tax === null ? null : String(tax),
            c.date(d.dueDate),
            c.plain(d.evidenceReference, 'actual supplier bill reference', 200, 1)
          ]
        );
        await c.event(db, ctx, 'bills', id, 'recorded');
        return { id, message: 'Supplier payable recorded. No supplier payment has been posted.' };
      });
    })
  );
}
