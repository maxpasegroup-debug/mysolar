import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {inlineArtwork} from './account-email.js';

// Do not attach provider response text, request bodies or network errors to these errors.
export class ResendError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function rejection(status) {
  if (status === 401) return 'RESEND_AUTH_REJECTED';
  if (status === 403) return 'RESEND_FORBIDDEN';
  if (status === 429) return 'RESEND_RATE_LIMITED';
  if (status >= 500) return 'RESEND_UNAVAILABLE';
  return 'RESEND_REQUEST_REJECTED';
}

export function createResendTransport(apiKey) {
  return {
    async sendMail({from, to, subject, text, html, messageId}) {
      const headers = {
        'Authorization': 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'User-Agent': 'MY-SOLAR/1.0'
      };
      // Queue retries retain their ID even if the first response was lost.
      if (messageId) headers['Idempotency-Key'] = createHash('sha256').update(messageId).digest('hex');
      const body = {from, to:[to], subject, text, html};
      // Only the application's own artwork may be read from disk.
      const image = inlineArtwork(html).attachments?.[0];
      if (image) {
        body.attachments = [{
          filename:image.filename, content_type:image.contentType, content_id:image.cid,
          content:await readFile(image.path, 'base64')
        }];
      }
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method:'POST', headers, body:JSON.stringify(body), redirect:'error',
          signal:AbortSignal.timeout(15000)
        });
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          throw new ResendError(rejection(response.status));
        }
        const result = await response.json();
        if (typeof result?.id !== 'string' || !result.id.trim()) throw new ResendError('RESEND_INVALID_RESPONSE');
      } catch (error) {
        if (error instanceof ResendError) throw error;
        if (error instanceof SyntaxError) throw new ResendError('RESEND_INVALID_RESPONSE');
        throw new ResendError(error?.name === 'TimeoutError' ? 'RESEND_TIMEOUT' : 'RESEND_CONNECTION_FAILED');
      }
    }
  };
}
