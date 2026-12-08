import {useSyncExternalStore} from 'react';

function subscribe(onChange) {
  window.addEventListener('product-comparison-change', onChange);
  return () => window.removeEventListener('product-comparison-change', onChange);
}

const readSelection = () => window.SolarMarketplace.comparisonKey();
const emptySelection = () => '';

export function useProductComparison() {
  const selection = useSyncExternalStore(subscribe, readSelection, emptySelection);
  return selection ? selection.split(',') : [];
}
