import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/automation/index.js';

export const automation=Router(),reminderPreferences=Router();
automation.use(requireUser);
automation.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
reminderPreferences.use(requireUser);
reminderPreferences.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
automation.get('/',controller.getAutomation);
automation.put('/rules/:kind',controller.putRulesByKind);
automation.post('/jobs/:id/retry',controller.postJobsByIdRetry);
reminderPreferences.get('/',controller.getReminderPreferences);
reminderPreferences.put('/',controller.putReminderPreferences);
