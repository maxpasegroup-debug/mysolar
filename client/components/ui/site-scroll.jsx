'use client';

import {useEffect} from 'react';
import {enableWorkspaceScroll} from './workspace-scroll.js';

export function SiteScroll() {
  useEffect(enableWorkspaceScroll, []);
  return null;
}
