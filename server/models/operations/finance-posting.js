import * as c from '../../operations/core.js';

export const positive = (value) => {
  const n = c.decimal(value, 2, 'amount');
  if (n <= 0n) throw c.badInput('Record a positive amount.');
  return n;
};
export async function pastDate(db, value) {
  const day = c.date(value);
  if (!(await db.query("SELECT 1 WHERE $1::date<=(now() AT TIME ZONE 'Asia/Kolkata')::date", [day])).rowCount)
    throw c.badInput('Do not record a future transaction as posted.');
  return day;
}
export const confirm = (d) => {
  if (d.confirmRecord !== true)
    throw c.badInput('Confirm that this is an actual record. This does not send or receive money.');
};
export const metadata = (d) => ({
  method: c.v.choice(d.method, ['cash', 'bank_transfer', 'cheque', 'other'], 'recorded payment method'),
  reference: c.plain(d.externalReference, 'transaction reference', 150, 1),
  reason: c.plain(d.reason, 'supporting transaction record', 300, 10)
});
export const ledgers = {
  advances: ['order_advances', 'order_id', 'orders'],
  credits: ['invoice_credit_notes', 'invoice_id', 'invoices'],
  refunds: ['customer_refunds', null, null],
  expenses: ['project_expenses', 'project_id', 'projects'],
  payments: ['supplier_payments', 'bill_id', 'bills']
};
