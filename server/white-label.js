import { Router } from 'express';
import { requireUser, csrf } from './auth/sessions.js';
import * as controller from './controllers/business/white-label.js';
export { renderWebsite } from './models/business/white-label.js';

export const whiteLabel=Router(),publishedWebsites=Router();
whiteLabel.use(["/companies/current/white-label-requests","/companies/current/sales-booster-requests","/companies/current/website","/platform/white-label-requests","/platform/costs"],requireUser,(req,res,next)=>req.method==='GET'?next():csrf(req,res,next));
whiteLabel.post('/companies/current/white-label-requests',controller.postCompaniesCurrentWhiteLabelRequests);
whiteLabel.get('/companies/current/sales-booster-requests',controller.getCompaniesCurrentSalesBoosterRequests);
whiteLabel.post('/companies/current/sales-booster-requests',controller.postCompaniesCurrentSalesBoosterRequests);
whiteLabel.get('/platform/white-label-requests',controller.getPlatformWhiteLabelRequests);
whiteLabel.post('/platform/white-label-requests/:id',controller.postPlatformWhiteLabelRequestsById);
whiteLabel.get('/companies/current/website',controller.getCompaniesCurrentWebsite);
whiteLabel.post('/companies/current/website/draft',controller.postCompaniesCurrentWebsiteDraft);
whiteLabel.post('/companies/current/website/publish',controller.postCompaniesCurrentWebsitePublish);
whiteLabel.get('/companies/current/website/preview',controller.getCompaniesCurrentWebsitePreview);
publishedWebsites.get('/sites/:id',controller.getSitesById);
whiteLabel.get('/platform/costs',controller.getPlatformCosts);
whiteLabel.post('/platform/costs',controller.postPlatformCosts);
