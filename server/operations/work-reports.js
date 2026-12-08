import { Router } from 'express';
import * as c from './core.js';
import * as controller from '../controllers/operations/work-reports.js';

export const workReports=Router();
workReports.use(c.router());
workReports.get('/work-reports',controller.getWorkReports);
workReports.post('/work-reports',controller.postWorkReports);
workReports.post('/work-reports/:id/review',controller.postWorkReportsByIdReview);
