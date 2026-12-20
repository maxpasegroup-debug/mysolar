'use client';

import {createContext, useContext, useEffect, useId, useState} from 'react';
import {Button} from '@heroui/react';
import {motion, useReducedMotion} from 'framer-motion';
import {
  BadgeCheck, Bell, Building2, ChartNoAxesCombined, Handshake, History, Landmark, Layers,
  ListChevronsDownUp, MapPinned, Palette, PanelsTopLeft, ReceiptIndianRupee, ScrollText,
  ShieldCheck, Store, UserRoundCog, UsersRound, Workflow
} from 'lucide-react';

export const RailContext = createContext(null);

// Use the destination so translated labels and role-specific ordering keep the same icons.
const moreIcons = new Map([
  ['/distributor/team', UsersRound],
  ['/distributor/setup', Building2],
  ['/distributor/settings', UserRoundCog],
  ['/distributor/public-profile', Store],
  ['/distributor/service-areas', MapPinned],
  ['/distributor/accounts', ReceiptIndianRupee],
  ['/distributor/payables', ScrollText],
  ['/distributor/reports', ChartNoAxesCombined],
  ['/distributor/audit', History],
  ['/distributor/partners', Handshake],
  ['/distributor/funding', Landmark],
  ['/distributor/branding', Palette],
  ['/distributor/website', PanelsTopLeft],
  ['/distributor/white-label', Workflow],
  ['/distributor/subscription', BadgeCheck],
  ['/distributor/activate', Layers],
  ['/distributor/notifications', Bell],
  ['/account-security', ShieldCheck]
]);

export function BusinessMoreIcon({path}) {
  const Icon = moreIcons.get(path) ?? ListChevronsDownUp;
  return <Icon className="icon" aria-hidden="true"/>;
}

export function SidebarGroup({title,summary,children,className='',defaultOpen=false,current,onToggle}) {
  const rail = useContext(RailContext);
  const compact = rail?.compact && !rail.side.hasAttribute('data-drawer');
  const [open,setOpen] = useState(()=>!compact && (defaultOpen || !!current));
  const region = useId();
  const reduced = useReducedMotion();
  useEffect(()=>{
    if (compact) setOpen(false);
    else if (current) setOpen(true);
  },[compact,current]);
  function toggle() {
    if (compact) rail.changeWidth(false);
    const next = compact || !open;
    onToggle?.(next);
    setOpen(next);
  }
  return <div className={`workspace-nav-group ${className}`}>
    <Button type="button" fullWidth variant="light" radius="sm" className="solar-menu-trigger"
      title={title} aria-expanded={open} aria-controls={region} onPress={toggle}>
      {summary}
      <span aria-hidden="true" className="solar-menu-chevron"/>
    </Button>
    <motion.div id={region} className="solar-menu-panel" inert={!open} aria-hidden={!open}
      initial={false} animate={{gridTemplateRows:open?'1fr':'0fr'}}
      transition={{duration:reduced?0:0.22,ease:[0.25,0.8,0.25,1]}}>
      <div><div className="solar-menu-items">{children}</div></div>
    </motion.div>
  </div>;
}
