export class HttpError extends Error {
  constructor(status, code, message, retryAfter) {
    super(message);
    this.status = status;
    this.code = code;
    if (Number.isSafeInteger(retryAfter) && retryAfter > 0) this.retryAfter = retryAfter;
  }
}
export const badInput = (message = 'Please check the supplied details.') => new HttpError(400, 'VALIDATION_ERROR', message);
// Fixed categories only: never log database messages, SQL, submitted data or credentials.
const diagnosticCauses = Object.freeze({
  '42P01':'DATABASE_SCHEMA_MISSING', '42703':'DATABASE_SCHEMA_OUTDATED',
  'ECONNREFUSED':'DATABASE_CONNECTION_REFUSED', 'ETIMEDOUT':'DEPENDENCY_TIMEOUT',
  '28P01':'DATABASE_AUTHENTICATION_FAILED', '53300':'DATABASE_CONNECTION_LIMIT',
  '57P01':'DATABASE_RESTARTING'
});
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  // sendFile has already set the representation validators and, for 416, Content-Range.
  if ([412, 416].includes(error.statusCode) && res.getHeader('Accept-Ranges') === 'bytes') {
    return res.status(error.statusCode).end();
  }
  let status = error instanceof HttpError ? error.status : 500;
  let code = error instanceof HttpError ? error.code : 'SERVER_ERROR';
  let message = error instanceof HttpError ? error.message : 'This request could not be completed. Please try again.';
  if (error.type === 'entity.parse.failed') { status = 400; code = 'INVALID_JSON'; message = 'Please send valid JSON.'; }
  if (error.type === 'entity.too.large') { status = 413; code = 'REQUEST_TOO_LARGE'; message = 'This request is too large.'; }
  if (error.code === 'P7001') { status = 409; code = 'REPORTING_CONFLICT'; message = 'Choose a reporting manager within the permitted branch and outside the employee’s reporting chain.'; }
  if (error.code === '23505') { status = 409; code = 'CONFLICT'; message = 'These details could not be saved. Please check them or sign in to your existing account.'; }
  if (['42P01','42703'].includes(error.code)) { status = 503; code = 'SERVICE_NOT_READY'; message = 'The service is being set up. Please try again shortly or contact support.'; }
  if(status>=500)void import('./db/pool.js').then(({pool})=>pool.query('INSERT INTO operational_events(code) VALUES($1)',[diagnosticCauses[error.code]||'REQUEST_FAILED'])).catch(()=>{});
  if (status >= 500) console.error(JSON.stringify({
    event: 'request_error', requestId: req.requestId, method: req.method,
    route: typeof req.route?.path === 'string' ? req.route.path : undefined,
    status, code: 'INTERNAL_ERROR', cause: diagnosticCauses[error.code] || 'UNEXPECTED_ERROR'
  }));
  const details = { code, message, requestId: req.requestId };
  if (status === 429 && Number.isSafeInteger(error.retryAfter) && error.retryAfter > 0) {
    res.set('Retry-After', String(error.retryAfter));
    details.retryAfter = error.retryAfter;
  }
  res.status(status).json({ error: details });
}
