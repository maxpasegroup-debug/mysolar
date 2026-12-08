import * as c from '../../operations/core.js';

export async function project(db, ctx, id) {
  const p = await c.relation(db, ctx, 'projects', c.v.uuid(id));
  if (['completed', 'cancelled'].includes(p.status))
    throw c.fail(
      'Do not change material allocations on a closed project. Record a documented return instead.'
    );
  return p;
}
