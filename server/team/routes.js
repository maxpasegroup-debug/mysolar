import { Router } from 'express';
import { requireUser } from '../auth/sessions.js';
import { limit } from '../auth/security.js';
import { withCompany } from '../tenancy/context.js';
import { HttpError } from '../errors.js';
import * as v from '../validation.js';
import { directory, profile, employeePage } from './directory.js';
import { addDepartment, editDepartment, saveDesignation, addBranch } from './structure.js';
import { saveEmployee, changeStatus } from './employees.js';
import { inviteEmployee, revokeInvitation } from './invitations.js';
import { workforceRoutes } from './workforce.js';
import { personnelVault } from './personnel-vault.js';

export const teamDirectory = Router();
teamDirectory.use(requireUser);
teamDirectory.use('/personnel', personnelVault);
teamDirectory.use(workforceRoutes);
function owner(action, { create = false, invite = false } = {}) {
  return async (req, res) => {
    if (req.method !== 'GET')
      await limit(
        req,
        invite ? 'team-invite' : 'team-management',
        req.session.user_id,
        invite ? 30 : 180,
        900
      );
    const result = await withCompany(
      req,
      req.method === 'GET' ? 'members.read' : 'members.manage',
      async (db, ctx) => {
        if (ctx.role !== 'owner')
          throw new HttpError(
            403,
            'OWNER_REQUIRED',
            'Only the active company owner can manage this directory.'
          );
        return action(
          db,
          ctx,
          req.params.id ? v.uuid(req.params.id) : null,
          req.method === 'GET' ? req.query : req.body
        );
      }
    );
    res.status(create ? 201 : 200).json(result);
  };
}
teamDirectory.get('/directory', owner(directory));
teamDirectory.get(
  '/employees',
  owner((db, ctx, id, query) => employeePage(db, ctx, query))
);
teamDirectory.get('/employees/:id', owner(profile));
teamDirectory.post(
  '/departments',
  owner((db, ctx, id, b) => addDepartment(db, ctx, b), { create: true })
);
teamDirectory.patch('/departments/:id', owner(editDepartment));
teamDirectory.post('/designations', owner(saveDesignation, { create: true }));
teamDirectory.patch('/designations/:id', owner(saveDesignation));
teamDirectory.post(
  '/branches',
  owner((db, ctx, id, b) => addBranch(db, ctx, b), { create: true })
);
teamDirectory.post('/employees', owner(saveEmployee, { create: true }));
teamDirectory.patch('/employees/:id', owner(saveEmployee));
teamDirectory.post('/employees/:id/status', owner(changeStatus));
teamDirectory.post('/employees/:id/invite', owner(inviteEmployee, { invite: true }));
teamDirectory.post(
  '/invitations/:id/revoke',
  owner((db, ctx, id, b) => {
    v.body(b, []);
    return revokeInvitation(db, ctx, id);
  })
);
