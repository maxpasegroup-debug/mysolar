import * as c from './core.js';
import * as controller from '../controllers/operations/growth.js';

export const growth=c.router();
growth.post('/leads/:id/attribution',controller.postLeadsByIdAttribution);
growth.post('/leads/:id/response',controller.postLeadsByIdResponse);
