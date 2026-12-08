import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import { notificationControllers } from '../controllers/purchase/notifications.js';

function router(company){const r=Router();
 const handlers = notificationControllers(company);
 r.use(requireUser);
 r.get('/notifications',handlers.getNotifications);
 r.post('/notifications/:id/read',csrf,handlers.postNotificationsIdRead);return r;}
export const customerNotifications=router(false),companyNotifications=router(true);
