import { HttpError } from '../../errors.js';

export const active = (ctx) => {
  if (ctx.lifecycle !== 'active')
    throw new HttpError(409, 'COMPANY_INACTIVE', 'Activate the company before approving reminders.');
};
