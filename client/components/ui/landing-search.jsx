'use client';

import {Button, Input} from '@heroui/react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';

import {LandingProductDeck} from './landing-product-deck.jsx';

export {mountLandingFeatures} from './landing-features.jsx';

function mountSearchField(host) {
  if (host.matches(':focus-within')) return;
  const value = host.querySelector('input').value;
  const root = createRoot(host);
  flushSync(() => root.render(<>
    <Input type="search" name="search" aria-label="Search solar products" placeholder="Search solar products"
      enterKeyHint="search" defaultValue={value} maxLength={100} classNames={{base:'lp-search-field'}} variant="flat" disableAnimation/>
    <Button isIconOnly type="submit" radius="full" aria-label="Search catalogue" disableRipple>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
    </Button>
  </>));
  return () => root.unmount();
}

export function mountLandingSearch(form, categories) {
  const unmountField = mountSearchField(form.querySelector('.lp-search-controls'));
  const host = form.closest('.lp-category-explorer').querySelector('[data-lp-deck-host]');
  const selected = host.querySelector('[aria-selected=true]').dataset.lpCategory;
  const hadFocus = host.contains(document.activeElement);
  const root = createRoot(host);
  flushSync(() => root.render(<LandingProductDeck categories={categories}
    initialIndex={categories.findIndex(category => category.key === selected)}/>));
  if (hadFocus) host.querySelector('.lp-product-deck').focus({preventScroll:true});
  return () => {
    unmountField?.();
    root.unmount();
  };
}
