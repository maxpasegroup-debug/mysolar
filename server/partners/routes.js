import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/partners/index.js';

export const partners=Router();
partners.use(['/companies/current/partners','/invitations/preview'],requireUser);
partners.use(['/companies/current/partners','/invitations/preview'],(req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
partners.get('/companies/current/partners',controller.getCompaniesCurrentPartners);
partners.post('/companies/current/partners',controller.postCompaniesCurrentPartners);
partners.patch('/companies/current/partners/:id',controller.patchCompaniesCurrentPartnersById);
partners.post('/invitations/preview',controller.postInvitationsPreview);
partners.post('/companies/current/partners/accept',controller.postCompaniesCurrentPartnersAccept);
