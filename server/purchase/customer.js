import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/purchase/customer.js';

export const purchaseCustomer=Router();
purchaseCustomer.use(requireUser);
purchaseCustomer.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
purchaseCustomer.get('/enquiry-options',controller.getEnquiryOptions);
purchaseCustomer.post('/enquiry-matches',controller.postEnquiryMatches);
purchaseCustomer.post('/enquiries',controller.postEnquiries);
purchaseCustomer.get('/enquiries',controller.getEnquiries);
purchaseCustomer.get('/enquiries/:id',controller.getEnquiriesById);
purchaseCustomer.post('/enquiries/:id/actions',controller.postEnquiriesByIdActions);
purchaseCustomer.post('/enquiries/:id/messages',controller.postEnquiriesByIdMessages);
purchaseCustomer.get('/quotations',controller.getQuotations);
purchaseCustomer.get('/quotations/:id',controller.getQuotationsById);
purchaseCustomer.post('/quotations/:id/actions',controller.postQuotationsByIdActions);
purchaseCustomer.get('/comparison',controller.getComparison);
