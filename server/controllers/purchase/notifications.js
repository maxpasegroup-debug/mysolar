import { companyNotificationScope } from '../../purchase/notification-scope.js';
import { withCompany } from '../../tenancy/context.js';
import { Bindings, paged } from '../../marketplace/service.js';
import * as v from '../../validation.js';
import { filters } from '../../purchase/validation.js';
import { withCustomer, notFound, active } from '../../purchase/service.js';

export function notificationControllers(company) {
  const context = (req, work) =>
    company
      ? withCompany(req, 'workspace.read', (db, ctx) => {
          active(ctx);
          return work(db, ctx.userId, ctx.companyId, ctx);
        })
      : withCustomer(req, 'customer.enquiries.own', (db, user) => work(db, user.id, null));
  return {
    getNotifications: async (req, res) => {
      const q = filters(req.query);
      res.json(
        await context(req, async (db, user, companyId, ctx) => {
          const b = new Bindings();
          const owner = b.add(user),
            tenant = b.add(companyId);
          const where = `n.user_id=${owner} AND n.company_id IS NOT DISTINCT FROM ${tenant}::uuid${company ? ' AND ' + companyNotificationScope(ctx, tenant, b) : ''}`;
          return {
            ...(await paged(
              db,
              'n.id,n.enquiry_id,n.version_id,n.message,n.read_at,n.created_at',
              'FROM workflow_notifications n',
              where,
              b,
              q.page,
              'n.created_at DESC,n.id'
            )),
            unread: (
              await db.query(
                `SELECT count(*)::int AS count FROM workflow_notifications n WHERE ${where} AND n.read_at IS NULL`,
                b.values
              )
            ).rows[0].count
          };
        })
      );
    },

    postNotificationsIdRead: async (req, res) => {
      const id = v.uuid(req.params.id);
      v.body(req.body, []);
      res.json(
        await context(req, async (db, user, companyId, ctx) => {
          const b = new Bindings();
          [id,user,companyId].forEach(value=>b.add(value));
          const result = await db.query(
            `UPDATE workflow_notifications n SET read_at=coalesce(n.read_at,now()) WHERE n.id=$1 AND n.user_id=$2 AND n.company_id IS NOT DISTINCT FROM $3::uuid${company ? ' AND ' + companyNotificationScope(ctx, '$3', b) : ''} RETURNING n.id`,
            b.values
          );
          if (!result.rowCount) throw notFound();
          return { message: 'Notification marked as read.' };
        })
      );
    }
  };
}
