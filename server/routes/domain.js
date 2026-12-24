import { restrictPrivateDemo } from '../auth/private-demo.js';
import { teamDirectory } from '../team/routes.js';
import { Router } from 'express';
import { legal, legalAdmin } from '../legal/routes.js';
import { osRoutes, billingAdmin } from '../commercial/os-routes.js';
import { whiteLabel } from '../white-label.js';
import { serviceContracts } from '../service-contracts.js';
import { documents } from '../documents.js';
import { solarDelivery } from '../solar-delivery.js';
import { salesTools } from '../sales-tools.js';
import { peopleSales } from '../people-sales.js';
import { postal } from '../postal.js';
import { operationsHealth } from '../operations-health.js';
import { companyDomains, platformDomains } from '../domains/routes.js';
import { requireUser } from '../auth/sessions.js';
import { auth } from '../auth/routes.js';
import { companies, platformAudit } from '../tenancy/routes.js';
import { customer } from '../customer/routes.js';
import { setup } from '../setup/routes.js';
import { partners } from '../partners/routes.js';
import { invitations } from '../setup/invitations.js';
import { platform } from '../platform/routes.js';
import { discovery } from './discovery.js';
import { listings } from '../marketplace/company.js';
import { catalogueAdmin } from '../marketplace/admin.js';
import { purchaseCustomer } from '../purchase/customer.js';
import { purchaseCompany } from '../purchase/company.js';
import { customerNotifications, companyNotifications } from '../purchase/notifications.js';
import { operations } from '../operations/read.js';
import { crm } from '../operations/crm.js';
import { customerInvitations } from '../operations/customer-invitations.js';
import { orders } from '../operations/orders.js';
import { warehouse } from '../operations/stock.js';
import { coordination } from '../operations/project-coordination.js';
import { installation } from '../operations/installation.js';
import { materials } from '../operations/materials.js';
import { delivery } from '../operations/delivery.js';
import { reporting } from '../operations/reporting.js';
import { retention } from '../operations/retention.js';
import { funding } from '../operations/funding.js';
import { financialPosting } from '../operations/finance-posting.js';
import { finance } from '../operations/finance.js';
import { customerOperations } from '../operations/customer.js';
import { notificationRoutes } from '../operations/notifications.js';
import { workReports } from '../operations/work-reports.js';
import { customerExperience } from '../customer/experience.js';
import { customerRecords } from '../customer/records.js';
import { publicAssistant } from '../sia/generation.js';
import { siaRoutes } from '../sia/routes.js';
import { commercial, ownerCommercial } from '../commercial/routes.js';
import { automation, reminderPreferences } from '../automation/routes.js';
import { customerReferrals, platformReferrals } from '../referrals.js';

// Both JSON queries and REST commands pass through these domain permission checks.
export const domainRoutes = Router();
domainRoutes.use(restrictPrivateDemo);
domainRoutes.use('/auth', auth);
domainRoutes.use('/legal', legal);
domainRoutes.use('/platform/legal', legalAdmin);
domainRoutes.use(postal);
domainRoutes.use(whiteLabel);
domainRoutes.use(documents, solarDelivery, serviceContracts);
domainRoutes.use('/platform/operations', operationsHealth);
domainRoutes.use('/reminders/preferences', reminderPreferences);
domainRoutes.use('/companies/current/automation', automation);
domainRoutes.use('/platform/domains', platformDomains);
domainRoutes.use('/companies/current/domains', companyDomains);
domainRoutes.use('/companies/current/os', osRoutes);
domainRoutes.use('/platform/billing', billingAdmin);
domainRoutes.use('/platform/commercial', commercial);
domainRoutes.use('/companies/current/subscription', ownerCommercial);
domainRoutes.post('/public/assistant', publicAssistant);
domainRoutes.use('/customer/sia', siaRoutes());
domainRoutes.use('/business/sia', siaRoutes('setup'));
domainRoutes.use('/companies/current/setup/sia', siaRoutes('company-setup'));
domainRoutes.use('/companies/current/sia', siaRoutes(true));
domainRoutes.use('/customer/experience', customerExperience, customerRecords);
domainRoutes.use('/customer/referrals', customerReferrals);
domainRoutes.use('/platform/referrals', platformReferrals);
domainRoutes.use(
  '/companies/current/operations',
  operations,
  crm,
  customerInvitations,
  orders,
  warehouse,
  materials,
  delivery,
  installation,
  coordination,
  finance,
  financialPosting,
  funding,
  retention,
  reporting,
  notificationRoutes(),
  workReports
);
domainRoutes.use('/customer/operations', customerOperations, notificationRoutes(true));
domainRoutes.use('/customer', purchaseCustomer, customerNotifications);
domainRoutes.use('/companies/current/team', teamDirectory);
domainRoutes.use('/companies/current/controls', peopleSales);
domainRoutes.use('/companies/current', salesTools);
domainRoutes.use('/companies/current', purchaseCompany, companyNotifications);
domainRoutes.use('/public', discovery);
domainRoutes.use('/companies/current', listings);
domainRoutes.use('/platform/catalogue', catalogueAdmin);
domainRoutes.use('/companies/current', setup);
domainRoutes.use(partners);
domainRoutes.use(invitations);
domainRoutes.use('/platform', platform);
domainRoutes.use('/companies', companies);
domainRoutes.use('/customer', customer);
domainRoutes.get('/platform/audit', requireUser, platformAudit);
