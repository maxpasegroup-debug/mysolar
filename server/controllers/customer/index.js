import { readProfile, updateProfile, withProfile } from '../../models/customer/profile.js';
import { HttpError } from '../../errors.js';
import * as input from '../../validation.js';

export async function getProfile(req, res) {
  res.json({ profile: await withProfile(req, readProfile) });
}

export async function patchProfile(req, res) {
  const fields = input.body(req.body, ['name', 'phone', 'city', 'language']);
  const profile = {
    name: input.text(fields.name, 'name'),
    phone: input.phone(fields.phone),
    city: input.text(fields.city, 'city', 100, 0),
    language: input.choice(fields.language, ['en', 'ml', 'ta'], 'language')
  };
  await withProfile(req, (db, user) => updateProfile(db, user, profile));
  res.json({ message: 'Profile saved.' });
}

const modulePermissions = new Map([
  ['enquiries', 'customer.enquiries.own'],
  ['quotations', 'customer.quotations.own'],
  ['orders', 'customer.orders.own'],
  ['installation', 'customer.installation.own']
]);

export async function getModulesByModule(req, res) {
  const moduleName = req.params.module;
  const permission = modulePermissions.get(moduleName);
  if (!permission) throw new HttpError(404, 'NOT_FOUND', 'Module not found.');
  await withProfile(req, (db, user, grants) => {
    if (!grants.includes(permission))
      throw new HttpError(403, 'PERMISSION_DENIED', 'Customer access is unavailable.');
  });
  res.json({
    module: moduleName,
    scope: 'own',
    enabled: false,
    message: 'Customer records will be implemented in a later phase.'
  });
}
