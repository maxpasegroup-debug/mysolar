import * as c from './core.js';
import * as controller from '../controllers/operations/read.js';
export { businessOverview, priorityWork } from '../models/operations/read.js';

export const operations=c.router();
operations.get('/list/:kind',controller.getListByKind);
operations.get('/options',controller.getOptions);
operations.get('/record/:kind/:id',controller.getRecordByKindById);
operations.post('/record/:kind/:id/notes',controller.postRecordByKindByIdNotes);
operations.post('/record/:kind/:id/documents',controller.postRecordByKindByIdDocuments);
operations.get('/dashboard',controller.getDashboard);
