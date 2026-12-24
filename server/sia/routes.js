import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import { siaControllers } from '../controllers/sia/index.js';
import {addDocument,listDocuments,removeDocument} from '../controllers/sia/documents.js';

export function siaRoutes(company=false){const router=Router();
 const handlers = siaControllers(company);
 const setup = company==='setup' || company==='company-setup';
 router.use(requireUser);router.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
 if(!setup)router.get('/options',handlers.getOptions);
 router.get('/status',handlers.getStatus);
 if(!setup)router.get('/history',handlers.getHistory);
 router.delete('/history',handlers.deleteHistory);
 router.post('/messages',handlers.postMessages);
 router.post('/welcome',handlers.postWelcome);
 if(company===true || company==='company-setup') router.post('/setup-guidance',handlers.postSetupGuidance);
 router.post('/speech',handlers.postSpeech);
 router.get('/speech/pauses',handlers.getSpeechPauses);
 router.post('/translate',handlers.postTranslate);
 if(company==='setup')router.post('/description',handlers.postDescription);
 if(company){
  router.post('/transcribe',handlers.postTranscribe);
  router.get('/history/chats',handlers.getChats);
  router.get('/history/chats/:id',handlers.getChat);
 }
 if(company===true){
  router.get('/documents',listDocuments);
  router.post('/documents',addDocument);
  router.post('/documents/ask',handlers.askDocuments);
  router.delete('/documents/:id',removeDocument);
  router.post('/proposals',handlers.postProposals);
  router.post('/proposals/:id/decision',handlers.postProposalsIdDecision);
 }
 router.use(handlers.handleError);
 return router;
}
