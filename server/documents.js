import { Router } from 'express';
import { requireUser, csrf } from './auth/sessions.js';
import * as controller from './controllers/business/documents.js';
export { decodeUpload } from './models/business/documents.js';

export const documents=Router();
documents.use(["/companies/current/files","/customer/files"],requireUser,(req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
documents.get('/companies/current/files',controller.getCompaniesCurrentFiles);
documents.post('/companies/current/files',controller.postCompaniesCurrentFiles);
documents.get('/companies/current/files/:id',controller.getCompaniesCurrentFilesById);
documents.get('/customer/files/:id',controller.getCustomerFilesById);
documents.get('/customer/files',controller.getCustomerFiles);
documents.delete('/companies/current/files/:id',controller.deleteCompaniesCurrentFilesById);
