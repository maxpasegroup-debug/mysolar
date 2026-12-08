import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { unitEnvironment } from './helpers/env.mjs';

unitEnvironment();
const { graphController } = await import('../server/controllers/graphql.js');
const { requireUser } = await import('../server/auth/sessions.js');
const { errorHandler } = await import('../server/errors.js');

test('GraphQL workspace reads retain query parameters, tenant context and domain permissions', async t => {
  const domain = express.Router();
  domain.get('/companies/current/profile', requireUser, (req, res) => {
    res.json({company: req.session.active_company_id, account: req.get('x-account-id'), path: req.originalUrl, page: req.query.page});
  });
  domain.get('/reports/:name', (req, res) => res.json({name: req.params.name}));
  domain.get('/export', (req, res) => res.type('application/json').send(JSON.stringify({id: 42})));
  domain.get('/report-file', (req, res) => res.type('text/csv').send('a,b'));
  domain.post('/submit', () => assert.fail('Queries must never execute a REST submission.'));
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    // The real API middleware authenticates the session before calling the controller.
    req.session = req.get('x-account-id') ? {user_id: 'account', active_company_id: 'company'} : null;
    req.requestId = 'graphql-test';
    next();
  });
  app.post('/api/graphql', graphController(domain));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/graphql';
  async function send(query, variables, account = '') {
    const res = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Account-ID': account},
      body: JSON.stringify({query, variables})});
    return {status: res.status, data: await res.json()};
  }
  const query = 'query Workspace($path: String!) { read(path: $path) }';
  const path = '/companies/current/profile?page=2';
  const permitted = await send(query, {path}, 'account');
  assert.deepEqual(permitted, {status: 200, data: {data: {read: {account: 'account', company: 'company', page: '2', path: '/api' + path}}}});
  const anonymous = await send(query, {path});
  assert.equal(anonymous.status, 401);
  assert.deepEqual(anonymous.data.errors[0].extensions, {code: 'SIGN_IN_REQUIRED', status: 401, requestId: 'graphql-test'});
  const wrongMethod = await send(query, {path: '/submit'});
  assert.equal(wrongMethod.status, 404);
  const report = await send(query, {path: '/reports/Quarter%201.Kochi'});
  assert.deepEqual(report.data.data.read, {name: 'Quarter 1.Kochi'});
  const file = await send(query, {path: '/report-file'});
  assert.equal(file.status, 406);
  assert.deepEqual((await send(query, {path:'/export'})).data.data.read, {id:42});
  const bootstrap = await send(query, {path: '/Auth/%73ession/?lang=en'});
  assert.equal(bootstrap.status, 400);
  const unsupported = await send('mutation { submit }');
  assert.equal(unsupported.status, 400);
  const invalidFilters = await send('query { products(pageSize: 0) { total } }');
  assert.equal(invalidFilters.status, 400);
  const noNearbyLocation = await send('query($input: NearbyInput!) { nearbyCompanies(input:$input) { items { id } total page } }', {
    input: {latitude: 51.5, longitude: -0.1}});
  assert.deepEqual(noNearbyLocation, {status: 200, data: {data: {nearbyCompanies: {total: 0, page: 1, items: []}}}});
  const deliveryPin = 'query DeliveryPin($latitude:Float!,$longitude:Float!){deliveryPin(latitude:$latitude,longitude:$longitude)}';
  assert.deepEqual(await send(deliveryPin, {latitude:28.6315, longitude:77.2167}), {
    status:200, data:{data:{deliveryPin:'110001'}}
  });
  assert.deepEqual(await send(deliveryPin, {latitude:51.5, longitude:-0.1}), {
    status:200, data:{data:{deliveryPin:null}}
  });
});
