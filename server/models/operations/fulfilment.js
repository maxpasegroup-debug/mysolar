export async function fulfilmentSummary(db, company, order) {
  return (
    await db.query(
      `SELECT i.id,i.description,i.unit,i.quantity_milli,
 coalesce(sum(CASE WHEN e.kind='delivered' THEN e.quantity_milli ELSE -e.quantity_milli END),0)::text AS delivered_milli
 FROM business_order_items i LEFT JOIN order_fulfilment_entries e ON e.order_item_id=i.id AND e.company_id=i.company_id
 WHERE i.company_id=$1 AND i.order_id=$2 GROUP BY i.id ORDER BY i.position`,
      [company, order]
    )
  ).rows;
}
