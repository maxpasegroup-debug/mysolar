import { HttpError } from '../errors.js';

const invalidPath = () =>
  new HttpError(400, 'INVALID_READ_PATH', 'Choose a JSON resource in this application.');
const binaryResponse = () =>
  new HttpError(406, 'JSON_REQUIRED', 'Use the file download or preview for this resource.');

// Dispatch within the API router only. A workspace query uses precisely the same
// middleware chain, user, company, permission checks and route URL as its GET.
export function readDomainJson(router, request, path) {
  if (typeof path !== 'string' || path.length > 4096 || /[#\\\u0000-\u001f\u007f]/u.test(path))
    throw invalidPath();
  const question = path.indexOf('?');
  const pathname = question < 0 ? path : path.slice(0, question);
  if (!pathname.startsWith('/') || pathname.startsWith('//')) throw invalidPath();
  const segments = pathname.slice(1).split('/');
  if (segments.at(-1) === '') segments.pop();
  if (!segments.length) throw invalidPath();
  const normalized = segments.map((raw) => {
    let value;
    try {
      value = decodeURIComponent(raw);
    } catch {
      throw invalidPath();
    }
    // Preserve the exact case and Unicode of resource identifiers. Re-encoding
    // each segment keeps reserved characters inside their original parameter.
    if (!value || value === '.' || value === '..' || /[\/\\\u0000-\u001f\u007f]/u.test(value))
      throw invalidPath();
    try {
      return encodeURIComponent(value);
    } catch {
      throw invalidPath();
    }
  });
  const target = '/' + normalized.join('/');
  if (target.toLowerCase() === '/auth/session') throw invalidPath();
  const url = target + (question < 0 ? '' : path.slice(question));
  const req = Object.assign(Object.create(request), {
    method: 'GET',
    url,
    originalUrl: '/api' + url,
    baseUrl: '/api',
    params: {},
    body: undefined
  });
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      set(field, value) {
        if (typeof field === 'object') {
          for (const [name, header] of Object.entries(field)) this.set(name, header);
        } else if (field.toLowerCase() === 'content-type') {
          this.contentType = value;
        }
        return this;
      },
      type(value) {
        this.contentType = value;
        return this;
      },
      json(data) {
        if (this.statusCode >= 400) {
          reject(
            new HttpError(
              this.statusCode,
              data?.error?.code || 'READ_FAILED',
              data?.error?.message || 'The record could not be read.'
            )
          );
        } else {
          resolve(data);
        }
      },
      send(value) {
        if (
          typeof value === 'string' &&
          /^(?:application\/(?:[\w.-]+\+)?json|json)(?:;|$)/i.test(this.contentType || '')
        ) {
          this.json(JSON.parse(value));
        } else if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) {
          this.json(value);
        } else {
          reject(binaryResponse());
        }
      },
      sendFile() {
        reject(binaryResponse());
      },
      download() {
        reject(binaryResponse());
      },
      end() {
        reject(binaryResponse());
      }
    };
    req.res = res;
    router.handle(req, res, (error) =>
      reject(error || new HttpError(404, 'NOT_FOUND', 'API resource not found.'))
    );
  });
}
