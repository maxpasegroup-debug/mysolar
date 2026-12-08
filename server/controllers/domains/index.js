import { limit } from '../../auth/security.js';
import { withCompany } from '../../tenancy/context.js';
import { withPlatform } from '../platform/index.js';
import { HttpError } from '../../errors.js';
import * as v from '../../validation.js';
import {
  registerDomain,
  domainRecord,
  expectDomain,
  commandInput,
  replay,
  verifyDomain,
  changeDomain
} from '../../domains/service.js';
import { readOwnershipProof } from '../../domains/proof.js';
import { page, directory, history } from '../../models/domains/index.js';

async function rate(req, scope) {
  await limit(req, 'domain-' + scope, req.session.user_id, 20, 3600);
  if (req.session.active_company_id)
    await limit(req, 'domain-company-' + scope, req.session.active_company_id, 40, 3600);
}

export async function getCompanyDomains(req, res) {
  const n = page(req.query);
  res.json(
    await withCompany(req, 'domains.read', (db, ctx) => directory(db, { companyId: ctx.companyId, n }))
  );
}

export async function getById(req, res) {
  v.body(req.query, []);
  res.json(await withCompany(req, 'domains.read', (db, ctx) => history(db, ctx, v.uuid(req.params.id))));
}

export async function postCompanyDomains(req, res) {
  await rate(req, 'register');
  const result = await withCompany(req, 'domains.manage', (db, ctx) => registerDomain(db, ctx, req.body));
  res.status(result.replayed ? 200 : 201).json(result);
}

export async function postByIdActions(req, res) {
  v.body(req.body, ['action', 'operationKey', 'revision', 'reason']);
  const { action, ...rest } = req.body,
    input = commandInput(rest),
    id = v.uuid(req.params.id);
  await rate(req, 'change');
  res.json(await withCompany(req, 'domains.manage', (db, ctx) => changeDomain(db, ctx, id, action, input)));
}
async function operatorContext(req, id, permission, work) {
  return withPlatform(req, permission, async (db, operator) => {
    const ref = (await db.query('SELECT company_id FROM company_domains WHERE id=$1', [v.uuid(id)])).rows[0];
    if (!ref) throw new HttpError(404, 'DOMAIN_NOT_FOUND', 'Domain registration not found.');
    await db.query('SELECT id FROM companies WHERE id=$1 FOR UPDATE', [ref.company_id]);
    return work(db, { userId: operator.userId, companyId: ref.company_id, operator: true });
  });
}

export async function getPlatformDomains(req, res) {
  const n = page(req.query);
  res.json(await withPlatform(req, 'platform.domains.read', (db) => directory(db, { n })));
}

export async function getPlatformDomainsById(req, res) {
  v.body(req.query, []);
  res.json(
    await operatorContext(req, req.params.id, 'platform.domains.read', (db, ctx) =>
      history(db, ctx, req.params.id)
    )
  );
}

export async function postPlatformDomainsByIdActions(req, res) {
  v.body(req.body, ['action', 'operationKey', 'revision', 'reason']);
  const { action, ...rest } = req.body,
    input = commandInput(rest),
    id = v.uuid(req.params.id);
  await rate(req, 'operator-change');
  res.json(
    await operatorContext(req, id, 'platform.domains.manage', (db, ctx) =>
      changeDomain(db, ctx, id, action, input)
    )
  );
}
// DNS is queried outside the mutation transaction. Authorization and revision are rechecked afterward.
async function verify(req, res, context) {
  const input = commandInput(req.body),
    id = v.uuid(req.params.id);
  await rate(req, 'verify');
  const prepared = await context(async (db, ctx) => {
    const old = await replay(db, ctx, 'verify', id, input);
    if (old) return { replayed: old };
    const domain = await domainRecord(db, ctx, id);
    expectDomain(domain, input);
    if (domain.status !== 'pending' || new Date(domain.challenge_expires_at) <= new Date())
      throw new HttpError(409, 'DOMAIN_CHANGED', 'Request a fresh pending ownership challenge.');
    return { hostname: domain.hostname, challengeHash: domain.challenge_hash };
  });
  let result = prepared.replayed;
  if (!result) {
    const records = await readOwnershipProof(prepared.hostname);
    result = await context((db, ctx) =>
      verifyDomain(db, ctx, id, input, { records, challengeHash: prepared.challengeHash })
    );
  }
  res.status(result.operation.status === 'failed' ? 400 : 200).json(result);
}

export async function postByIdVerify(req, res) {
  return verify(req, res, (work) => withCompany(req, 'domains.manage', work));
}

export async function postPlatformDomainsByIdVerify(req, res) {
  return verify(req, res, (work) => operatorContext(req, req.params.id, 'platform.domains.manage', work));
}
