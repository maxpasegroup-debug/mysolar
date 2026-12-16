import assert from 'node:assert/strict';
import test from 'node:test';
import {mailSettings} from '../server/mail-config.js';
import {createResendTransport, ResendError} from '../server/mail/resend.js';

const settings = {NODE_ENV:'production', RESEND_API_KEY:'re_synthetic_fixture', MAIL_FROM:'test@example.invalid'};
const message = {from:settings.MAIL_FROM, to:'recipient@example.invalid', subject:'Test', text:'Test message'};

test('Resend HTTPS is opt-in and preserves existing SMTP configuration', () => {
  const https = {...settings, RESEND_USE_HTTPS:'true'};
  assert.equal(mailSettings(settings).transport, 'smtp');
  assert.equal(mailSettings(https).transport, 'resend');
  assert.equal(mailSettings({...https, SMTP_HOST:'smtp.resend.com'}).transport, 'smtp');
  assert.equal(mailSettings({...https, SMTP_PASSWORD:'re_synthetic_override'}).transport, 'smtp');
  assert.equal(mailSettings({...https, RESEND_API_KEY:'re_masked...'}).enabled, false);
});

test('plain Resend messages use only the fixed HTTPS endpoint with no redirects or extra attachments', async t => {
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({id:'test-only'}));
  const transport = createResendTransport(settings.RESEND_API_KEY);
  await transport.sendMail({...message, attachments:[{path:'not-allowed'}]});
  const [url, options] = send.mock.calls[0].arguments;
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.method,'POST');
  assert.equal(options.redirect,'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(options.headers.Authorization, 'Bearer ' + settings.RESEND_API_KEY);
  assert.equal(options.headers['Idempotency-Key'], undefined);
  assert.deepEqual(JSON.parse(options.body), {...message, to:[message.to]});
});

test('failed requests and malformed success responses expose only safe delivery codes', async t => {
  const transport = createResendTransport(settings.RESEND_API_KEY);
  let reply;
  t.mock.method(globalThis, 'fetch', async () => {
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const marker = 'PRIVATE_PROVIDER_DETAIL';
  for (const [response,code] of [
    [new Response(marker,{status:401}), 'RESEND_AUTH_REJECTED'],
    [new Response(marker,{status:403}), 'RESEND_FORBIDDEN'],
    [new Response(marker,{status:422}), 'RESEND_REQUEST_REJECTED'],
    [new Response(marker,{status:429}), 'RESEND_RATE_LIMITED'],
    [new Response(marker,{status:503}), 'RESEND_UNAVAILABLE'],
    [new Response(marker), 'RESEND_INVALID_RESPONSE'],
    [Response.json({id:''}), 'RESEND_INVALID_RESPONSE'],
    [new Error(marker), 'RESEND_CONNECTION_FAILED'],
    [new DOMException(marker,'TimeoutError'), 'RESEND_TIMEOUT']
  ]) {
    reply = response;
    await assert.rejects(transport.sendMail(message), error => {
      assert.ok(error instanceof ResendError);
      assert.equal(error.code, code);
      assert.equal(error.message, code);
      assert.equal(error.cause, undefined);
      return true;
    });
  }
});
