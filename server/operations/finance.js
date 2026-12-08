import * as c from './core.js';
import * as controller from '../controllers/operations/finance.js';
export { balance } from '../models/operations/finance.js';

export const finance=c.router();
finance.post('/invoices/:id/due-date',controller.postInvoicesByIdDueDate);
finance.post('/invoices',controller.postInvoices);
finance.post('/invoices/:id/actions',controller.postInvoicesByIdActions);
finance.post('/invoices/:id/collections',controller.postInvoicesByIdCollections);
finance.post('/collections/:id/reverse',controller.postCollectionsByIdReverse);
finance.post('/bills',controller.postBills);
