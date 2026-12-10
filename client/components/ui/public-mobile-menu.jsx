'use client';

import {Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Link, Select, SelectItem} from '@heroui/react';
import {animate} from 'framer-motion/dom/mini';
import {createPortal, flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {SvgGraphic} from './svg-graphic.jsx';

function content(node) {
  return Array.from(node.childNodes, (child, index) => {
    if (child.localName === 'svg') return <SvgGraphic key={index} node={child}/>;
    if (child.localName === 'span') return <span key={index} className={child.className}
      aria-hidden={child.getAttribute('aria-hidden') || undefined}>{content(child)}</span>;
    if (child.localName === 'strong') return <strong key={index}>{content(child)}</strong>;
    if (child.localName === 'small') return <small key={index}>{content(child)}</small>;
    return child.textContent;
  });
}

const bubble = event => event.continuePropagation();

function DrawerControl({fallback, change, toggleGroup, startJourney, openLogins, closeJourney}) {
  const loginTrigger = fallback.hasAttribute('data-ph-logins');
  const animateControl = loginTrigger || fallback.hasAttribute('data-ph-dismiss') || fallback.hasAttribute('data-ph-start') || fallback.matches('.ph-choice, .ph-secondary-link');
  const props = {className:fallback.className, id:fallback.id || undefined};
  for (const {name, value} of fallback.attributes) {
    if (name.startsWith('aria-') || name.startsWith('data-')) props[name] = value;
  }
  if (fallback.localName === 'a') {
    return <Link {...props} color="foreground" href={fallback.getAttribute('href')} disableAnimation={!animateControl}
      onPressStart={bubble} onPressEnd={bubble} onPress={bubble}>{content(fallback)}</Link>;
  }
  function activate({target}) {
    if (target.hasAttribute('data-ph-group')) toggleGroup(target);
    else if (target.hasAttribute('data-ph-start')) startJourney(target);
    else if (target.hasAttribute('data-ph-logins')) openLogins(target);
    else if (target.hasAttribute('data-ph-dismiss')) closeJourney();
    else change(target.hasAttribute('data-ph-mobile'));
  }
  return <Button {...props} type="button" variant="light" disableAnimation={!animateControl} disableRipple={!loginTrigger}
    data-ph-enhanced="" onPress={activate}>{content(fallback)}</Button>;
}

function LoginDropdown({fallback}) {
  const trigger = fallback.querySelector('button');
  return <Dropdown placement="bottom-end" offset={10} classNames={{content:'ph-login-dropdown'}}>
    <DropdownTrigger>
      <Button type="button" className="ph-login" id={trigger.id} variant="light" radius="full">
        {content(trigger)}
      </Button>
    </DropdownTrigger>
    <DropdownMenu aria-label={trigger.textContent.trim()}>
      {Array.from(fallback.querySelectorAll('a'), item => {
        const href = item.getAttribute('href');
        return <DropdownItem key={href} href={href} textValue={item.textContent.trim()}
          classNames={{title:'ph-login-item-title'}}
          startContent={<span className="ph-login-item-icon"><SvgGraphic node={item.querySelector('svg')}/></span>}>{item.textContent.trim()}</DropdownItem>;
      })}
    </DropdownMenu>
  </Dropdown>;
}

function HeaderLanguage({fallback, host}) {
  const select = fallback.querySelector('select');
  const label = select.getAttribute('aria-label');
  return <Select aria-label={label} defaultSelectedKeys={[select.value]} disallowEmptySelection
    onSelectionChange={keys => {
      const code = Array.from(keys)[0];
      if (code && code !== select.value) {
        select.value = code;
        queueMicrotask(() => window.setInterfaceLanguage(code));
      }
    }}
    classNames={{base:'ph-language-select', trigger:'ph-language-trigger', value:'ph-language-value'}}
    popoverProps={{portalContainer:host, placement:'bottom-end', classNames:{content:'ph-language-list'}}}>
    {Array.from(select.options, option => <SelectItem key={option.value}>{option.textContent}</SelectItem>)}
  </Select>;
}

function mountControls(header, change, actions) {
  const selector = window.matchMedia('(max-width: 999px)').matches
    ? '[data-ph-language-slot], [data-ph-open-slot], [data-ph-access-slot], [data-ph-close-slot], [data-ph-drawer-control]'
    : '[data-ph-language-slot], .ph-actions [data-ph-drawer-control]';
  const hosts = [...header.querySelectorAll(selector + ', [data-ph-login-slot]')].filter(host =>
    !host.parentElement.closest('[data-ph-login-slot]'));
  hosts.push(...document.querySelectorAll('#ph-journey [data-ph-drawer-control]'));
  const slots = Array.from(hosts, host => ({host, fallback:host.firstElementChild}));
  const focused = slots.find(({fallback}) => fallback === document.activeElement);
  const root = createRoot(document.createElement('div'));
  for (const {fallback} of slots) fallback.remove();
  flushSync(() => root.render(slots.map(({host, fallback}, index) => createPortal(
    host.hasAttribute('data-ph-login-slot') ? <LoginDropdown fallback={fallback}/> :
    host.hasAttribute('data-ph-language-slot') ? <HeaderLanguage fallback={fallback} host={host}/> :
      <DrawerControl fallback={fallback} change={change} {...actions}/>, host, String(index)
  ))));
  if (focused && !focused.host.closest('[inert]')) focused.host.firstElementChild.focus({preventScroll:true});
  return () => {
    const active = slots.find(({host}) => host.contains(document.activeElement));
    for (const {host, fallback} of slots) {
      // The header also controls expansion through Escape, arrows and route changes.
      if (fallback.hasAttribute('aria-expanded')) {
        fallback.setAttribute('aria-expanded', host.firstElementChild.getAttribute('aria-expanded'));
      }
    }
    root.unmount();
    for (const {host, fallback} of slots) host.append(fallback);
    if (active && !active.host.closest('[inert]')) active.fallback.focus({preventScroll:true});
  };
}

export function mountPublicMobileMenu(header, change, actions) {
  const panel = header.querySelector('#ph-navigation');
  const scrim = header.querySelector('.ph-scrim');
  const unmountControls = mountControls(header, change, actions);
  let running = [];

  function reset() {
    for (const animation of running) animation.cancel();
    running = [];
    panel.style.removeProperty('transform');
    scrim.style.removeProperty('opacity');
  }

  function play(open, fromEdge, done) {
    const offscreen = 'translateX(100%)';
    const onscreen = 'translateX(0%)';
    const startTransform = fromEdge && open ? offscreen : getComputedStyle(panel).transform;
    const startOpacity = fromEdge && open ? 0 : Number(getComputedStyle(scrim).opacity);
    reset();
    if (!panel.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done();
      return;
    }
    const timing = {
      duration: open ? .36 : .26,
      ease: open ? [.22, 1, .36, 1] : [.4, 0, .7, .3]
    };
    const animations = [
      animate(panel, {transform: [startTransform, open ? onscreen : offscreen]}, timing),
      animate(scrim, {opacity: [startOpacity, open ? 1 : 0]}, timing)
    ];
    running = animations;
    Promise.all(animations.map(animation => animation.finished)).then(() => {
      if (running !== animations) return;
      reset();
      done();
    });
  }

  return {
    play,
    reset,
    destroy() {
      reset();
      unmountControls();
    }
  };
}
