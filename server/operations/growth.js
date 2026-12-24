import * as c from './core.js';
import * as controller from '../controllers/operations/growth.js';

import {createLink,getLinks,getPipeline,updateLink} from '../controllers/operations/owner-growth.js';

export const growth=c.router();
growth.get('/growth/pipeline',getPipeline);
growth.get('/growth/links',getLinks);
growth.post('/growth/links',createLink);
growth.patch('/growth/links/:id',updateLink);
growth.post('/leads/:id/attribution',controller.postLeadsByIdAttribution);
growth.post('/leads/:id/response',controller.postLeadsByIdResponse);
