import { policy, requireFeature } from '../../commercial/policy.js';
import { audit } from '../../db/pool.js';
import * as c from '../../operations/core.js';

export async function postContactsByIdCredit(req, res) {
  c.v.body(req.body, ['revision', 'limit', 'status', 'reason']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'finance.manage');
      requireFeature(await policy(db, ctx.companyId), 'finance');
      const row = await c.record(db, ctx, 'contacts', req.params.id, { lock: true });
      c.expect(row, d.revision);
      const limit = d.limit === '' ? null : String(c.decimal(d.limit, 2, 'credit limit', 100000000000n)),
        hold = c.v.choice(d.status, ['open', 'hold'], 'credit status') === 'hold',
        reason = c.plain(d.reason, 'credit review reason', 300, 10);
      await db.query(
        'UPDATE company_contacts SET credit_hold=$1,credit_limit_paise=$2,revision=revision+1 WHERE id=$3 AND company_id=$4',
        [hold, limit, row.id, ctx.companyId]
      );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: 'customer.credit_terms_reviewed',
        target: row.id,
        metadata: {
          reason,
          previous: { hold: row.credit_hold, limit: row.credit_limit_paise },
          next: { hold, limit }
        }
      });
      return { message: 'Credit controls recorded. No contract, invoice, receipt or bank balance changed.' };
    })
  );
}
