import {forwardRequest} from '../../lib/ssr-functions.js';

const documents = new Set(['/healthz','/readyz','/solar-basics','/support','/legal','/terms','/privacy','/refunds',
  '/distributor-agreement','/branded-web','/grievances','/sitemap.xml','/robots.txt']);
export const dynamic = 'force-dynamic';
export async function GET(request) {
  const path = new URL(request.url).pathname;
  if (documents.has(path) || /^\/sites\/[a-f0-9-]{36}$/i.test(path)) return forwardRequest(request);
  return new Response('Page not found.', {status:404});
}
export const HEAD = GET;
