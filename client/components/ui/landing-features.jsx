'use client';

import {createRoot} from 'react-dom/client';
import {createPortal, flushSync} from 'react-dom';
import {Button, Link} from '@heroui/react';
import {ArrowRight} from 'lucide-react';
import {FeatureWire} from './landing-feature-wire.jsx';
import {JourneyRoad} from './landing-journey-road.jsx';
import {LandingAudiences} from './landing-audiences.jsx';
import {OwnerAssistant} from './landing-owner-assistant.jsx';
import {CustomerAssistant} from './customer-assistant.jsx';
import {SupportMascot} from './vceo-mascot.jsx';

function Arrow() {
  return <ArrowRight aria-hidden="true" size={18} strokeWidth={1.6}/>;
}

function mountLandingActions(page,actions) {
  const roots=[];
  for (const host of page.querySelectorAll('[data-ds-pause-slot],[data-ds-retry-slot],[data-ds-link-slot],[data-lp-business-link],[data-lp-browse-link]')) {
    const original=host.firstElementChild;
    const root=createRoot(host);
    const label=original.textContent.trim();
    const focused=original===document.activeElement;
    const key=original.hasAttribute('data-ds-pause') ? 'pause' : 'retry';
    const control=original.tagName==='A'
      ? <Link href={original.getAttribute('href')} className={original.className}>{label}<Arrow/></Link>
      : <Button type="button" variant="light" disableRipple data-ds-enhanced="" onPress={actions[key]} hidden={original.hidden}
          {...(key==='pause' ? {'data-ds-pause':'','aria-controls':'ds-brand-belt','aria-pressed':original.getAttribute('aria-pressed')}
                            : {'data-ds-retry':'',className:'ds-retry'})}>{label}</Button>;
    flushSync(()=>root.render(control));
    if (focused) host.firstElementChild?.focus({preventScroll:true});
    roots.push(root);
  }
  return ()=>roots.forEach(root=>root.unmount());
}

export function mountLandingFeatures(page, guideActions, audiences, journeySteps) {
  const unmountActions=mountLandingActions(page,guideActions);
  const roleHost=page.querySelector('[data-lp-role-host]');
  const focusedRole=roleHost.contains(document.activeElement) ? document.activeElement.closest('[data-role]')?.dataset.role : null;
  const grid = page.querySelector('.lp-value-grid');
  const wire = createRoot(grid.querySelector('.lp-cable-layer'));
  const road = createRoot(page.querySelector('[data-lp-road-host]'));
  const roles=createRoot(roleHost);
  const assistantHost=page.querySelector('[data-lp-assistant]');
  const dashboard=assistantHost.querySelector('a');
  const focusedDashboard=dashboard===document.activeElement;
  const assistant=createRoot(assistantHost);
  flushSync(() => {
    wire.render(<FeatureWire grid={grid}/>);
    road.render(<JourneyRoad steps={journeySteps}/>);
    roles.render(<LandingAudiences audiences={audiences} initialIndex={Math.max(0,audiences.findIndex(role=>role.key===focusedRole))}/>);
    assistant.render(<>
      <OwnerAssistant href={dashboard.getAttribute('href')} action={dashboard.textContent}/>
      {createPortal(<CustomerAssistant landing path="/">
        <SupportMascot/>
      </CustomerAssistant>, document.body)}
    </>);
  });
  if (focusedRole) roleHost.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});
  if (focusedDashboard) assistantHost.querySelector('a')?.focus({preventScroll:true});
  return () => {
    wire.unmount();
    road.unmount();
    roles.unmount();
    assistant.unmount();
    unmountActions();
  };
}
