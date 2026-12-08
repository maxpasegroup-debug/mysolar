import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/platform/index.js';
export { withPlatform } from '../controllers/platform/index.js';

export const platform=Router();
platform.use(requireUser);
platform.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
platform.get('/companies',controller.getCompanies);
platform.get('/companies/:id',controller.getCompaniesById);
platform.post('/companies/:id/actions',controller.postCompaniesByIdActions);
platform.get('/settings',controller.getSettings);
platform.patch('/settings',controller.patchSettings);
