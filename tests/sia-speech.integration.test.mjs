import test from 'node:test';
import assert from 'node:assert/strict';
import {isolatedApp} from './helpers/isolated-app.mjs';

test('Virtual CEO speech route validates input and fails closed when voice replies are disabled', {
  skip: !process.env.TEST_DATABASE_URL, timeout: 90000
}, async t => {
  const app = await isolatedApp(t, {existingCompanyPolicy:true});
  await app.applyMigrations(app.db);
  Object.assign(process.env, {SIA_ENABLED:'true', SIA_VOICE_ENABLED:'false'});
  await app.start();
  const owner = app.client();
  await owner.register('speech-owner');
  await owner.createCompany('speech-company');
  const base = '/companies/current/sia';
  const status = await owner.request(base + '/status');
  assert.equal(status.status, 200);
  assert.equal(status.data.voiceReplies, false);
  assert.equal((await owner.request(base + '/speech/pauses')).status,503);
  const speech = body => owner.request(base + '/speech', 'POST', body);
  assert.equal((await speech({})).status, 400);
  assert.equal((await speech({text:'   '})).status, 400);
  assert.equal((await speech({text:'a'.repeat(2001)})).status, 400);
  assert.equal((await speech({text:'<b>Hello</b>'})).status, 400);
  assert.equal((await speech({text:'Hello', extra:true})).status, 400);
  for (const language of [null,[],{},'','../../en','not-a-code']) {
    assert.equal((await speech({text:'Hello',language})).status,400);
  }
  assert.equal((await speech({text:'നമസ്കാരം',language:'ml'})).status,503);
  const unavailable = await speech({text:'Hello'});
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.data.error.code, 'VOICE_UNAVAILABLE');
  assert.equal((await owner.request(base + '/history')).data.total, 0);
  const stranger = app.client();
  await stranger.register('speech-stranger');
  assert.equal((await stranger.request(base + '/speech', 'POST', {text:'Hello'})).status, 409);
});
