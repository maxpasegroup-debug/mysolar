import * as c from './core.js';
import { milestoneCodes } from './project-coordination.js';
import * as controller from '../controllers/operations/delivery.js';
export { createService } from '../models/operations/delivery.js';

export const delivery=c.router();
export {milestoneCodes};
delivery.post('/projects',controller.postProjects);
delivery.post('/projects/:id/assign',controller.postProjectsByIdAssign);
delivery.post('/projects/:id/milestones',controller.postProjectsByIdMilestones);
delivery.post('/projects/:id/actions',controller.postProjectsByIdActions);
delivery.post('/tasks',controller.postTasks);
delivery.post('/tasks/:id/update',controller.postTasksByIdUpdate);
delivery.post('/service',controller.postService);
delivery.post('/service/:id/update',controller.postServiceByIdUpdate);
