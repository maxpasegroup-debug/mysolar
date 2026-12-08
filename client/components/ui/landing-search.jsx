'use client';

import {Button, Input} from '@heroui/react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

export {mountLandingFeatures} from './landing-features.jsx';

export function mountLandingSearch(host) {
  if (host.matches(':focus-within')) return;
  const value = host.querySelector('input').value;
  const root = createRoot(host);
  flushSync(() => root.render(<>
    <svg className="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
    <Input type="search" name="search" aria-label="Search solar products" placeholder="Search solar products"
      defaultValue={value} maxLength={100} classNames={{base:'lp-search-field'}} variant="flat" disableAnimation/>
    <Button type="submit" radius="full" disableRipple>
      Explore solar <svg className="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h15m-5-5 5 5-5 5"/></svg>
    </Button>
  </>));
  return () => root.unmount();
}
