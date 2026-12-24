'use client';

import {useContext,useEffect,useId,useRef,useState} from 'react';
import {Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger} from '@heroui/react';
import {motion,useReducedMotion} from 'framer-motion';
import {ArrowUpRight,Bot,Building2,ChevronDown,CornerDownRight,Ellipsis,Globe,Layers,
  LockKeyhole,PanelsTopLeft,Rocket,Settings,Store,UserRoundCog,Workflow} from 'lucide-react';
import {ownerSections} from '../../../shared/owner-workspace.js';
import {RailContext} from './sidebar-group.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {DistributorAccountMenu} from './home-company-menu.jsx';
import {useInterfaceLanguage} from './interface-language.js';
import {ui} from './vceo-copy.js';

const sectionIcons={talk:UmmukulsuAvatar,marketplace:Store,autopilot:Workflow,ceo:Bot,booster:Rocket};
const pathOf=entry=>entry.path?.split('?')[0];
const targetOf=entry=>entry.path || '/distributor/vceo?view='+entry.view;

function displayPlan(account){
  const access=account.activeCompany?.osAccess;
  if(access?.managed && !access.unlocked)return 'Free';
  if(access?.status==='trial')return 'Trial';
  if(access?.planName)return access.planName.replace(/\s+plan$/i,'');
  // Legacy, unmetered workspaces have no billing contract. This default
  // controls the reference menu's plan indicators only.
  return access?.unlocked ? 'Starter' : 'Free';
}

function PlanMenu({account,allowed,open}){
  const plan=displayPlan(account);
  const options=[
    ['Plan & access','/distributor/subscription',Layers],
    ['Company setup','/distributor/setup',Building2],
    ['Profile & settings','/distributor/settings',UserRoundCog],
    ['Workspace settings','settings',Settings],
    ['Business overview','/distributor/dashboard?view=business',PanelsTopLeft]
  ].filter(([,target])=>!target.startsWith('/') || allowed({path:target}));
  return <div className="owner-plan">
    <Layers size={15} strokeWidth={1.7} aria-hidden="true"/>
    <Dropdown placement="bottom-start" classNames={{content:'owner-nav-popover'}}>
      <DropdownTrigger>
        <Button className="owner-plan-trigger" radius="full" variant="light" aria-label={plan+' '+ui('Plan')}
          endContent={<ChevronDown size={15} aria-hidden="true"/>}>
          <span>{plan} {ui('Plan')}</span>
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={ui('Plan & access')}
        onAction={key=>open(key==='settings'?{view:'settings'}:{path:String(key)})}>
        {options.map(([label,key,Icon])=><DropdownItem key={key} startContent={<Icon size={16}/>}>{ui(label)}</DropdownItem>)}
      </DropdownMenu>
    </Dropdown>
  </div>;
}

function Destination({item,open,active}){
  const current=active(item);
  const selected=current||item.more.some(active);
  return <div className="owner-destination" data-selected={selected||undefined}>
    <Button className={'owner-nav-link'+(item.path?.includes('view=business')?' vc-overview':'')}
      variant="light" radius="sm" {...(item.path?{as:'a',href:'#'+item.path}:{onPress:()=>open(item)})}
      data-destination={targetOf(item)} aria-current={current?'page':undefined}>
      <CornerDownRight size={13} strokeWidth={1.6} aria-hidden="true"/><span>{ui(item.label)}</span>
    </Button>
    {item.more.length>0 && <Dropdown placement="bottom-end" classNames={{content:'owner-nav-popover'}}>
      <DropdownTrigger>
        <Button size="sm" isIconOnly className="owner-related" variant="light" aria-label={ui('More')+' · '+ui(item.label)}>
          <Ellipsis size={17}/>
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={ui(item.label)} onAction={key=>open(item.more.find(entry=>targetOf(entry)===key))}>
        {item.more.map(entry=><DropdownItem key={targetOf(entry)} aria-current={active(entry)?'page':undefined}>
          {ui(entry.label)}
        </DropdownItem>)}
      </DropdownMenu>
    </Dropdown>}
  </div>;
}

function Section({section,expanded,chosen,active,toggle,open,locked,compact}){
  const name=ui(section.label);
  const region=useId();
  const reduce=useReducedMotion();
  const trigger=useRef(null);
  const Icon=sectionIcons[section.id];
  const direct=Boolean(section.view);
  const visible=!direct && expanded && !compact;
  const tier=section.tier==='Free'?ui('Free access'):section.tier+' '+ui('onwards');
  return <div className="owner-section" data-section={section.id} data-active={chosen||undefined}>
    <Button ref={trigger} variant="light" fullWidth title={name+' · '+tier}
      aria-label={name} aria-current={chosen&&!visible?'page':undefined}
      {...(direct?{'data-destination':targetOf(section)}:{'aria-controls':region,'aria-expanded':visible})}
      className={'owner-trigger solar-menu-trigger'+(section.id==='talk'?' vc-chat-link':'')}
      onPress={()=>direct?open(section):toggle(section.id)}>
      <Icon size={section.id==='talk'?24:18} className="icon" strokeWidth={1.8} aria-hidden="true"/>
      <span>{name}</span>
      {locked && <LockKeyhole className="owner-tier-lock" size={12} strokeWidth={1.7} aria-hidden="true"/>}
    </Button>
    {!direct && <motion.div className="owner-submenu" id={region} aria-hidden={!visible} inert={!visible}
      initial={false} animate={{height:visible?'auto':0,opacity:visible?1:0}}
      transition={{duration:reduce?0:.24,ease:[.25,.8,.25,1]}}
      onAnimationComplete={()=>{
        if(visible && trigger.current){
          const nav=trigger.current.closest('nav');
          const delta=trigger.current.getBoundingClientRect().top-nav.getBoundingClientRect().top;
          if(delta<0 || trigger.current.parentElement.getBoundingClientRect().bottom>nav.getBoundingClientRect().bottom)
            nav.scrollBy({top:delta,behavior:reduce?'instant':'smooth'});
        }
      }}>
      <div className="owner-submenu-content">
        <small>{tier}</small>
        {section.items.map(item=><Destination key={item.label} item={item} active={active} open={open}/>)}
      </div>
    </motion.div>}
  </div>;
}

export function OwnerNavigation({view,selectView}){
  useInterfaceLanguage();
  const account=window.Account;
  const company=account.activeCompany;
  const rail=useContext(RailContext);
  const compact=rail?.compact && !rail.side.hasAttribute('data-drawer');
  const route=(window.SolarNavigation||window.location).hash.slice(1).split('?')[0];
  const path={'/distributor/enquiry':'/distributor/leads','/distributor/offer':'/distributor/offers'}[route]||route;
  const preview=!company || company.lifecycle!=='active' || company.osAccess?.managed && !company.osAccess.unlocked;
  const allowed=entry=>{
    if(entry.view)return true;
    return preview?account.navPreviewAllowed(pathOf(entry)):account.navAllowed(pathOf(entry));
  };
  const active=entry=>entry.path ? (entry.path.includes('view=business')?view==='business':!view && pathOf(entry)===path)
    : entry.view===view;
  const sections=ownerSections.map(section=>({...section,items:section.items.filter(allowed)
    .map(item=>({...item,more:item.more.filter(allowed)}))})).filter(section=>section.view||section.items.length);
  const current=sections.find(section=>section.view
    ? section.view===view || (section.view==='chat' && view==='documents')
    : section.items.some(item=>active(item)||item.more.some(active)));
  const currentGroup=current?.view?null:current?.id;
  const [expanded,setExpanded]=useState(currentGroup);
  const plan=displayPlan(account);
  const tierOrder=['Free','Starter','Pro','Elite'];
  const tier=tierOrder.findIndex(name=>plan.toLowerCase().includes(name.toLowerCase()));
  useEffect(()=>{setExpanded(currentGroup);},[currentGroup,view]);
  function open(entry){
    if(!entry)return;
    if(entry.view==='chat')setExpanded(null);
    if(entry.view && selectView)selectView(entry.view);
    else account.navigate(targetOf(entry));
  }
  function toggle(id){
    if(compact)rail.changeWidth(false);
    setExpanded(old=>!compact && old===id?null:id);
  }
  return <>
    <PlanMenu account={account} allowed={allowed} open={open}/>
    <nav aria-label={ui('Business workspace')} className="vc-nav owner-nav">
      {sections.map(section=><Section key={section.id} section={section} compact={compact}
        expanded={expanded===section.id} chosen={current===section} active={active}
        locked={tierOrder.indexOf(section.tier)>(tier<0?1:tier)} open={open} toggle={toggle}/>)}
    </nav>
    {allowed({path:'/distributor/white-label'}) && <Button as="a" href="#/distributor/white-label" variant="flat"
      className="owner-brand-contact" aria-label={ui('Launch your own brand')+' · '+ui('Contact sales')}>
      <Globe size={16} aria-hidden="true"/><span>{ui('Launch your own brand')}<small>{ui('Contact sales')}</small></span>
      <ArrowUpRight size={14} aria-hidden="true"/>
    </Button>}
    <DistributorAccountMenu withCompanies={view!=='business'} ownerRail/>
  </>;
}
