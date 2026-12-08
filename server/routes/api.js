import { Router } from 'express';
import { graphController } from '../controllers/graphql.js';
import { domainRoutes } from './domain.js';

export const apiRoutes = Router();
apiRoutes.post('/graphql', graphController(domainRoutes));
apiRoutes.use(domainRoutes);
