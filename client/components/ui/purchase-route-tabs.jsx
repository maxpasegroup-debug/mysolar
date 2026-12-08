'use client';

import {useLayoutEffect, useRef} from 'react';
import {Button} from '@heroui/react';
import {animate, motion, motionValue, useReducedMotion} from 'framer-motion';

// The presenter remounts its portals when a list finishes loading. Keep the in-flight
// position with the route strip so its new marker can continue from the same frame.
function stripState() {
  return {position:motionValue(0), paths:[], scrollLeft:0};
}
const strips = {purchase:stripState(), operations:stripState()};
const slide = {duration:0.28, ease:[0.22,1,0.36,1]};

function moveIndicator(strip, path, index, instant) {
  if (instant) strip.position.jump(index);
  else if (path !== strip.target) animate(strip.position, index, slide);
  strip.target = path;
}

function stopPan(strip) {
  strip.pan?.stop();
  strip.pan = undefined;
}

export function leavePurchaseTabs(nextPath) {
  for (const strip of Object.values(strips)) {
    if (strip.paths.includes(nextPath)) continue;
    strip.position.stop();
    stopPan(strip);
    strip.paths = [];
    strip.path = undefined;
    strip.target = undefined;
    strip.scrollLeft = 0;
  }
}

export function PurchaseRouteTabs({links, path, pressEvents, variant = 'purchase'}) {
  const reduced = useReducedMotion();
  const current = links.findIndex(link => link.path === path);
  const viewport = useRef(null);
  const strip = strips[variant];
  useLayoutEffect(() => {
    if (current < 0) return;
    const paths = links.map(link => link.path);
    const sameStrip = paths.length === strip.paths.length && paths.every((value, index) => value === strip.paths[index]);
    const changed = path !== strip.path;
    moveIndicator(strip, path, current, reduced || !sameStrip);
    strip.paths = paths;
    strip.path = path;

    // Only scroll the link strip. The document keeps its own navigation and focus position.
    const scroller = viewport.current;
    if (!scroller) return;
    strip.viewport = scroller;
    scroller.scrollLeft = strip.scrollLeft;
    if (changed || !sameStrip || reduced) {
      stopPan(strip);
      const active = scroller.querySelector('[aria-current="page"]').getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      const delta = Math.min(active.left - bounds.left, 0) + Math.max(active.right - bounds.right, 0);
      const target = scroller.scrollLeft + delta;
      if (Math.abs(delta) > 1) {
        if (reduced || !sameStrip) {
          scroller.scrollLeft = target;
          strip.scrollLeft = scroller.scrollLeft;
        } else {
          strip.pan = animate(scroller.scrollLeft, target, {...slide, onUpdate(value) {
            strip.scrollLeft = value;
            if (strip.viewport) strip.viewport.scrollLeft = value;
          }, onComplete() {strip.pan = undefined;}});
        }
      }
    }
    return () => {strip.viewport = undefined;};
  },[current, links, path, reduced, strip]);

  function previewSelection(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const anchor = event.target.closest('a[href]');
    const index = links.findIndex(link => link.href === anchor?.getAttribute('href'));
    if (index >= 0) moveIndicator(strip, links[index].path, index, reduced);
  }

  const tabs = <div className="purchase-route-tabs" data-purchase-route-tabs={variant === 'operations' ? variant : ''} style={{'--tab-count':links.length}}
    onClickCapture={variant === 'operations' ? previewSelection : undefined}>
    {current >= 0 && <motion.span aria-hidden="true" data-purchase-tab-indicator=""
      style={{'--tab-position':strip.position}}/>}
    {links.map(link => <Button key={link.href} {...pressEvents} as="a" href={link.href} role="link"
      aria-current={link.path === path ? 'page' : undefined}
      className="purchase-route-tab" radius="full" variant="light" disableRipple>
      {link.content}
    </Button>)}
  </div>;
  if (variant !== 'operations') return tabs;
  return <div className="operations-tabs-viewport" ref={viewport}
    onScroll={event => {if (!strip.pan) strip.scrollLeft = event.currentTarget.scrollLeft;}}
    onPointerDown={() => stopPan(strip)} onWheel={() => stopPan(strip)}>
    {tabs}
  </div>;
}
