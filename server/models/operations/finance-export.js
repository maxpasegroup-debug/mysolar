export const ledgers = {
  supplier_balances: [
    'supplier_bill_balances',
    ['id', 'supplier_id', 'reference', 'tax_mode', 'amount_paise', 'paid', 'outstanding']
  ],
  invoices: [
    '(SELECT b.*,i.reference,i.created_at,i.issue_date FROM invoice_financial_balances b JOIN customer_invoices i ON i.id=b.id AND i.company_id=b.company_id) AS invoice_export',
    [
      'id',
      'reference',
      'contact_id',
      'order_id',
      'status',
      'issue_date',
      'due_date',
      'total_paise',
      'credited',
      'net_invoiced',
      'settled',
      'refunded',
      'outstanding'
    ]
  ],
  advances: ['advance_financial_balances', ['id', 'order_id', 'amount_paise', 'available']],
  collections: [
    'customer_collections',
    ['id', 'invoice_id', 'amount_paise', 'method', 'external_reference', 'collected_on', 'created_at']
  ],
  credits: ['invoice_credit_notes', ['id', 'invoice_id', 'reference', 'amount_paise', 'posted_on', 'reason']],
  refunds: [
    'customer_refunds',
    ['id', 'invoice_id', 'advance_id', 'amount_paise', 'posted_on', 'external_reference', 'reason']
  ],
  expenses: [
    'project_expenses',
    ['id', 'project_id', 'category', 'amount_paise', 'tax_paise', 'posted_on', 'external_reference', 'reason']
  ],
  supplier_payments: [
    'supplier_payments',
    ['id', 'bill_id', 'amount_paise', 'posted_on', 'external_reference', 'reason']
  ]
};
export function csvCell(value, numeric = false) {
  const text =
    value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  const safe = /^[\s]*[=+@-]/.test(text) && !(numeric && /^-?\d+$/.test(text)) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
