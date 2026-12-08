export const kinds = ['quotations', 'orders', 'projects', 'invoices', 'service'];
export const permission = (kind) =>
  kind === 'quotations'
    ? 'customer.quotations.own'
    : kind === 'projects'
      ? 'customer.installation.own'
      : 'customer.orders.own';
