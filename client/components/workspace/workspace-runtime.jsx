'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createWorkspaceNavigation } from '../../lib/workspace-navigation';
import { Button, Skeleton } from '@heroui/react';
import { mountSignupLoading } from '../ui/signup-shell.jsx';
import { mountPublicMobileMenu } from '../ui/public-mobile-menu.jsx';

let boot;
function bootWorkspace() {
  window.mountSolarSignupLoading = mountSignupLoading;
  window.mountSolarPublicMobileMenu = mountPublicMobileMenu;
  window.loadSolarScreens = () => import('../ui/screens.jsx');
  window.loadSolarLandingSearch = () => import('../ui/landing-search.jsx');
  boot ??= import('../../generated/workspace.js').then(module => module.mountWorkspace());
  return boot;
}

export function WorkspaceRuntime() {
  const [startup, setStartup] = useState('loading');
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const previous = useRef();
  useEffect(() => {
    const navigation = window.SolarNavigation ??= createWorkspaceNavigation(router);
    const changed = () => { previous.current = navigation.hash; navigation.syncFragment(); };
    if (previous.current === undefined) changed();
    window.addEventListener('click', navigation.click);
    window.addEventListener('hashchange', changed);
    return () => {
      window.removeEventListener('click', navigation.click);
      window.removeEventListener('hashchange', changed);
    };
  }, [router]);
  useEffect(() => {
    const current = window.SolarNavigation.hash;
    if (previous.current === undefined || previous.current === current) return;
    let active = true;
    // Presenters synchronously mount portals. Notify them after React finishes committing the new route.
    queueMicrotask(() => {
      if (!active || window.SolarNavigation.hash !== current || previous.current === current) return;
      previous.current = current;
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    return () => { active = false; };
  }, [pathname, search]);
  useEffect(() => {
    let mounted = true;
    bootWorkspace().then(() => {
      if (mounted) setStartup('ready');
    }).catch(error => {
      if (process.env.NODE_ENV === 'development') console.error('Workspace startup failed', error);
      if (mounted) setStartup('failed');
    });
    return () => { mounted = false; };
  }, []);
  if (startup==='failed') return <div role="alert">
    <p>The workspace could not load. Check your connection and try again.</p>
    <Button variant="flat" onPress={() => location.reload()}>Reload</Button>
  </div>;
  if (startup==='loading' && /^\/(?:customer\/(?!login)|distributor\/(?!login)|platform(?:\/|$)|account\/preview)/.test(pathname)) {
    return <div className="dashboard-startup" role="status">
      <span className="sr-only">Loading workspace…</span>
      <Skeleton disableAnimation className="dashboard-startup-preview" aria-hidden="true"/>
    </div>;
  }
  return null;
}
