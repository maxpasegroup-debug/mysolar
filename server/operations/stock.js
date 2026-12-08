import * as c from './core.js';
import * as controller from '../controllers/operations/stock.js';

export const warehouse=c.router();
warehouse.post('/inventory/:id/threshold',controller.postInventoryByIdThreshold);
warehouse.post('/inventory',controller.postInventory);
warehouse.post('/inventory/:id/adjust',controller.postInventoryByIdAdjust);
warehouse.post('/inventory/:id/reserve',controller.postInventoryByIdReserve);
warehouse.post('/reservations/:id/actions',controller.postReservationsByIdActions);
warehouse.post('/suppliers',controller.postSuppliers);
warehouse.post('/purchases',controller.postPurchases);
warehouse.post('/purchases/:id/actions',controller.postPurchasesByIdActions);
warehouse.post('/purchases/:id/receive',controller.postPurchasesByIdReceive);
