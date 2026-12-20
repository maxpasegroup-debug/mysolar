import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { forwardTenant } from './lib/ssr-functions';
import { isWorkspacePath } from './lib/workspace-navigation';
import { publicImageHosts } from './lib/image-hosts.mjs';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
const authority = /^(?:\[[a-f\d:]+\]|[a-z\d.-]+)(?::\d{1,5})?$/i;

function pagePolicy(nonce) {
  const development = process.env.NODE_ENV === 'development';
  const imageOrigins = publicImageHosts().map(host => 'https://' + host);
  return [
    "default-src 'self'",
    ["script-src", "'self'", "'nonce-" + nonce + "'", ...(development ? ["'unsafe-eval'"] : [])].join(' '),
    "style-src 'self' 'unsafe-inline'",
    ["img-src", "'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', ...imageOrigins].join(' '),
    "font-src 'self'", "media-src 'self' blob:", "connect-src 'self'",
    "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'",
    "form-action 'self'", "frame-ancestors 'none'", "frame-src 'self' blob: https://www.openstreetmap.org"
  ].join('; ');
}

export async function proxy(request) {
  const host = request.headers.get('host');
  // The Next image optimizer reads local files with a headerless internal request.
  // Only public raster files can take this path. The outer image request still checks Host.
  if (!host && ['GET','HEAD'].includes(request.method) &&
      /^\/(?:assets|_next\/static\/media)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:avif|gif|ico|jpe?g|png|webp)$/i.test(request.nextUrl.pathname)) {
    return NextResponse.next();
  }
  if (!host || !authority.test(host)) return new Response('This address is unavailable.', { status: 421 });
  const configured = new URL(process.env.APP_ORIGIN || 'http://localhost:3000');
  let hostname;
  try { hostname = new URL('http://' + host).hostname; }
  catch { return new Response('This address is unavailable.', { status: 421 }); }
  const local = process.env.NODE_ENV !== 'production' && loopback.has(configured.hostname) && loopback.has(hostname);
  if (host.toLowerCase() !== configured.host && !local) {
    if (hostname === configured.hostname || loopback.has(hostname)) return new Response('This address is unavailable.', { status: 421 });
    return forwardTenant(request);
  }

  const pathname = request.nextUrl.pathname;
  // Old entry links retain their query and browser fragment through the redirect.
  const retiredDashboard = /^\/(?:workspace\/)?customer\/dashboard\/?$/.test(pathname);
  if (pathname === '/index.html' || retiredDashboard) {
    const target = new URL(retiredDashboard ? '/customer/home' : '/', configured);
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target, 308);
  }
  if (local && hostname !== configured.hostname && new URL('http://' + host).port === configured.port
      && ['GET','HEAD'].includes(request.method) && request.headers.get('sec-fetch-mode') === 'navigate') {
    const target = new URL(configured);
    target.pathname = pathname;
    target.search = request.nextUrl.search;
    return NextResponse.redirect(target, 307);
  }

  const headers = new Headers(request.headers);
  headers.delete('forwarded');
  headers.delete('x-forwarded-host');
  headers.delete('x-nonce');
  headers.delete('content-security-policy');
  // Only Next documents need per-response script nonces. Route handlers retain the API's headers.
  const document = isWorkspacePath(request.nextUrl.pathname) || /^\/(?:$|index\.html$|catalogue\/?$|(?:companies|products)(?:\/[^/]+)?\/?$)/.test(request.nextUrl.pathname);
  const nonce = document ? randomBytes(18).toString('base64') : null;
  const policy = nonce && pagePolicy(nonce);
  if (nonce) {
    headers.set('x-nonce', nonce);
    headers.set('content-security-policy', policy);
  }
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('referrer-policy', 'no-referrer');
  response.headers.set('x-frame-options', 'DENY');
  if (policy) response.headers.set('content-security-policy', policy);
  if (configured.protocol === 'https:') response.headers.set('strict-transport-security', 'max-age=31536000');
  return response;
}
