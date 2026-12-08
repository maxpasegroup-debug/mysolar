import { Router } from 'express';
import { requireUser, csrf } from './auth/sessions.js';
import * as controller from './controllers/business/service-contracts.js';

export const serviceContracts=Router();
serviceContracts.use(["/companies/current/service-contracts","/customer/service-contracts"],requireUser,(req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
serviceContracts.get('/companies/current/service-contracts',controller.getCompaniesCurrentServiceContracts);
serviceContracts.post('/companies/current/service-contracts',controller.postCompaniesCurrentServiceContracts);
serviceContracts.post('/companies/current/service-contracts/:id/visit',controller.postCompaniesCurrentServiceContractsByIdVisit);
serviceContracts.post('/companies/current/service-contracts/:id/update',controller.postCompaniesCurrentServiceContractsByIdUpdate);
serviceContracts.get('/customer/service-contracts',controller.getCustomerServiceContracts);
