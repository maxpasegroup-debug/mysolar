import { invoiceBalance } from '../../operations/finance-ledger.js';

export async function balance(db, ctx, id) {
  return String((await invoiceBalance(db, ctx.companyId, id)).settled);
}
