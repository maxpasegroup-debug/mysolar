import {useSyncExternalStore} from 'react';

const compactScreen = '(max-width: 650px)';
function subscribeScreen(callback) {
  const screen = window.matchMedia(compactScreen);
  screen.addEventListener('change', callback);
  return () => screen.removeEventListener('change', callback);
}

export function useCompactTable() {
  return useSyncExternalStore(subscribeScreen, () => window.matchMedia(compactScreen).matches, () => false);
}
