import { Router } from 'express';
import { requireUser } from '../auth/sessions.js';
import * as controller from '../controllers/customer/records.js';

export const customerRecords=Router();
customerRecords.use(requireUser);
customerRecords.get('/journeys/:id',controller.getJourneysById);
customerRecords.get('/exports/:kind/:id',controller.getExportsByKindById);
