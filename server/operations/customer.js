import * as c from './core.js';
import * as controller from '../controllers/operations/customer.js';
export { ownRecord } from '../models/operations/customer.js';

export const customerOperations=c.router();
customerOperations.get('/list/:kind',controller.getListByKind);
customerOperations.get('/record/:kind/:id',controller.getRecordByKindById);
customerOperations.post('/orders/:id/confirm',controller.postOrdersByIdConfirm);
customerOperations.post('/orders/:id/service',controller.postOrdersByIdService);
customerOperations.post('/service/:id/respond',controller.postServiceByIdRespond);
customerOperations.post('/service/:id/reopen',controller.postServiceByIdReopen);
customerOperations.post('/projects/:id/service',controller.postProjectsByIdService);
