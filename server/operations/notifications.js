import * as c from './core.js';
import { notificationControllers } from '../controllers/operations/notifications.js';

export function notificationRoutes(customer=false){const router=c.router();
 const handlers = notificationControllers(customer);

 router.get('/notifications',handlers.getNotifications);
 router.post('/notifications/:source/:id/read',handlers.postNotificationsSourceIdRead);return router;}
