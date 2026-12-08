import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/domains/index.js';

function router(){const r=Router();r.use(requireUser);r.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));return r;}
export const companyDomains=router(),platformDomains=router();
companyDomains.get('/',controller.getCompanyDomains);
companyDomains.get('/:id',controller.getById);
companyDomains.post('/',controller.postCompanyDomains);
companyDomains.post('/:id/actions',controller.postByIdActions);
platformDomains.get('/',controller.getPlatformDomains);
platformDomains.get('/:id',controller.getPlatformDomainsById);
platformDomains.post('/:id/actions',controller.postPlatformDomainsByIdActions);
companyDomains.post('/:id/verify',controller.postByIdVerify);
platformDomains.post('/:id/verify',controller.postPlatformDomainsByIdVerify);
