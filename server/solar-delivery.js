import { Router } from 'express';
import { requireUser, csrf } from './auth/sessions.js';
import * as controller from './controllers/business/solar-delivery.js';

export const solarDelivery=Router();
solarDelivery.use(["/companies/current/equipment","/customer/equipment","/companies/current/projects","/customer/handover"],requireUser,(req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
solarDelivery.get('/companies/current/equipment',controller.getCompaniesCurrentEquipment);
solarDelivery.post('/companies/current/equipment',controller.postCompaniesCurrentEquipment);
solarDelivery.get('/customer/equipment',controller.getCustomerEquipment);
solarDelivery.get('/companies/current/projects/:id/surveys',controller.getCompaniesCurrentProjectsByIdSurveys);
solarDelivery.post('/companies/current/projects/:id/surveys',controller.postCompaniesCurrentProjectsByIdSurveys);
solarDelivery.get('/customer/handover/:id',controller.getCustomerHandoverById);
