import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import { siaControllers } from '../controllers/sia/index.js';

export function siaRoutes(company=false){const router=Router();
 const handlers = siaControllers(company);
 router.use(requireUser);router.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
 router.get('/options',handlers.getOptions);
 router.get('/status',handlers.getStatus);
 router.get('/history',handlers.getHistory);
 router.delete('/history',handlers.deleteHistory);
 router.post('/messages',handlers.postMessages);
 if(company){
  router.get('/history/chats',handlers.getChats);
  router.get('/history/chats/:id',handlers.getChat);
  router.post('/proposals',handlers.postProposals);
  router.post('/proposals/:id/decision',handlers.postProposalsIdDecision);
 }
 router.use(handlers.handleError);
 return router;
}
