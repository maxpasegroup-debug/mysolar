import { companyNotificationScope } from '../../purchase/notification-scope.js';
import * as c from '../../operations/core.js';
import { withCustomer } from '../../purchase/service.js';
import { permissionsFor } from '../../permissions.js';
import { ownRecord } from '../../operations/customer.js';

export function notificationControllers(customer) {
  const context = (req, work) =>
    customer
      ? withCustomer(req, 'customer.profile', async (db, user) =>
          work(db, { userId: user.id, companyId: null, permissions: await permissionsFor(db, 'customer') })
        )
      : c.context(req, work);
  return {
    getNotifications: async (req, res) => {
      const q = c.filter(req.query);
      res.json(
        await context(req, async (db, ctx) => {
          const b = new c.Bindings(),
            where = [
              `n.user_id=${b.add(ctx.userId)}`,
              `n.company_id IS NOT DISTINCT FROM ${b.add(ctx.companyId)}::uuid`
            ],
            visible = [];
          for (const kind of Object.keys(c.definitions)) {
            if (customer && !['orders', 'projects', 'invoices', 'service'].includes(kind)) continue;
            if (
              customer &&
              !c.has(ctx, kind === 'projects' ? 'customer.installation.own' : 'customer.orders.own')
            )
              continue;
            if (!customer) {
              try {
                c.readPermission(ctx, kind);
              } catch {
                continue;
              }
            }
            const conditions = customer ? [`x.user_id=${b.add(ctx.userId)}`] : c.scope(ctx, kind, b);
            conditions.push('r.id=n.record_id');
            if (customer && ['orders', 'invoices'].includes(kind)) conditions.push("r.status<>'draft'");
            visible.push(
              `(n.record_type=${b.add(kind)} AND EXISTS(SELECT 1 FROM ${c.definitions[kind][0]} r ${customer ? 'JOIN company_contacts x ON x.id=r.contact_id AND x.company_id=r.company_id' : ''} WHERE ${conditions.join(' AND ')}))`
            );
          }
          const ops = `SELECT n.id,'operations' AS source,n.record_type,n.record_id,NULL::uuid AS enquiry_id,NULL::uuid AS version_id,n.message,n.read_at,n.created_at FROM operations_notifications n WHERE ${where.join(' AND ')} AND (${visible.join(' OR ') || 'false'})`;
          const workflowUser = b.add(ctx.userId),
            workflowCompany = b.add(ctx.companyId),
            workflowVisibility = customer
              ? `${!c.has(ctx, 'customer.quotations.own') ? 'n.version_id IS NULL' : 'true'} AND ${c.has(ctx, 'customer.enquiries.own') ? 'true' : 'false'}`
              : companyNotificationScope(ctx, workflowCompany,b);
          const old = `SELECT n.id,'workflow' AS source,'enquiries' AS record_type,n.enquiry_id AS record_id,n.enquiry_id,n.version_id,n.message,n.read_at,n.created_at FROM workflow_notifications n WHERE n.user_id=${workflowUser} AND n.company_id IS NOT DISTINCT FROM ${workflowCompany}::uuid AND ${workflowVisibility}`;
          const from = `FROM (${ops} UNION ALL ${old}) feed`;
          const result = await c.paged(db, 'feed.*', from, 'true', b, q.page, 'feed.created_at DESC,feed.id');
          const unread = (
            await db.query(`SELECT count(*)::int AS count ${from} WHERE feed.read_at IS NULL`, b.values)
          ).rows[0].count;
          return { ...result, unread };
        })
      );
    },

    postNotificationsSourceIdRead: async (req, res) => {
      c.v.body(req.body, []);
      const source = c.v.choice(req.params.source, ['workflow', 'operations'], 'notification source'),
        id = c.v.uuid(req.params.id);
      res.json(
        await context(req, async (db, ctx) => {
          const table = source === 'workflow' ? 'workflow_notifications' : 'operations_notifications';
          const row = (
            await db.query(
              `SELECT * FROM ${table} WHERE id=$1 AND user_id=$2 AND company_id IS NOT DISTINCT FROM $3::uuid`,
              [id, ctx.userId, ctx.companyId]
            )
          ).rows[0];
          if (!row) throw c.missing();
          const notificationParams=new c.Bindings();
          [id,ctx.userId,ctx.companyId].forEach(value=>notificationParams.add(value));
          if (
            source === 'workflow' &&
            !customer &&
            !(
              await db.query(
                `SELECT 1 FROM workflow_notifications n WHERE n.id=$1 AND n.user_id=$2 AND n.company_id=$3 AND ${companyNotificationScope(ctx, '$3', notificationParams)}`,
                notificationParams.values
              )
            ).rowCount
          )
            throw c.missing();
          if (source === 'operations') {
            if (customer) {
              if (
                !c.has(
                  ctx,
                  row.record_type === 'projects' ? 'customer.installation.own' : 'customer.orders.own'
                )
              )
                throw c.missing();
              await ownRecord(db, { id: ctx.userId }, row.record_type, row.record_id);
            } else await c.record(db, ctx, row.record_type, row.record_id);
          } else if (
            customer &&
            (!c.has(ctx, 'customer.enquiries.own') ||
              (row.version_id && !c.has(ctx, 'customer.quotations.own')))
          )
            throw c.missing();
          await db.query(
            `UPDATE ${table} SET read_at=coalesce(read_at,now()) WHERE id=$1 AND user_id=$2 AND company_id IS NOT DISTINCT FROM $3::uuid`,
            [id, ctx.userId, ctx.companyId]
          );
          return { message: 'Notification marked as read.' };
        })
      );
    }
  };
}
