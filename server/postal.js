import { Router } from 'express';
import { requireUser, csrf } from './auth/sessions.js';
import '../shared/india-geography.js';
import * as controller from './controllers/business/postal.js';

export const postal=Router();
postal.get('/public/locations/district-boundaries.geojson.gz',controller.getDistrictBoundaries);
postal.get('/public/locations/:pin/localities',controller.getPublicLocationsByPinLocalities);
postal.post('/platform/localities/import',requireUser,csrf,controller.postPlatformLocalitiesImport);
postal.get('/public/locations/:pin',controller.getPublicLocationsByPin);
postal.post('/platform/locations/import',requireUser,csrf,controller.postPlatformLocationsImport);
