import * as c from '../../operations/core.js';
import {
  invoiceBalance,
  orderFinance,
  projectCosts,
  companyFinance
} from '../../operations/finance-ledger.js';
import { confirm, metadata, positive, pastDate, ledgers } from '../../models/operations/finance-posting.js';

async function post(req, res, permission, operation, work) {
  res.status(201).json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, permission);
      return c.once(db, ctx, req.body.operationKey, operation, { ...req.body, actorId: ctx.userId }, () =>
        work(db, ctx, req.body)
      );
    })
  );
}

export async function getFinanceSummary(req, res) {
  const q = c.filter(req.query);
  res.json(await c.context(req, (db, ctx) => companyFinance(db, ctx, q.page)));
}

export async function postFinanceOrdersByIdAdvances(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'amount',
    'method',
    'externalReference',
    'postedOn',
    'reason',
    'confirmRecord'
  ]);
  await post(req, res, 'finance.manage', 'advance/' + req.params.id, async (db, ctx, d) => {
    confirm(d);
    const o = await c.relation(db, ctx, 'orders', c.v.uuid(req.params.id));
    if (!['confirmed', 'processing', 'partially_fulfilled', 'fulfilled'].includes(o.status))
      throw c.fail('Record advances only for confirmed orders.');
    const m = metadata(d),
      amount = positive(d.amount),
      f = await orderFinance(db, ctx.companyId, o.id);
    if (amount > BigInt(o.total_paise) - BigInt(f.collected) - BigInt(f.unapplied))
      throw c.fail(
        'This advance would exceed the remaining contract value after settlements and unapplied advances.'
      );
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO order_advances(id,company_id,order_id,amount_paise,method,external_reference,posted_on,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        ctx.companyId,
        o.id,
        String(amount),
        m.method,
        m.reference,
        await pastDate(db, d.postedOn),
        m.reason,
        ctx.userId
      ]
    );
    await c.event(db, ctx, 'orders', o.id, 'advance_recorded', m.reason, false, {
      id,
      amountPaise: String(amount)
    });
    return {
      id,
      message:
        'Actual advance recorded as unapplied customer money. No bank verification or transfer occurred.'
    };
  });
}

export async function postFinanceInvoicesByIdApplyAdvance(req, res) {
  c.v.body(req.body, ['operationKey', 'advanceId', 'amount', 'reason', 'confirmRecord']);
  await post(req, res, 'finance.manage', 'advance.apply/' + req.params.id, async (db, ctx, d) => {
    confirm(d);
    const i = await c.record(db, ctx, 'invoices', req.params.id, { lock: true }),
      a = (
        await db.query('SELECT * FROM advance_financial_balances WHERE id=$1 AND company_id=$2', [
          c.v.uuid(d.advanceId),
          ctx.companyId
        ])
      ).rows[0];
    if (!a || a.order_id !== i.order_id) throw c.badInput('Choose an advance from this invoice’s order.');
    const amount = positive(d.amount),
      b = await invoiceBalance(db, ctx.companyId, i.id);
    if (i.status !== 'issued' || amount > BigInt(a.available) || amount > BigInt(b.outstanding))
      throw c.fail('The application exceeds the available advance or issued invoice balance.');
    const id = c.randomUUID(),
      reason = c.plain(d.reason, 'allocation reason', 300, 10);
    await db.query(
      "INSERT INTO customer_collections(id,company_id,invoice_id,amount_paise,method,collected_on,reason,actor_id,advance_id) VALUES($1,$2,$3,$4,'advance',(now() AT TIME ZONE 'Asia/Kolkata')::date,$5,$6,$7)",
      [id, ctx.companyId, i.id, String(amount), reason, ctx.userId, a.id]
    );
    await c.event(db, ctx, 'invoices', i.id, 'advance_applied', reason, false, {
      id,
      advanceId: a.id,
      amountPaise: String(amount)
    });
    return { id, message: 'Existing advance applied to this invoice. No new cash receipt was recorded.' };
  });
}

export async function postFinanceInvoicesByIdCredits(req, res) {
  c.v.body(req.body, ['operationKey', 'reference', 'amount', 'postedOn', 'reason', 'confirmRecord']);
  await post(req, res, 'finance.manage', 'credit/' + req.params.id, async (db, ctx, d) => {
    confirm(d);
    const i = await c.record(db, ctx, 'invoices', req.params.id, { lock: true }),
      b = await invoiceBalance(db, ctx.companyId, i.id),
      amount = positive(d.amount);
    if (i.status !== 'issued' || amount > BigInt(b.net_invoiced))
      throw c.fail(
        'Credit notes require an issued invoice and cannot exceed its remaining uncredited value.'
      );
    const id = c.randomUUID(),
      reason = c.plain(d.reason, 'credit-note reason', 300, 10);
    await db.query(
      'INSERT INTO invoice_credit_notes(id,company_id,invoice_id,reference,amount_paise,posted_on,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        id,
        ctx.companyId,
        i.id,
        c.plain(d.reference, 'credit-note reference', 80, 1),
        String(amount),
        await pastDate(db, d.postedOn),
        reason,
        ctx.userId
      ]
    );
    await c.event(db, ctx, 'invoices', i.id, 'credit_note_recorded', reason, false, {
      id,
      amountPaise: String(amount)
    });
    return {
      id,
      message:
        'Operational credit note posted. The original invoice and contract are retained. This does not issue a refund or certify tax treatment.'
    };
  });
}

export async function postFinanceRefunds(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'invoiceId',
    'advanceId',
    'amount',
    'method',
    'externalReference',
    'postedOn',
    'reason',
    'confirmRecord'
  ]);
  await post(req, res, 'finance.reverse', 'refund', async (db, ctx, d) => {
    confirm(d);
    const invoice = c.optionalId(d.invoiceId),
      advance = c.optionalId(d.advanceId);
    if (Boolean(invoice) === Boolean(advance))
      throw c.badInput('Choose either an invoice credit or an unapplied advance.');
    const amount = positive(d.amount),
      m = metadata(d);
    let kind, id;
    if (invoice) {
      const row = await c.record(db, ctx, 'invoices', invoice, { lock: true }),
        b = await invoiceBalance(db, ctx.companyId, invoice);
      if (row.status !== 'issued' || amount > BigInt(b.customer_credit))
        throw c.fail(
          'Refund cannot exceed the recorded customer credit on this issued invoice. Post the appropriate credit note first.'
        );
      kind = 'invoices';
      id = invoice;
    } else {
      const a = (
        await db.query('SELECT * FROM advance_financial_balances WHERE company_id=$1 AND id=$2', [
          ctx.companyId,
          advance
        ])
      ).rows[0];
      if (!a) throw c.missing();
      if (amount > BigInt(a.available)) throw c.fail('Refund cannot exceed the unapplied advance.');
      kind = 'orders';
      id = a.order_id;
    }
    const entry = c.randomUUID();
    await db.query(
      'INSERT INTO customer_refunds(id,company_id,invoice_id,advance_id,amount_paise,method,external_reference,posted_on,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        entry,
        ctx.companyId,
        invoice,
        advance,
        String(amount),
        m.method,
        m.reference,
        await pastDate(db, d.postedOn),
        m.reason,
        ctx.userId
      ]
    );
    await c.event(db, ctx, kind, id, 'refund_recorded', m.reason, false, {
      id: entry,
      amountPaise: String(amount)
    });
    return {
      id: entry,
      message:
        'An actual refund was recorded. MY SOLAR did not initiate a payment or verify a bank transaction.'
    };
  });
}

export async function postFinanceProjectsByIdExpenses(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'category',
    'amount',
    'taxAmount',
    'externalReference',
    'evidenceReference',
    'postedOn',
    'reason',
    'confirmRecord'
  ]);
  await post(req, res, 'finance.manage', 'expense/' + req.params.id, async (db, ctx, d) => {
    confirm(d);
    const p = await c.relation(db, ctx, 'projects', c.v.uuid(req.params.id)),
      amount = positive(d.amount),
      tax = d.taxAmount === '' ? null : c.decimal(d.taxAmount, 2, 'recorded tax');
    if (tax !== null && tax > amount) throw c.badInput('Tax cannot exceed the gross expense.');
    const id = c.randomUUID(),
      reason = c.plain(d.reason, 'expense explanation', 300, 10);
    await db.query(
      'INSERT INTO project_expenses(id,company_id,project_id,category,amount_paise,tax_paise,external_reference,evidence_reference,posted_on,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        id,
        ctx.companyId,
        p.id,
        c.v.choice(
          d.category,
          ['labour', 'travel', 'materials', 'equipment', 'overhead', 'other'],
          'expense category'
        ),
        String(amount),
        tax === null ? null : String(tax),
        c.plain(d.externalReference, 'unique expense reference', 150, 1),
        c.plain(d.evidenceReference, 'supporting cost record', 200, 1),
        await pastDate(db, d.postedOn),
        reason,
        ctx.userId
      ]
    );
    await c.event(db, ctx, 'projects', p.id, 'expense_recorded', reason, false, {
      id,
      amountPaise: String(amount)
    });
    return {
      id,
      message:
        'Project cost recorded. Do not record a supplier bill again as a direct expense. Cost completeness must be reviewed again.'
    };
  });
}

export async function postFinanceBillsByIdPayments(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'amount',
    'method',
    'externalReference',
    'postedOn',
    'reason',
    'confirmRecord'
  ]);
  await post(req, res, 'finance.manage', 'supplier.payment/' + req.params.id, async (db, ctx, d) => {
    confirm(d);
    const b = (
      await db.query('SELECT * FROM supplier_bill_balances WHERE company_id=$1 AND id=$2', [
        ctx.companyId,
        c.v.uuid(req.params.id)
      ])
    ).rows[0];
    if (!b) throw c.missing();
    const amount = positive(d.amount),
      m = metadata(d);
    if (amount > BigInt(b.outstanding)) throw c.fail('Payment cannot exceed this bill’s outstanding amount.');
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO supplier_payments(id,company_id,bill_id,amount_paise,method,external_reference,posted_on,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        ctx.companyId,
        b.id,
        String(amount),
        m.method,
        m.reference,
        await pastDate(db, d.postedOn),
        m.reason,
        ctx.userId
      ]
    );
    await c.event(db, ctx, 'bills', b.id, 'supplier_payment_recorded', m.reason, false, {
      id,
      amountPaise: String(amount)
    });
    return { id, message: 'Actual supplier payment recorded. No money was sent or independently verified.' };
  });
}

export async function postFinanceBillsByIdProject(req, res) {
  c.v.body(
    req.body,
    ['operationKey', 'projectId', 'reason', 'previousProjectId'],
    ['operationKey', 'projectId', 'reason']
  );
  await post(req, res, 'finance.manage', 'bill.project/' + req.params.id, async (db, ctx, d) => {
    const b = await c.record(db, ctx, 'bills', req.params.id, { lock: true }),
      p = d.projectId ? await c.relation(db, ctx, 'projects', c.v.uuid(d.projectId)) : null;
    if (b.project_id) {
      c.permit(ctx, 'finance.reverse');
      if (d.previousProjectId !== b.project_id)
        throw c.fail('Review the previous project assignment before correcting this cost centre.');
    } else if (!p) throw c.badInput('Choose the project for this unassigned bill.');
    await db.query('UPDATE supplier_bills SET project_id=$1 WHERE id=$2 AND company_id=$3', [
      p?.id || null,
      b.id,
      ctx.companyId
    ]);
    await c.event(
      db,
      ctx,
      'bills',
      b.id,
      'project_cost_assigned',
      c.plain(d.reason, 'cost assignment reason', 300, 10),
      false,
      { previousProjectId: b.project_id, projectId: p?.id || null }
    );
    return {
      message: 'Supplier bill cost-centre assignment recorded with history. No supplier payment was recorded.'
    };
  });
}

export async function postFinanceProjectsByIdReviewCosts(req, res) {
  c.v.body(req.body, ['operationKey', 'fingerprint', 'reason', 'confirmRecord']);
  await post(req, res, 'finance.reverse', 'project.cost.review/' + req.params.id, async (db, ctx, d) => {
    confirm(d);
    const p = await projectCosts(db, ctx, c.v.uuid(req.params.id));
    if (!p.eligible || p.fingerprint !== d.fingerprint)
      throw c.fail(
        'Costs or commercial records changed, or required tax/billing information is incomplete. Review the current project financial details first.'
      );
    const reason = c.plain(d.reason, 'cost completeness attestation', 300, 10);
    await db.query(
      'INSERT INTO project_cost_reviews(project_id,company_id,fingerprint,reason,actor_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id) DO UPDATE SET fingerprint=$3,reason=$4,actor_id=$5,reviewed_at=now()',
      [req.params.id, ctx.companyId, p.fingerprint, reason, ctx.userId]
    );
    await c.event(db, ctx, 'projects', req.params.id, 'cost_completeness_reviewed', reason, false, {
      fingerprint: p.fingerprint,
      reviewedGrossPaise: p.gross,
      reviewedNetPaise: p.net
    });
    return {
      message:
        'Cost completeness attestation recorded. Margin is conditional on these unchanged source records.'
    };
  });
}

export async function postFinanceEntriesByKindByIdReverse(req, res) {
  c.v.body(req.body, ['operationKey', 'reason']);
  const kind = c.v.choice(req.params.kind, Object.keys(ledgers), 'ledger');
  await post(
    req,
    res,
    'finance.reverse',
    'finance.reverse/' + kind + '/' + req.params.id,
    async (db, ctx, d) => {
      const [table, field, recordKind] = ledgers[kind],
        row = (
          await db.query(`SELECT * FROM ${table} WHERE id=$1 AND company_id=$2 FOR UPDATE`, [
            c.v.uuid(req.params.id),
            ctx.companyId
          ])
        ).rows[0];
      if (!row || row.reverses_id) throw c.missing();
      if (
        (
          await db.query(`SELECT 1 FROM ${table} WHERE company_id=$1 AND reverses_id=$2`, [
            ctx.companyId,
            row.id
          ])
        ).rowCount
      )
        throw c.fail('This entry already has a reversal.');
      if (kind === 'advances') {
        const b = (
          await db.query('SELECT available FROM advance_financial_balances WHERE id=$1 AND company_id=$2', [
            row.id,
            ctx.companyId
          ])
        ).rows[0];
        if (BigInt(b.available) !== BigInt(row.amount_paise))
          throw c.fail(
            'Reverse advance applications or refund records first. A cash refund is a separate actual transaction.'
          );
      }
      if (kind === 'credits') {
        const i = await c.relation(db, ctx, 'invoices', row.invoice_id),
          o = await c.relation(db, ctx, 'orders', i.order_id),
          f = await orderFinance(db, ctx.companyId, o.id);
        if (o.status === 'cancelled' || BigInt(f.invoiced) + BigInt(row.amount_paise) > BigInt(o.total_paise))
          throw c.fail(
            'Reversing this credit would over-invoice the contract after subsequent invoicing. Resolve those invoices first.'
          );
      }
      const id = c.randomUUID(),
        reason = c.plain(d.reason, 'entry reversal reason', 300, 10),
        columns = Object.keys(row).filter((k) => !['id', 'created_at', 'reverses_id'].includes(k)),
        values = columns.map((k) =>
          k === 'amount_paise' || (k === 'tax_paise' && row[k] !== null)
            ? String(-BigInt(row[k]))
            : k === 'actor_id'
              ? ctx.userId
              : k === 'reason'
                ? reason
                : k === 'method'
                  ? 'reversal'
                  : k === 'external_reference'
                    ? ''
                    : k === 'reference'
                      ? 'REV-' + id
                      : k === 'posted_on'
                        ? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
                        : row[k]
        );
      columns.push('id', 'reverses_id');
      values.push(id, row.id);
      await db.query(
        `INSERT INTO ${table}(${columns.join(',')}) VALUES(${values.map((_, i) => '$' + (i + 1)).join(',')})`,
        values
      );
      let rk = recordKind,
        rid = row[field];
      if (kind === 'refunds') {
        rk = row.invoice_id ? 'invoices' : 'orders';
        rid =
          row.invoice_id ||
          (
            await db.query('SELECT order_id FROM order_advances WHERE id=$1 AND company_id=$2', [
              row.advance_id,
              ctx.companyId
            ])
          ).rows[0].order_id;
      }
      await c.event(db, ctx, rk, rid, kind + '_entry_reversed', reason, false, {
        id,
        reversesId: row.id,
        amountPaise: String(-BigInt(row.amount_paise))
      });
      return {
        id,
        message:
          'An equal correction was appended. The original entry remains traceable. This is not a money transfer or cash refund.'
      };
    }
  );
}
