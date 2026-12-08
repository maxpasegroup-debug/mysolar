import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/marketplace/company.js';

export const listings=Router();
listings.use(requireUser);
listings.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
listings.get('/offer-template',controller.getOfferTemplate);
listings.get('/offers',controller.getOffers);
listings.get('/offers/:id',controller.getOffersById);
listings.post('/offers',controller.postOffers);
listings.put('/offers/:id',controller.putOffersById);
listings.post('/offers/:id/actions',controller.postOffersByIdActions);
listings.get('/service-areas',controller.getServiceAreas);
listings.put('/service-areas',controller.putServiceAreas);
