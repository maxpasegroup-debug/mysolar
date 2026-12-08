import * as c from './core.js';
import * as controller from '../controllers/operations/customer-invitations.js';
export { acceptCustomerInvitation } from '../controllers/operations/customer-invitations.js';

export const customerInvitations=c.router();
customerInvitations.post('/contacts/:id/invitations',controller.postContactsByIdInvitations);
customerInvitations.post('/contacts/:id/invitations/:inviteId/revoke',controller.postContactsByIdInvitationsByInviteIdRevoke);
