import { fulfilment } from './fulfilment.js';
import * as c from './core.js';
import * as controller from '../controllers/operations/orders.js';

export const orders=c.router();
orders.use(fulfilment);
orders.post('/orders',controller.postOrders);
orders.post('/orders/:id/actions',controller.postOrdersByIdActions);
