import * as c from './core.js';
import * as controller from '../controllers/operations/reporting.js';
export { reportQuery, managementReport, availableReports } from '../models/operations/reporting.js';

export const reporting=c.router();
reporting.get('/reports',controller.getReports);
reporting.get('/field',controller.getField);
