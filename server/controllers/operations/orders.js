import { enforceCredit } from '../../operations/credit.js';
import { fulfilmentSummary } from '../../models/operations/fulfilment.js';
import { resolveQuotationSources } from '../../purchase/sources.js';
import { orderFinance } from '../../operations/finance-ledger.js';
import * as c from '../../operations/core.js';
import { items as quotationItems, receivedEnquiry, customerQuote } from '../../purchase/service.js';
import { quote as validateCommercial } from '../../purchase/validation.js';

export async function postOrders(req, res) {
  c.v.body(
    req.body,
    [
      'operationKey',
      'quotationId',
      'contactId',
      'commercial',
      'reference',
      'billingAddress',
      'serviceAddress',
      'expectedDate',
      'ownerId',
      'acceptanceMode'
    ],
    [
      'operationKey',
      'quotationId',
      'reference',
      'billingAddress',
      'serviceAddress',
      'expectedDate',
      'ownerId',
      'acceptanceMode'
    ]
  );
  const d = req.body;
  res.status(201).json(
    await c.context(req, (db, ctx) => {
      c.permit(ctx, 'orders.manage');
      return c.once(db, ctx, d.operationKey, 'order.create', d, async () => {
        let quote, contact, lineItems, source;
        if (d.quotationId) {
          if (d.commercial) throw c.badInput('Use either an issued quotation or agreed line items.');
          quote = (
            await db.query(
              "SELECT * FROM quotation_versions WHERE id=$1 AND company_id=$2 AND status='sent' AND valid_until>=(now() AT TIME ZONE 'Asia/Kolkata')::date FOR SHARE",
              [c.v.uuid(d.quotationId), ctx.companyId]
            )
          ).rows[0];
          if (!quote)
            throw c.fail('Choose a current issued quotation. Preference alone is not commercial acceptance.');
          if (quote.tax_mode === 'unknown' || quote.estimated)
            throw c.fail(
              'Issue a quotation with agreed tax treatment and fixed amounts before creating an order.'
            );
          if (
            (
              await db.query(
                "SELECT 1 FROM business_orders o JOIN quotation_versions q ON q.id=o.quotation_id WHERE o.company_id=$1 AND q.quotation_id=$2 AND o.status<>'cancelled' LIMIT 1",
                [ctx.companyId, quote.quotation_id]
              )
            ).rowCount
          )
            throw c.fail(
              'This quotation thread already has an open or fulfilled order. Use the existing order.'
            );
          if (quote.manual_contact_id) {
            contact = await c.relation(db, ctx, 'contacts', quote.manual_contact_id);
            if (d.acceptanceMode !== 'external')
              throw c.fail('Manual quotations require a documented external agreement.');
          } else {
            const enquiry = await receivedEnquiry(db, ctx, quote.enquiry_id, true);
            if (['cancelled', 'closed'].includes(enquiry.status))
              throw c.fail('This enquiry is closed or cancelled.');
            contact = await c.contactFromEnquiry(db, ctx, enquiry);
          }
          lineItems = await quotationItems(db, quote.id);
          source = 'issued_quotation';
        } else {
          contact = await c.relation(db, ctx, 'contacts', c.v.uuid(d.contactId));
          const today = (await db.query("SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS day"))
            .rows[0].day;
          const fields = [
            'taxMode',
            'items',
            'delivery',
            'installation',
            'chargesTaxRate',
            'included',
            'excluded',
            'warranty',
            'timeframe',
            'paymentTerms',
            'assumptions',
            'installationScope'
          ];
          c.v.body(d.commercial, fields);
          const agreed = validateCommercial({
            ...d.commercial,
            revision: 1,
            reference: d.reference,
            validUntil: today,
            estimated: false
          });
          if (agreed.taxMode === 'unknown')
            throw c.fail('Confirm the agreed tax treatment before creating a commercial order.');
          for (const item of agreed.items)
            if (
              item.productId &&
              !(await db.query('SELECT id FROM marketplace_products WHERE id=$1', [item.productId])).rowCount
            )
              throw c.fail(
                'A referenced catalogue definition is unavailable. Clear the catalogue link and preserve the agreed description.'
              );
          lineItems = (await resolveQuotationSources(db, ctx, agreed.items)).map((x) => ({
            product_id: x.productId,
            offer_id: x.offerId,
            offer_revision: x.offerRevision,
            product_snapshot: x.productSnapshot,
            offer_snapshot: x.offerSnapshot,
            description: x.description,
            brand: x.brand,
            model: x.model,
            specifications: x.specifications,
            quantity: x.quantity,
            unit: x.unit,
            unit_price_paise: x.unitPricePaise,
            discount_paise: x.discountPaise,
            tax_rate: x.taxRate,
            amounts: x.amounts
          }));
          const issuer = (
            await db.query(
              "SELECT coalesce(nullif(b.public_name,''),c.name) AS name,b.public_email,b.public_phone FROM companies c LEFT JOIN company_branding b ON b.company_id=c.id WHERE c.id=$1",
              [ctx.companyId]
            )
          ).rows[0];
          quote = {
            id: null,
            reference: d.reference,
            version: 1,
            tax_mode: agreed.taxMode,
            total_paise: agreed.totalPaise,
            totals: agreed.totals,
            delivery_paise: agreed.deliveryPaise,
            installation_paise: agreed.installationPaise,
            charges_tax_rate: agreed.chargesTaxRate,
            included: agreed.included,
            excluded: agreed.excluded,
            warranty: agreed.warranty,
            timeframe: agreed.timeframe,
            payment_terms: agreed.paymentTerms,
            assumptions: agreed.assumptions,
            installation_scope: agreed.installationScope,
            issuer_snapshot: issuer
          };
          source = 'agreed_line_items';
        }
        const owner = await c.employee(db, ctx, c.v.uuid(d.ownerId), ['orders.manage']),
          id = c.randomUUID();
        if (d.acceptanceMode === 'in_app' && !contact.user_id)
          throw c.fail(
            'This manual customer has no linked MY SOLAR account. Use a documented external agreement.'
          );
        const snapshot = customerQuote(quote);
        await db.query(
          'INSERT INTO business_orders(id,company_id,contact_id,quotation_id,reference,terms,total_paise,billing_address,service_address,expected_date,owner_id,acceptance_mode) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
          [
            id,
            ctx.companyId,
            contact.id,
            quote.id,
            c.plain(d.reference, 'order reference', 80, 1),
            { source, quote: snapshot, items: lineItems },
            quote.total_paise,
            c.plain(d.billingAddress, 'billing address', 500, 1),
            c.plain(d.serviceAddress, 'service address', 500, 1),
            c.optionalDate(d.expectedDate),
            owner,
            c.v.choice(d.acceptanceMode, ['in_app', 'external'], 'acceptance method')
          ]
        );
        for (let i = 0; i < lineItems.length; i++) {
          const line = lineItems[i];
          await db.query(
            'INSERT INTO business_order_items(id,order_id,company_id,position,product_id,description,quantity_milli,unit,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              c.randomUUID(),
              id,
              ctx.companyId,
              i,
              line.product_id,
              line.description,
              String(c.quantity(line.quantity)),
              line.unit,
              line
            ]
          );
        }
        await c.event(db, ctx, 'orders', id, 'drafted');
        return {
          id,
          message: 'Order draft saved with immutable commercial terms. No acceptance or payment is implied.'
        };
      });
    })
  );
}

export async function postOrdersByIdActions(req, res) {
  c.v.body(req.body, ['revision', 'action', 'reference', 'notes']);
  const d = req.body,
    action = c.v.choice(
      d.action,
      ['request_confirmation', 'confirm', 'processing', 'partially_fulfilled', 'fulfilled', 'cancel'],
      'order action'
    );
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, 'orders', req.params.id, { lock: true });
      c.permit(ctx, ['confirm', 'cancel'].includes(action) ? 'orders.confirm' : 'orders.manage');
      c.expect(row, d.revision);
      const reference = c.plain(d.reference, 'supporting reference', 200),
        notes = c.paragraph(d.notes);
      if (action === 'request_confirmation') {
        if (row.status !== 'draft') throw c.fail('Only a draft can request confirmation.');
        const contact = await c.relation(db, ctx, 'contacts', row.contact_id);
        if (row.acceptance_mode === 'in_app' && !contact.user_id)
          throw c.fail('In-app confirmation requires the linked registered customer.');
        await db.query(
          "UPDATE business_orders SET status='awaiting_confirmation',revision=revision+1 WHERE id=$1 AND company_id=$2",
          [row.id, ctx.companyId]
        );
        if (contact.user_id)
          await c.notify(
            db,
            ctx,
            'orders',
            row.id,
            row.acceptance_mode === 'in_app'
              ? 'An order awaits your explicit confirmation.'
              : 'An order awaits documented commercial confirmation. Contact the distributor to review the agreement.',
            { customer: contact.user_id }
          );
      } else if (action === 'confirm') {
        if (row.status !== 'awaiting_confirmation')
          throw c.fail('Request confirmation before accepting the commercial agreement.');
        if (row.acceptance_mode === 'in_app' && !row.customer_confirmed_at)
          throw c.fail('The customer must confirm these exact terms first.');
        if (row.acceptance_mode === 'external' && (!reference || notes.length < 10))
          throw c.fail(
            'Record the external customer agreement reference and explanatory notes. This is a staff-entered record, not independently verified consent.'
          );
        await enforceCredit(db, ctx, row);
        if (row.quotation_id) {
          const current = (
            await db.query(
              "SELECT 1 FROM quotation_versions WHERE id=$1 AND company_id=$2 AND status='sent' AND valid_until>=(now() AT TIME ZONE 'Asia/Kolkata')::date",
              [row.quotation_id, ctx.companyId]
            )
          ).rowCount;
          if (!current)
            throw c.fail(
              'The quotation expired, was withdrawn or was superseded. Obtain a new issued revision and create a new order draft.'
            );
        }
        await db.query(
          "UPDATE business_orders SET status='confirmed',agreement_reference=$1,agreement_notes=$2,confirmed_by=$3,confirmed_at=now(),revision=revision+1 WHERE id=$4 AND company_id=$5",
          [
            row.acceptance_mode === 'external' ? reference : 'MY SOLAR explicit customer confirmation',
            notes,
            ctx.userId,
            row.id,
            ctx.companyId
          ]
        );
      } else if (action === 'cancel') {
        if (['fulfilled', 'cancelled'].includes(row.status))
          throw c.fail('A fulfilled or cancelled order cannot be cancelled here.');
        if (notes.length < 10) throw c.fail('Record a cancellation reason.');
        if (
          (
            await db.query(
              "SELECT id FROM invoice_financial_balances WHERE company_id=$1 AND order_id=$2 AND status='issued' AND (net_invoiced<>0 OR settled<>0 OR customer_credit<>0)",
              [ctx.companyId, row.id]
            )
          ).rowCount
        )
          throw c.fail('Resolve the issued invoice before cancelling the order.');
        if (BigInt((await orderFinance(db, ctx.companyId, row.id)).unapplied) !== 0n)
          throw c.fail('Refund or correct unapplied advances before cancelling this order.');
        if (
          (
            await db.query(
              "SELECT id FROM installation_projects WHERE company_id=$1 AND order_id=$2 AND status<>'cancelled'",
              [ctx.companyId, row.id]
            )
          ).rowCount
        )
          throw c.fail('Cancel or resolve the associated project before cancelling the order.');
        if (
          (
            await db.query(
              "SELECT 1 FROM service_contracts WHERE company_id=$1 AND order_id=$2 AND status='active' LIMIT 1",
              [ctx.companyId, row.id]
            )
          ).rowCount
        )
          throw c.fail('Resolve or cancel active maintenance commitments before cancelling this order.');
        const reservations = (
          await db.query(
            'SELECT * FROM inventory_reservations WHERE company_id=$1 AND order_id=$2 AND remaining_milli>0 FOR UPDATE',
            [ctx.companyId, row.id]
          )
        ).rows;
        if (
          (
            await db.query(
              'SELECT 1 FROM inventory_reservations WHERE company_id=$1 AND order_id=$2 AND consumed_milli>0 LIMIT 1',
              [ctx.companyId, row.id]
            )
          ).rowCount
        )
          throw c.fail(
            'Consumed stock needs a separately authorized physical return/adjustment. This order cannot be cancelled through this action.'
          );
        for (const r of reservations) {
          await c.movement(db, ctx, {
            itemId: r.item_id,
            key: c.randomUUID(),
            reserved: -BigInt(r.remaining_milli),
            kind: 'release',
            reason: 'Order cancellation: ' + notes,
            reservationId: r.id
          });
          await db.query(
            'UPDATE inventory_reservations SET remaining_milli=0 WHERE id=$1 AND company_id=$2',
            [r.id, ctx.companyId]
          );
        }
        await db.query(
          "UPDATE business_orders SET status='cancelled',revision=revision+1 WHERE id=$1 AND company_id=$2",
          [row.id, ctx.companyId]
        );
      } else {
        const transitions = {
          confirmed: ['processing'],
          processing: ['partially_fulfilled', 'fulfilled'],
          partially_fulfilled: ['fulfilled']
        };
        if (!transitions[row.status]?.includes(action)) throw c.fail('This order cannot move to that stage.');
        if (['partially_fulfilled', 'fulfilled'].includes(action) && !reference)
          throw c.fail('Record a delivery or fulfilment reference.');
        if (['partially_fulfilled', 'fulfilled'].includes(action) && row.fulfilment_tracking_required) {
          const lines = await fulfilmentSummary(db, ctx.companyId, row.id);
          if (
            !lines.some((x) => BigInt(x.delivered_milli) > 0n) ||
            (action === 'fulfilled' &&
              lines.some((x) => BigInt(x.delivered_milli) !== BigInt(x.quantity_milli)))
          )
            throw c.fail(
              'Record actual quantities for each order line before claiming this fulfilment stage.'
            );
        }
        if (
          action === 'fulfilled' &&
          (
            await db.query(
              'SELECT 1 FROM inventory_reservations WHERE company_id=$1 AND order_id=$2 AND remaining_milli>0 LIMIT 1',
              [ctx.companyId, row.id]
            )
          ).rowCount
        )
          throw c.fail('Consume or release outstanding reserved stock before recording full fulfilment.');
        await db.query(
          'UPDATE business_orders SET status=$1,fulfilment_reference=$2,revision=revision+1 WHERE id=$3 AND company_id=$4',
          [action, reference, row.id, ctx.companyId]
        );
      }
      await c.event(db, ctx, 'orders', row.id, action, notes, true);
      const contact = await c.relation(db, ctx, 'contacts', row.contact_id);
      if (contact.user_id && action !== 'request_confirmation')
        await c.notify(db, ctx, 'orders', row.id, 'Order updated: ' + action.replaceAll('_', ' ') + '.', {
          customer: contact.user_id
        });
      return { message: 'Order action recorded. Payment and stock consumption remain separate records.' };
    })
  );
}
