import { audit } from '../../db/pool.js';
import * as c from '../../operations/core.js';
import { ledgers, csvCell } from '../../models/operations/finance-export.js';

export async function getFinanceExport(req, res) {
  c.v.body(req.query, ['ledger', 'page'], ['ledger']);
  const ledger = c.v.choice(req.query.ledger, Object.keys(ledgers), 'ledger'),
    page = Number(req.query.page || 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
    throw c.badInput('Choose a valid export page.');
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'finance.read');
      const [table, columns] = ledgers[ledger],
        pageSize = 500;
      const rows = (
          await db.query(
            `SELECT ${columns.join(',')} FROM ${table} WHERE company_id=$1 ORDER BY created_at,id LIMIT $2 OFFSET $3`,
            [ctx.companyId, pageSize, (page - 1) * pageSize]
          )
        ).rows,
        total = (
          await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE company_id=$1`, [ctx.companyId])
        ).rows[0].n;
      const csv = [
        columns.map((x) => csvCell(x)).join(','),
        ...rows.map((r) =>
          columns
            .map((k) =>
              csvCell(
                r[k],
                k.endsWith('paise') ||
                  [
                    'credited',
                    'net_invoiced',
                    'settled',
                    'refunded',
                    'outstanding',
                    'available',
                    'paid'
                  ].includes(k)
              )
            )
            .join(',')
        )
      ].join('\r\n');
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'finance.exported',
        target: ctx.companyId,
        metadata: { ledger, page, rows: rows.length }
      });
      return {
        asOf: new Date().toISOString(),
        filename: 'mysolar-' + ledger + '-page-' + page + '.csv',
        csv,
        page,
        pageSize,
        total,
        hasMore: page * pageSize < total,
        notice:
          'INR paise. Paginated operational records only; not a statutory return, bank verification or complete export when more pages remain. Each page reflects current records; multiple pages are not one frozen snapshot. Reconcile source totals and have an accountant review tax treatment.'
      };
    })
  );
}
