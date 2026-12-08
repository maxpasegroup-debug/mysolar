import { Router } from 'express';
import { requireUser, csrf } from './auth/sessions.js';
import * as controller from './controllers/business/sales-tools.js';
export { csvRows } from './models/business/sales-tools.js';

export const salesTools=Router();
salesTools.use(requireUser);
salesTools.use((req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
salesTools.get('/quotations/templates',controller.getQuotationsTemplates);
salesTools.get('/quotations/templates/:id',controller.getQuotationsTemplatesById);
salesTools.post('/quotations/:id/template',controller.postQuotationsByIdTemplate);
salesTools.get('/imports',controller.getImports);
salesTools.post('/imports/preview',controller.postImportsPreview);
salesTools.post('/imports/:id/confirm',controller.postImportsByIdConfirm);
salesTools.post('/imports/:id/rollback',controller.postImportsByIdRollback);
salesTools.get('/records/:kind/:id/print',controller.getRecordsByKindByIdPrint);
