import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { stat } from 'node:fs/promises';
import {errorHandler} from '../server/errors.js';
import { unitEnvironment } from './helpers/env.mjs';

unitEnvironment();

test('missing schema returns a safe setup error and fixed diagnostic category',()=>{
 const logs=[],original=console.error;let status,body;
 console.error=value=>logs.push(JSON.parse(value));
 try{
  const res={headersSent:false,status(value){status=value;return this;},json(value){body=value;}};
  const req={requestId:'review-request',method:'GET',route:{path:'/orders/:id'},originalUrl:'/orders/private-id?pin=sensitive-value'};
  errorHandler(Object.assign(new Error('private SQL and password must not escape'),{code:'42P01'}),req,res,()=>{});
  assert.equal(status,503);assert.equal(body.error.code,'SERVICE_NOT_READY');
  assert.equal(logs[0].cause,'DATABASE_SCHEMA_MISSING');assert.equal(body.error.requestId,'review-request');
  assert.equal(logs[0].status,503);assert.equal(logs[0].method,'GET');assert.equal(logs[0].route,'/orders/:id');
  assert.doesNotMatch(JSON.stringify({logs,body}),/private SQL|password|SELECT|private-id|sensitive-value/);
 }finally{console.error=original;}
});

test('media transfers preserve range and precondition responses without logging an internal error', async t => {
  const { app } = await import('../server/index.js');
  const { pool } = await import('../server/db/pool.js');
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  });
  await once(server, 'listening');
  const errorLog = t.mock.method(console, 'error', () => {});
  const asset = '/assets/customer-home-solar.mp4';
  const url = 'http://127.0.0.1:' + server.address().port + asset;
  const { size } = await stat(new URL('../client/public' + asset, import.meta.url));

  const partial = await fetch(url, { headers: { Range: 'bytes=0-15' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('Content-Range'), 'bytes 0-15/' + size);
  assert.equal((await partial.arrayBuffer()).byteLength, 16);

  const pastEnd = await fetch(url, { headers: { Range: 'bytes=' + size + '-' } });
  assert.equal(pastEnd.status, 416);
  assert.equal(pastEnd.headers.get('Content-Range'), 'bytes */' + size);
  assert.equal((await pastEnd.arrayBuffer()).byteLength, 0);

  const stale = await fetch(url, { headers: { 'If-Match': '"older-representation"' } });
  assert.equal(stale.status, 412);
  assert.equal((await stale.arrayBuffer()).byteLength, 0);
  assert.equal(errorLog.mock.callCount(), 0);
});
