import { Router } from 'express';
import * as controller from './controllers/business/referrals.js';

export const customerReferrals=Router();
export const platformReferrals=Router();
customerReferrals.get('/me',controller.getMe);
customerReferrals.post('/:id/dispute',controller.postByIdDispute);
platformReferrals.get('/settings',controller.getSettings);
platformReferrals.get('/overview',controller.getOverview);
platformReferrals.get('/:referralId/files/:fileId',controller.getByReferralIdFilesByFileId);
platformReferrals.post('/settings',controller.postSettings);
platformReferrals.get('/review',controller.getReview);
platformReferrals.post('/:id/review',controller.postByIdReview);
platformReferrals.post('/:id/payout',controller.postByIdPayout);
platformReferrals.post('/:id/resolve-dispute',controller.postByIdResolveDispute);
