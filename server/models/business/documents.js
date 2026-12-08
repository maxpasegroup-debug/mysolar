import { createHash } from 'node:crypto';
import { unseal } from '../../auth/sealed.js';
import { config } from '../../config.js';
import * as c from '../../operations/core.js';
import { HttpError } from '../../errors.js';

export function decodeUpload(input) {
  c.v.body(input, ['kind', 'recordId', 'filename', 'mime', 'base64', 'customerVisible']);
  const kind = c.v.choice(
    input.kind,
    ['orders', 'projects', 'invoices', 'service', 'funding'],
    'record type'
  );
  const recordId = c.v.uuid(input.recordId);
  if (kind === 'funding' && input.customerVisible === true)
    throw c.badInput('Loan and subsidy documents remain private to authorised company staff.');
  if (typeof input.customerVisible !== 'boolean') throw c.badInput();
  return { kind, recordId, customerVisible: input.customerVisible, ...decodeFileContent(input) };
}

export function decodeFileContent(input) {
  const filename = c.v.text(input.filename, 'filename', 150);
  if (/[\\/]/.test(filename)) throw c.badInput('Use a filename without a path.');
  if (typeof input.base64 !== 'string' || input.base64.length > 2796204)
    throw c.badInput('Invalid or oversized file encoding.');
  const bytes = Buffer.from(input.base64, 'base64');
  if (bytes.toString('base64') !== input.base64) throw c.badInput('Invalid file encoding.');
  if (!bytes.length || bytes.length > 2097152) throw c.badInput('Files must be between 1 byte and 2 MB.');
  const mime = c.v.choice(input.mime, ['application/pdf', 'image/png', 'image/jpeg'], 'file type');
  if (
    (mime === 'application/pdf' && !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) ||
    (mime === 'image/png' &&
      !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (mime === 'image/jpeg' && !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255))
  )
    throw c.badInput('File content does not match the declared type.');
  return { filename, mime, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
}

export async function checkFileAllowance(db, companyId, size) {
  const { rows } = await db.query(
    'SELECT coalesce(sum(size),0) AS bytes FROM managed_files WHERE company_id=$1 AND deleted_at IS NULL',
    [companyId]
  );
  if (BigInt(rows[0].bytes) + BigInt(size) > BigInt(config.fileQuotaBytes))
    throw new HttpError(
      409,
      'STORAGE_LIMIT',
      'The company file allowance is full. No extra charge was made.'
    );
}

export async function scan(file) {
  if (!config.fileScanUrl || !config.fileScanKey || !config.dataEncryptionKey)
    throw new HttpError(
      503,
      'UPLOADS_UNAVAILABLE',
      'Secure upload scanning is not configured. No file was stored.'
    );
  try {
    const response = await fetch(config.fileScanUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: 'Bearer ' + config.fileScanKey,
        'Content-Type': 'application/octet-stream',
        'X-Content-SHA256': file.sha256
      },
      body: file.bytes
    });
    if (!response.ok || !response.body) throw Error();
    const reader = response.body.getReader();
    let size = 0,
      text = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 2048) throw Error();
        text += new TextDecoder().decode(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const result = JSON.parse(text);
    if (result.clean !== true || result.sha256 !== file.sha256) throw Error();
  } catch {
    throw new HttpError(
      422,
      'FILE_NOT_APPROVED',
      'The file could not be approved by the configured scanner. No file was stored.'
    );
  }
}

export function sendPrivateFile(res, file) {
  const bytes = Buffer.from(unseal(file.payload), 'base64');
  if (createHash('sha256').update(bytes).digest('hex') !== file.sha256)
    throw new HttpError(503, 'FILE_UNAVAILABLE', 'File integrity could not be established.');
  res
    .set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
      'X-Robots-Tag': 'noindex'
    })
    .type(file.mime)
    .send(bytes);
}
