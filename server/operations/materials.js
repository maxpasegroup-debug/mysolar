import * as c from './core.js';
import * as controller from '../controllers/operations/materials.js';

export const materials=c.router();
materials.get('/stock/locations',controller.getStockLocations);
materials.post('/stock/locations',controller.postStockLocations);
materials.post('/stock/transfer',controller.postStockTransfer);
materials.post('/projects/:id/materials',controller.postProjectsByIdMaterials);
materials.post('/stock/projects/:id/reserve',controller.postStockProjectsByIdReserve);
materials.post('/stock/reservations/:id/actions',controller.postStockReservationsByIdActions);
materials.post('/stock/projects/:id/return',controller.postStockProjectsByIdReturn);
materials.post('/stock/supplier-return',controller.postStockSupplierReturn);
