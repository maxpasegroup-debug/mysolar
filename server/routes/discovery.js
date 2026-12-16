import { Router } from 'express';
import * as controller from '../controllers/discovery.js';

export const discovery = Router();
discovery.get('/categories', controller.findCategories);
discovery.get('/products', controller.findProducts);
discovery.get('/product-brands', controller.findProductBrands);
discovery.get('/compare', controller.compareProducts);
discovery.get('/products/:id', controller.findProduct);
discovery.get('/vendors', controller.findCompanies);
discovery.post('/vendors/nearby', controller.findNearbyCompanies);
discovery.get('/vendors/:id', controller.findCompany);
