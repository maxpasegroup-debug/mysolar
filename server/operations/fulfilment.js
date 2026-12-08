import * as c from './core.js';
import * as controller from '../controllers/operations/fulfilment.js';
export { fulfilmentSummary } from '../models/operations/fulfilment.js';

export const fulfilment=c.router();
fulfilment.post('/orders/:id/fulfilment',controller.postOrdersByIdFulfilment);
