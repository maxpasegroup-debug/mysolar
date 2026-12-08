import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { readPublic } from '../../lib/ssr-functions';

export function publicPageHref(path, page, search) {
  const query = new URLSearchParams();
  if (search) query.set('search', search);
  if (page > 1) query.set('page', String(page));
  return query.size ? path + '?' + query : path;
}

export async function listingPage(endpoint, path, searchParams) {
  const params = await searchParams;
  const search = typeof params.search === 'string' ? params.search.trim().slice(0, 120) : '';
  const page = typeof params.page === 'string' && /^\d{1,5}$/.test(params.page) ? Math.max(1, Math.min(10000, Number(params.page))) : 1;
  const data = await readPublic(publicPageHref(endpoint, page, search));
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (page > pages) redirect(publicPageHref(path, pages, search));
  return { data, pages, search, page };
}

export const publishedListing = cache(async function publishedListing(endpoint, slug) {
  if (typeof slug !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(slug)) notFound();
  try { return await readPublic(endpoint + '/' + slug); }
  catch (error) { if (error.status === 404) notFound(); throw error; }
});
