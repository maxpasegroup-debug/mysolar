import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/tenancy/index.js';
export { platformAudit } from '../controllers/tenancy/index.js';

export const companies=Router();
companies.use(requireUser);
companies.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
companies.get('/setup-options',controller.getSetupOptions);
companies.post('/',controller.postCompanies);
companies.post('/select',controller.postSelect);
companies.get('/current',controller.getCurrent);
companies.patch('/current',controller.patchCurrent);
companies.get('/current/members',controller.getCurrentMembers);
companies.post('/current/members',controller.postCurrentMembers);
companies.patch('/current/members/:membershipId',controller.patchCurrentMembersByMembershipId);
companies.get('/current/audit',controller.getCurrentAudit);
companies.get('/current/modules/:module',controller.getCurrentModulesByModule);
