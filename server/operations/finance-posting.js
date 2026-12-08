import { financeExports } from './finance-export.js';
import * as c from './core.js';
import * as controller from '../controllers/operations/finance-posting.js';

export const financialPosting=c.router();
financialPosting.use(financeExports);
financialPosting.get('/finance/summary',controller.getFinanceSummary);
financialPosting.post('/finance/orders/:id/advances',controller.postFinanceOrdersByIdAdvances);
financialPosting.post('/finance/invoices/:id/apply-advance',controller.postFinanceInvoicesByIdApplyAdvance);
financialPosting.post('/finance/invoices/:id/credits',controller.postFinanceInvoicesByIdCredits);
financialPosting.post('/finance/refunds',controller.postFinanceRefunds);
financialPosting.post('/finance/projects/:id/expenses',controller.postFinanceProjectsByIdExpenses);
financialPosting.post('/finance/bills/:id/payments',controller.postFinanceBillsByIdPayments);
financialPosting.post('/finance/bills/:id/project',controller.postFinanceBillsByIdProject);
financialPosting.post('/finance/projects/:id/review-costs',controller.postFinanceProjectsByIdReviewCosts);
financialPosting.post('/finance/entries/:kind/:id/reverse',controller.postFinanceEntriesByKindByIdReverse);
