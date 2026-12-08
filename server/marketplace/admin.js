import { Router } from 'express';
import { requireUser, csrf } from '../auth/sessions.js';
import * as controller from '../controllers/marketplace/admin.js';

export const catalogueAdmin=Router();
catalogueAdmin.use(requireUser);
catalogueAdmin.use((req,res,next)=>['GET','HEAD'].includes(req.method)?next():csrf(req,res,next));
catalogueAdmin.get('/editor',controller.getEditor);
catalogueAdmin.get('/categories',controller.getCategories);
catalogueAdmin.get('/categories/:id',controller.getCategoriesById);
catalogueAdmin.post('/categories',controller.postCategories);
catalogueAdmin.put('/categories/:id',controller.putCategoriesById);
catalogueAdmin.get('/products',controller.getProducts);
catalogueAdmin.get('/products/:id',controller.getProductsById);
catalogueAdmin.post('/products',controller.postProducts);
catalogueAdmin.put('/products/:id',controller.putProductsById);
catalogueAdmin.get('/offers',controller.getOffers);
catalogueAdmin.get('/offers/:id',controller.getOffersById);
catalogueAdmin.post('/offers/:id/review',controller.postOffersByIdReview);
