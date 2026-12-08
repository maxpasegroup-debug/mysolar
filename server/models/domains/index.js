import { badInput } from '../../errors.js';
import * as v from '../../validation.js';
import { domainRecord, publicDomain } from '../../domains/service.js';

export function page(query) {
  v.body(query, ['page'], []);
  const n = Number(query.page ?? 1);
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000) throw badInput('Choose a valid page.');
  return n;
}
export async function directory(db, { companyId = null, n }) {
  const rows = await db.query(
    'SELECT * FROM company_domains WHERE ($1::uuid IS NULL OR company_id=$1) ORDER BY created_at DESC,id LIMIT 20 OFFSET $2',
    [companyId, (n - 1) * 20]
  );
  return {
    items: rows.rows.map(publicDomain),
    page: n,
    pageSize: 20,
    providerConfigured: false,
    activationAvailable: false
  };
}
export async function history(db, ctx, id) {
  const domain = await domainRecord(db, ctx, id);
  const operations = (
    await db.query(
      'SELECT id,action,status,last_error_code,attempts,created_at,updated_at FROM domain_operations WHERE domain_id=$1 AND company_id=$2 ORDER BY created_at DESC,id LIMIT 30',
      [id, ctx.companyId]
    )
  ).rows;
  return { domain: publicDomain(domain), operations, providerConfigured: false, activationAvailable: false };
}
