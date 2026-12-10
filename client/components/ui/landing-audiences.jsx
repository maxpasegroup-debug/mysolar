'use client';

import {useEffect, useRef, useState} from 'react';
import {Button, Link} from '@heroui/react';

export function LandingAudiences({audiences, initialIndex = 0}) {
  const [selected, setSelected] = useState(initialIndex);
  const showcase = useRef(null);
  const tabs = useRef(null);
  const [canCycle, setCanCycle] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [orientation, setOrientation] = useState('vertical');
  useEffect(() => {
    const compact = matchMedia('(max-width:950px)');
    const sync = () => setOrientation(compact.matches ? 'horizontal' : 'vertical');
    sync();
    compact.addEventListener('change', sync);
    return () => compact.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (!window.IntersectionObserver) return;
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    let inView = false;
    const sync = () => setCanCycle(inView && !document.hidden && !preference.matches);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= .35;
      sync();
    }, {threshold:.35});
    observer.observe(showcase.current);
    document.addEventListener('visibilitychange',sync);
    preference.addEventListener('change',sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange',sync);
      preference.removeEventListener('change',sync);
    };
  }, []);
  useEffect(() => {
    if (!canCycle || focused || hovered || audiences.length < 2) return;
    const timer = window.setTimeout(() => setSelected(i => (i + 1) % audiences.length),6000);
    return () => window.clearTimeout(timer);
  }, [selected,canCycle,focused,hovered,audiences.length]);
  function position(index) {
    const ahead = (index - selected + audiences.length) % audiences.length;
    if (!ahead) return 'current';
    return ahead <= audiences.length / 2 ? 'next' : 'previous';
  }
  function navigate(event) {
    const offsets = {ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1};
    let next;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = audiences.length - 1;
    else if (event.key in offsets) next = (selected + offsets[event.key] + audiences.length) % audiences.length;
    else return;
    event.preventDefault();
    setSelected(next);
    tabs.current.children[next].focus({preventScroll:true});
  }
  return <div className="lp-role-showcase" data-role={audiences[selected].key} ref={showcase}
    onFocus={() => setFocused(true)} onBlur={event => setFocused(event.currentTarget.contains(event.relatedTarget))}
    onPointerOver={event => setHovered(event.pointerType === 'mouse' && !!event.target.closest('a,button'))}
    onPointerLeave={() => setHovered(false)}>
    <div key={selected} className="lp-role-rings" aria-hidden="true"/>
    <div className="lp-role-options" ref={tabs} role="tablist" aria-label="Choose your solar audience"
      aria-orientation={orientation} onKeyDown={navigate}>
      {audiences.map((role, i) => <Button key={role.key} type="button" role="tab" variant="light"
        className="lp-role-option" disableRipple disableAnimation id={'lp-role-tab-' + role.key}
        aria-controls={'lp-role-panel-' + role.key} aria-selected={selected === i} tabIndex={selected === i ? 0 : -1}
        onPress={() => setSelected(i)}>
        <img src={role.image} width="64" height="48" alt="" decoding="async"/>
        <span>{role.name}</span>
      </Button>)}
    </div>
    <div className="lp-role-panels">
      {audiences.map((role, i) => <div key={role.key} className="lp-role-panel" role="tabpanel"
        id={'lp-role-panel-' + role.key} aria-labelledby={'lp-role-tab-' + role.key}
        aria-hidden={selected !== i} inert={selected !== i} data-position={position(i)}>
        <p className="lp-role-label">{role.label}</p>
        <h3>{role.headline[0]}<br/>{role.headline[1]}</h3>
        <p className="lp-role-description">{role.description}</p>
        <Link className="lp-role-cta" href={role.href}>{role.action}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h15m-5-5 5 5-5 5"/></svg>
        </Link>
      </div>)}
    </div>
    <div className="lp-role-art" aria-hidden="true">
      {audiences.map((role, i) => <img key={role.key} src={role.image} width="660" height="500" alt="" decoding="async"
        data-position={position(i)}/>)}
    </div>
  </div>;
}
