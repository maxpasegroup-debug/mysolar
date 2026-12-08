import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/customer/index.js';

export const customer=Router();
customer.use(requireUser);
customer.get('/profile',controller.getProfile);
customer.patch('/profile',csrf,controller.patchProfile);
customer.get('/modules/:module',controller.getModulesByModule);
