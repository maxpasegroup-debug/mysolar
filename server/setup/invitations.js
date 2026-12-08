import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import { acceptCustomerInvitation } from '../operations/customer-invitations.js';
import * as controller from '../controllers/setup/invitations.js';

export const invitations=Router();
invitations.use(['/companies/current/invitations','/invitations/accept','/invitations/customer/accept','/invitations/preview'],requireUser);
invitations.use(['/companies/current/invitations','/invitations/accept','/invitations/customer/accept','/invitations/preview'],(req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
invitations.post('/invitations/preview',controller.postInvitationsPreview);
invitations.get('/companies/current/invitations',controller.getCompaniesCurrentInvitations);
invitations.post('/companies/current/invitations',controller.postCompaniesCurrentInvitations);
invitations.post('/companies/current/invitations/:id/revoke',controller.postCompaniesCurrentInvitationsByIdRevoke);
invitations.post('/invitations/accept',controller.postInvitationsAccept);
invitations.post('/invitations/customer/accept',acceptCustomerInvitation);
