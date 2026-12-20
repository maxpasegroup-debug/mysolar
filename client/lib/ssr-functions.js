import 'server-only';
import {marketplaceQuery} from './marketplace-queries.js';
import http from 'node:http';
import https from 'node:https';
import {Readable} from 'node:stream';

function serverOrigin() {
  const url = new URL(process.env.SERVER_URL);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('SERVER_URL must be an HTTP(S) origin.');
  }
  return url;
}

const requestHeaders = ['content-type', 'accept', 'cookie', 'origin', 'sec-fetch-site', 'x-csrf-token', 'x-xsrf-token',
  'x-account-id', 'x-company-id', 'x-razorpay-signature', 'x-razorpay-event-id', 'range', 'if-none-match', 'if-modified-since'];
const hopByHop = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'proxy-connection', 'trailer', 'te']);

const defaultTimeout = 30000;
// Local voice synthesis waits for the model before the first byte is written.
const speechTimeout = 600000;
// External translation can involve a reasoning model turn before returning text.
const translateTimeout = 120000;

function upstream(path, {method = 'GET', headers = {}, body, signal, timeout = defaultTimeout} = {}) {
  const destination = serverOrigin();
  // The HTTP origin and the origin-form request target are supplied separately.
  return new Promise((resolve, reject) => {
    const transport = destination.protocol === 'https:' ? https : http;
    const req = transport.request(destination, {method, path, headers, signal, timeout}, res => {
      const out = new Headers();
      for (const [key, value] of Object.entries(res.headers)) {
        if (value == null || hopByHop.has(key)) continue;
        for (const item of Array.isArray(value) ? value : [value]) out.append(key, item);
      }
      const noBody = method === 'HEAD' || [204, 205, 304].includes(res.statusCode);
      if (noBody) res.resume();
      resolve(new Response(noBody ? null : Readable.toWeb(res), {status:res.statusCode, headers:out}));
    });
    req.once('timeout', () => req.destroy(new Error('API timeout')));
    req.once('error', reject);
    if (body && typeof body.getReader === 'function') {
      // Node does not automatically frame streamed DELETE bodies. Preserve the
      // confirmation JSON without forwarding the browser's transfer headers.
      if (method === 'DELETE') req.setHeader('Transfer-Encoding','chunked');
      const stream = Readable.fromWeb(body);
      stream.once('error', error => req.destroy(error));
      req.once('close', () => stream.destroy());
      stream.pipe(req);
    } else req.end(body);
  });
}

async function relay(request, tenantOnly) {
  const url = new URL(request.url);
  const headers = {host:request.headers.get('host')};
  if (!headers.host) return new Response(null, {status:421});
  if (!tenantOnly) {
    for (const key of requestHeaders) {
      const value = request.headers.get(key);
      if (value != null) headers[key] = value;
    }
    // Enable only behind an ingress that replaces the client-provided forwarding header.
    if (process.env.TRUST_INGRESS_CLIENT_IP === 'true' && request.headers.has('x-forwarded-for')) {
      headers['x-forwarded-for'] = request.headers.get('x-forwarded-for');
    }
  }
  try {
    const timeout = /\/sia\/speech$/.test(url.pathname) ? speechTimeout
      : /\/sia\/translate$/.test(url.pathname) ? translateTimeout : defaultTimeout;
    return await upstream(url.pathname + url.search, {method:request.method, headers,
      body:tenantOnly ? undefined : request.body, signal:request.signal, timeout});
  } catch {
    return Response.json({error:{code:'API_UNAVAILABLE', message:'The server is unavailable. Please try again.'}},
      {status:502, headers:{'Cache-Control':'no-store'}});
  }
}

export const forwardRequest = request => relay(request, false);
export const forwardTenant = request => relay(request, true);

// Only published marketplace data uses this process-local anonymous identity. The
// signed-in browser cookie is never shared with it or cached in a rendered page.
let publicSession;
async function anonymousSession() {
  const origin = new URL(process.env.APP_ORIGIN);
  const res = await upstream('/api/auth/session', {headers:{host:origin.host}});
  if (!res.ok) throw Object.assign(new Error('The catalogue is unavailable.'), {status:res.status});
  const session = await res.json();
  const cookie = res.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ');
  if (!cookie || !session.csrfToken || session.user) throw new Error('Public session unavailable.');
  return {cookie, csrf:session.csrfToken};
}

export async function readPublic(path) {
  const query = marketplaceQuery(path);
  const origin = new URL(process.env.APP_ORIGIN);
  for (let attempt = 0; attempt < 2; attempt++) {
    const pending = publicSession ??= anonymousSession();
    let session;
    try { session = await pending; }
    catch (error) { if (publicSession === pending) publicSession = undefined; throw error; }
    const response = await upstream('/api/graphql', {method:'POST', headers:{
      host:origin.host, origin:origin.origin, 'content-type':'application/json', cookie:session.cookie, 'x-csrf-token':session.csrf
    }, body:JSON.stringify(query)});
    const result = await response.json();
    const error = result.error || result.errors?.[0];
    if (attempt === 0 && error?.code === 'CSRF_REJECTED') {
      if (publicSession === pending) publicSession = undefined;
      continue;
    }
    if (!response.ok || error) throw Object.assign(new Error(error?.message || 'This listing is unavailable.'),
      {status:error?.extensions?.status || response.status});
    return result.data.listing;
  }
}
