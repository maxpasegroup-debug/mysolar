import { HttpError } from '../../errors.js';

export const owner = (ctx) => {
  if (ctx.role !== 'owner')
    throw new HttpError(403, 'OWNER_REQUIRED', 'The company owner must review subscription terms.');
};
