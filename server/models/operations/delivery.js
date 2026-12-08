import * as c from '../../operations/core.js';

export async function createService(db, ctx, d) {
  if (ctx.lifecycle !== 'active') throw c.fail('Activate your company before using business operations.');
  c.permit(ctx, 'service.manage');
  return c.once(db, ctx, d.operationKey, 'service.create', d, async () => {
    const customer = await c.relation(db, ctx, 'contacts', c.v.uuid(d.contactId)),
      order = await c.relation(db, ctx, 'orders', c.optionalId(d.orderId)),
      project = await c.relation(db, ctx, 'projects', c.optionalId(d.projectId));
    if (
      (order && order.contact_id !== customer.id) ||
      (project && project.contact_id !== customer.id) ||
      (project?.order_id && order && project.order_id !== order.id)
    )
      throw c.fail('The selected customer, order and project must be related.');
    const productId = c.optionalId(d.productId);
    if (productId && !(await db.query('SELECT id FROM catalogue_products WHERE id=$1', [productId])).rowCount)
      throw c.missing();
    const warrantyTerms = c.paragraph(d.warrantyTerms),
      warrantyReference = c.plain(d.warrantyReference, 'warranty evidence reference', 200);
    if (warrantyTerms && !warrantyReference)
      throw c.fail('Warranty terms require a supporting record reference. Leave them blank if unconfirmed.');
    const assignee = await c.employee(db, ctx, c.optionalId(d.assigneeId), [
        'service.manage',
        'service.assigned'
      ]),
      id = c.randomUUID();
    await db.query(
      'INSERT INTO service_requests(id,company_id,contact_id,order_id,project_id,product_id,reference,issue,priority,assignee_id,follow_up,warranty_terms,warranty_reference) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
      [
        id,
        ctx.companyId,
        customer.id,
        order?.id || null,
        project?.id || null,
        productId,
        c.plain(d.reference, 'service reference', 80, 1),
        c.paragraph(d.issue),
        c.priority(d.priority),
        assignee,
        c.optionalDate(d.followUp),
        warrantyTerms,
        warrantyReference
      ]
    );
    if (!c.paragraph(d.issue)) throw c.badInput('Describe the reported issue.');
    await c.event(db, ctx, 'service', id, 'received');
    await c.notify(db, ctx, 'service', id, 'A service request was assigned.', { assignee });
    if (customer.user_id)
      await c.notify(db, ctx, 'service', id, 'Your service request was recorded.', {
        customer: customer.user_id
      });
    return {
      id,
      message: 'Service request recorded. Warranty eligibility and response times have not been assumed.'
    };
  });
}
