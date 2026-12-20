// The dashboard and paginated lists use the same conditions on the scoped record (r).
const today = "(now() AT TIME ZONE 'Asia/Kolkata')::date";
const openTask = "r.status NOT IN ('completed','cancelled')";
const outstandingInvoice = "r.status='issued' AND (SELECT outstanding FROM invoice_financial_balances f WHERE f.company_id=r.company_id AND f.id=r.id)>0";
const overdueInvoice = outstandingInvoice + ' AND r.due_date<' + today;

export const workListViews = {
  orders: { pending: "r.status IN ('confirmed','processing','partially_fulfilled')" },
  leads: { attention: `r.stage NOT IN ('won','lost') AND r.follow_up<=${today}` },
  funding: { attention: `r.status NOT IN ('closed','withdrawn') AND r.follow_up<=${today}` },
  tasks: {
    attention: `${openTask} AND (r.status='blocked' OR r.due_date<=${today})`,
    overdue: `${openTask} AND r.due_date<${today}`
  },
  projects: { attention: `r.status IN ('pending','active','on_hold') AND (r.status='on_hold' OR r.scheduled_date<${today})` },
  service: { attention: "r.status<>'closed'" },
  inventory: {
    low: `EXISTS (SELECT 1 FROM inventory_movements x WHERE x.company_id=r.company_id AND x.item_id=r.id)
      AND r.threshold_milli >= (SELECT coalesce(sum(m.on_hand_delta-m.reserved_delta),0)
        FROM inventory_movements m WHERE m.company_id=r.company_id AND m.item_id=r.id)`
  },
  invoices: { outstanding: outstandingInvoice, overdue: overdueInvoice }
};

// Both the role-scoped list API and owner chat use the same business day.
const scheduleColumns = {
  tasks:'due_date', invoices:'due_date', bills:'due_date', projects:'scheduled_date',
  leads:'follow_up', service:'follow_up', funding:'follow_up', orders:'expected_date', purchases:'expected_date'
};
for (const [kind,column] of Object.entries(scheduleColumns)) {
  workListViews[kind] = {
    ...workListViews[kind],
    today: `r.${column}=${today}`,
    tomorrow: `r.${column}=${today}+1`
  };
}
