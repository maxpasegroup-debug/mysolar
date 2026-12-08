import { Router } from 'express';
import { requireUser } from '../auth/sessions.js';
import * as controller from '../controllers/customer/experience.js';

export const customerExperience=Router();
customerExperience.use(requireUser);
customerExperience.get('/marketplace-context',controller.getMarketplaceContext);
customerExperience.get('/overview',controller.getOverview);
customerExperience.get('/documents/:kind/:id',controller.getDocumentsByKindById);
