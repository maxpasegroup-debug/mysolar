import { growth } from './growth.js';
import { credit } from './credit.js';
import * as c from './core.js';
import * as controller from '../controllers/operations/crm.js';
export { duplicateContacts, createContact } from '../models/operations/crm.js';
export { createLead } from '../controllers/operations/crm.js';

export const crm=c.router();
crm.use(credit);
crm.use(growth);
crm.get('/contacts/duplicates',controller.getContactsDuplicates);
crm.post('/leads/:id/qualification',controller.postLeadsByIdQualification);
crm.post('/contacts/:id/update',controller.postContactsByIdUpdate);
crm.delete('/contacts/:id',controller.deleteUnusedContact);
crm.post('/contacts',controller.postContacts);
crm.post('/contacts/:id/link',controller.postContactsByIdLink);
crm.post('/leads',controller.postLeads);
crm.post('/leads/:id/update',controller.postLeadsByIdUpdate);
