import {createContext, useContext, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Button, Skeleton, TableCell, TableRow} from '@heroui/react';

import {adminPaginationTarget} from '../../lib/workspace-navigation.js';

const PageLoading = createContext(null);
export const useAdminPageLoading = () => useContext(PageLoading);

export function updateAdminPage(previous, next) {
  const region = document.querySelector('[data-admin-page-view]');
  if (!region || !previous || !next) return false;
  if (previous === next) return region.dataset.adminPageView === next.slice(1).split('?')[0];
  const page = adminPaginationTarget(previous, next, region.dataset.adminPageView);
  if (page === null) return false;
  region.dispatchEvent(new CustomEvent('admin-page-request', {detail:page}));
  return true;
}

export function AdminPageResults({source, renderChildren}) {
  const host = useRef(null);
  const [current, setCurrent] = useState(source);
  const content = useMemo(() => renderChildren(current), [current, renderChildren]);
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);
  const [path] = useState(() => (window.SolarNavigation ?? location).hash.slice(1).split('?')[0]);

  useLayoutEffect(() => {
    const region = host.current;
    let active;
    async function request(event) {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const page = event.detail;
      const {total, pageSize} = region.dataset;
      const count = Math.max(0, Math.min(Number(pageSize), Number(total) - (page-1)*Number(pageSize)));
      setError(null);
      setPending({page, count});
      try {
        const html = await window.Account.loadResourcePage(path, page, controller.signal);
        if (controller.signal.aborted) return;
        const template = document.createElement('template');
        template.innerHTML = html;
        const results = template.content.querySelector('[data-admin-paged]');
        if (!results) throw new Error('The server returned an incomplete page.');
        setCurrent(results);
        const totalLabel = region.closest('main')?.querySelector('.company-review-total strong');
        if (totalLabel) totalLabel.textContent = Number(results.dataset.total).toLocaleString();
        const viewport = region.querySelector('.platform-table-viewport,.table-scroll,.table-wrap');
        if (viewport) viewport.scrollTop = 0;
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (!window.Account.user) {
          void window.Account.refresh();
          return;
        }
        setError({page, message:failure.message});
      } finally {
        if (!controller.signal.aborted) setPending(null);
      }
    }
    region.addEventListener('admin-page-request', request);
    return () => {
      active?.abort();
      region.removeEventListener('admin-page-request', request);
    };
  }, [path]);

  const page = current.dataset.page;
  return <div ref={host} data-admin-page-view={path} data-page={page} data-total={current.dataset.total}
    data-page-size={current.dataset.pageSize} aria-busy={Boolean(pending)}>
    <span className="sr-only" role="status">{pending ? 'Loading page '+pending.page : 'Page '+page}</span>
    {error && <div role="alert">Couldn’t load page {error.page}. Showing page {page}. {error.message}{' '}
      <Button size="sm" variant="flat" onPress={() => host.current.dispatchEvent(new CustomEvent('admin-page-request',{detail:error.page}))}>Try again</Button>
    </div>}
    <PageLoading.Provider value={pending}>{content}</PageLoading.Provider>
  </div>;
}

export function pageSkeletonRows(count, columns) {
  return Array.from({length:count}, (_,row) =>
    <TableRow key={'loading-'+row} data-page-skeleton-row="" textValue="Loading record">
      {Array.from({length:columns}, (_,column) =>
        <TableCell key={column}><Skeleton aria-hidden="true" className="admin-page-skeleton-line"/></TableCell>)}
    </TableRow>);
}

export function AdminPageCards({children, ...props}) {
  const pending = useAdminPageLoading();
  return <div {...props}>{pending ? Array.from({length:pending.count}, (_,i) =>
    <Skeleton key={i} data-page-skeleton-row="" aria-hidden="true" className="admin-page-skeleton-card"/>) : children}</div>;
}
