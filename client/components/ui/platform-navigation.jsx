'use client';

import {Button, Select, SelectItem, SelectSection} from '@heroui/react';

export function PlatformNavigation({nav, children, pressEvents}) {
  const groups = Array.from(nav.querySelectorAll('.platform-nav-group'), group => ({
    name: group.querySelector('p').textContent,
    links: Array.from(group.querySelectorAll('a'), a => ({href:a.hash, label:a.textContent}))
  }));
  const active = nav.querySelector('[aria-current="page"]')?.hash;
  return <>
    <div className="platform-nav-compact">
      <Select aria-label="Admin section" selectedKeys={active ? [active] : []} disallowEmptySelection
        placeholder="Choose a section" variant="flat" radius="full" isVirtualized={false}
        popoverProps={{classNames:{content:'platform-nav-options'}}}
        classNames={{trigger:'platform-nav-trigger'}} onSelectionChange={keys=>{
          const target = Array.from(keys)[0];
          if (target && target !== active) (window.SolarNavigation || window.location).hash = target;
        }}>
        {groups.map(group=><SelectSection key={group.name} title={group.name}>
          {group.links.map(item=><SelectItem key={item.href}>{item.label}</SelectItem>)}
        </SelectSection>)}
      </Select>
      <Button type="button" variant="flat" radius="full" data-account-action="logout" {...pressEvents}>Sign out</Button>
    </div>
    <div className="platform-nav-wide">{children}</div>
  </>;
}
