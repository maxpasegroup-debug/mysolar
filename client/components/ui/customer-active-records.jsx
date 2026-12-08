import {Button} from '@heroui/react';
import {Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';

export const visibleRecordCount = 5;

export function ActiveRecordViewport({scrollable, children}) {
  const viewport = useRef(null);
  const groups = useRef(null);

  useLayoutEffect(() => {
    if (!scrollable) return;
    const content = groups.current;
    const rows = Array.from(content.querySelectorAll('.cd-record-card')).slice(0, visibleRecordCount);
    const last = rows[rows.length - 1];
    const measure = () => {
      // Measure from the content origin so resizing also works halfway down the list.
      const height = last.getBoundingClientRect().bottom - content.getBoundingClientRect().top;
      viewport.current.style.maxHeight = Math.ceil(height) + 'px';
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [content, ...rows]) observer.observe(element);
    return () => observer.disconnect();
  }, [scrollable, children]);

  return <div className="cd-record-scroll" ref={viewport} tabIndex={scrollable ? 0 : undefined}
    role={scrollable ? 'group' : undefined} aria-labelledby={scrollable ? 'cd-records-title' : undefined}>
    <div className="cd-home-groups" ref={groups}>{children}</div>
  </div>;
}

export function MoreActiveRecords({section, initialIds, renderRecord}) {
  const sentinel = useRef(null);
  const [page, setPage] = useState({records: [], offset: initialIds.length, hasMore: true});
  const [status, setStatus] = useState('idle');
  const t = key => window.CustomerLocale.text(key);

  useEffect(() => {
    if (!page.hasMore || status !== 'idle' || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setStatus('loading');
    }, {root: sentinel.current.closest('.cd-record-scroll')});
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [page, status]);

  useEffect(() => {
    if (status !== 'loading') return;
    let active = true;
    const query = new URLSearchParams({section, offset: String(page.offset)});
    window.Account.api('/customer/experience/overview?' + query).then(({items, hasMore}) => {
      if (!active) return;
      const seen = new Set([...initialIds, ...page.records.map(record => record.id)]);
      const records = [...page.records, ...items.filter(record => !seen.has(record.id))];
      setPage({records, offset: page.offset + items.length, hasMore: hasMore && items.length > 0});
      setStatus('idle');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [status, page, section, initialIds]);

  const rows = useMemo(() => page.records.map(record =>
    <Fragment key={record.id}>{renderRecord(record)}</Fragment>
  ), [page.records, renderRecord]);

  return <>{rows}{page.hasMore &&
    <div ref={sentinel} className="cd-record-more">
      <Button size="sm" variant="flat" isLoading={status === 'loading'} onPress={() => setStatus('loading')}>
        {t(status === 'error' ? 'Try again' : 'Load more')}
      </Button>
    </div>
  }</>;
}
