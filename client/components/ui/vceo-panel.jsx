'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button, Drawer, DrawerBody, DrawerContent, DrawerHeader, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger} from '@heroui/react';
import {
  ArrowUpRight, Boxes, BrainCog, LayoutDashboard, LogOut,
  ChevronDown, ClipboardCheck, Rocket, TrendingUp, Users, Wallet, X
} from 'lucide-react';

import {dashboardSnapshot} from '../../../shared/vceo-briefing.js';
import {DashboardSkeleton} from './dashboard-skeleton.jsx';
import {HomeCompanyMenu} from './home-company-menu.jsx';
import {SidebarGroup} from './sidebar-group.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {ui} from './vceo-copy.js';
import {useInterfaceLanguage} from './interface-language.js';
import {VceoChat} from './vceo-chat.jsx';
import {AutomationView, BusinessPulse, RecordView, ReportsView, VIEWS, WorkspaceSettings} from './vceo-views.jsx';

const EMPTY_SNAPSHOT = {kpis: [], team: [], attention: [], groups: [], events: [], hasDashboard: false};
const SHORTCUTS = VIEWS.filter(item => item.shortTitle);
const TOOLS = VIEWS.filter(item => item.key !== 'chat');
function canReadWorkspace(account) {
  const company=account.activeCompany;
  return company?.lifecycle==='active' && account.session.permissions.includes('workspace.read')
    && !(company.osAccess?.managed && !company.osAccess.unlocked);
}

// Keep the current page and any unsaved work mounted. A closed panel never
// starts a chat, requests a microphone or loads the speech model.
export function WorkspaceAssistant({account}) {
  useInterfaceLanguage();
  const [open,setOpen]=useState(false);
  const [heading,setHeading]=useState(null);
  const canRead=canReadWorkspace(account);
  if (!canRead) return null;
  const label=ui('Talk to Ummukulsu');
  return <>
    <Button radius="full" variant="flat" className="vc-page-trigger"
      aria-label={label} title={label} aria-haspopup="dialog" onPress={()=>setOpen(true)}>
      <UmmukulsuAvatar size={28}/><span>Ummukulsu</span>
    </Button>
    <Drawer isOpen={open} onOpenChange={setOpen} placement="right" size="lg" hideCloseButton
      classNames={{base:'vc-page-assistant'}} isDismissable={false}>
      <DrawerContent>
        <DrawerHeader className="vc-page-heading">
          <strong>Ummukulsu</strong>
          <div ref={setHeading}/>
          <Button isIconOnly radius="full" variant="light" aria-label={ui('Close')} onPress={()=>setOpen(false)}>
            <X size={19} aria-hidden="true"/>
          </Button>
        </DrawerHeader>
        <DrawerBody className="vc-workspace">
          {heading && open && <VceoChat active account={account} canRead={canRead} headingHost={heading}
            allowedPath={allowedPath} onReturn={()=>setOpen(false)}/>}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  </>;
}

function allowedPath(path) {
  const base = path.split('?')[0];
  if (window.Account?.activeCompany) return Boolean(window.Account?.navAllowed?.(base));
  return Boolean(window.Account?.navPreviewAllowed?.(base));
}

const PLAYBOOKS = [
  {
    key:'priorities', title:'Daily priorities', Icon:ClipboardCheck, summary:'Find urgent follow-ups and overdue work.',
    links:[
      {label:'Tasks', path:'/distributor/tasks'},
      {label:'Follow-ups', path:'/distributor/crm'}
    ]
  },
  {
    key:'people', title:'Team management', Icon:Users, summary:'Review your roster, invitations and access.',
    steps: [
      'Review active employees, invitations and company access in Team Management.',
      'Invite people with a clear company role and let each person set their own password.',
      'Shape departments, designations and permissions before delegating work.'
    ],
    links: [
      {label: 'Team roster', path: '/distributor/team?view=employees'},
      {label: 'Add employee', path: '/distributor/team?view=add'},
      {label: 'Roles & permissions', path: '/distributor/team?view=permissions'},
      {label: 'Invitations', path: '/distributor/team?view=invitations'}
    ]
  },
  {
    key:'sales', title:'Sales pipeline', Icon:TrendingUp, summary:'Follow leads from the first enquiry through to orders.',
    steps: [
      'Work new enquiries and follow-ups in one shared pipeline.',
      'Prepare clear quotations from customer requirements, then follow up early.',
      'Convert won quotes into orders and keep customers informed at every step.'
    ],
    links: [
      {label: 'Customers', path: '/distributor/customers'},
      {label: 'Follow-ups', path: '/distributor/crm'},
      {label: 'Create quotation', path: '/distributor/quotation/new'},
      {label: 'Orders', path: '/distributor/orders'}
    ]
  },
  {
    key:'money', title:'Receivables and payables', Icon:Wallet, summary:'Check invoices, recorded payments and supplier bills.',
    steps: [
      'Review outstanding invoice balances and recorded due dates.',
      'Chase overdue collections and reconcile every recorded receipt.',
      'Plan supplier bills and payouts before they become urgent.'
    ],
    links: [
      {label: 'Invoices & money', path: '/distributor/accounts'},
      {label: 'Supplier bills', path: '/distributor/payables'},
      {label: 'Reports', path: '/distributor/reports'}
    ]
  },
  {
    key:'ops', title:'Delivery and service', Icon:Boxes, summary:'Check stock, installation tasks and service requests.',
    steps: [
      'Watch low stock and reorder points before they block a sale.',
      'Keep purchases and supplier records current.',
      'Drive assigned tasks, installations and service requests to closure.'
    ],
    links: [
      {label: 'Available stock', path: '/distributor/inventory'},
      {label: 'Purchases', path: '/distributor/procurement'},
      {label: 'Tasks', path: '/distributor/tasks'},
      {label: 'Projects', path: '/distributor/projects'},
      {label: 'Service requests', path: '/distributor/service'}
    ]
  },
  {
    key:'growth', title:'Business growth', Icon:Rocket, summary:'Review your public profile, coverage and active offers.',
    links: [
      {label: 'Public profile', path: '/distributor/public-profile'},
      {label: 'Service areas', path: '/distributor/service-areas'},
      {label: 'Products & items', path: '/distributor/catalogue'},
      {label: 'Plan & access', path: '/distributor/subscription'},
      {label: 'Own the Automation', path: '/distributor/white-label'}
    ]
  }
];

// The same navigation stays available on business pages without mounting the
// conversation, opening a microphone or fetching assistant data on those pages.
export function OwnerNavigation({view,selectView,children}) {
  useInterfaceLanguage();
  const account = window.Account;
  const person = account.person();
  const tool = TOOLS.find(item=>item.key===view);
  const toolsLabel = ui('Ummukulsu tools');
  const showCompany = view!=='business' && account.activeCompany;
  function open(key) {
    if (selectView) selectView(key);
    else account.navigate('/distributor/vceo?view='+key);
  }
  return <>
    <nav aria-label={ui('Business workspace')} className="vc-nav">
      <Button variant="light" className="nav-item solar-button vc-chat-link"
        title={ui('Talk to Ummukulsu')} aria-current={view==='chat'?'page':undefined} onPress={()=>open('chat')}>
        <UmmukulsuAvatar className="icon"/><span>{ui('Talk to Ummukulsu')}</span>
      </Button>
      <SidebarGroup className="vc-tools-group" title={toolsLabel} current={tool?.key}
        summary={<><BrainCog className="icon" aria-hidden="true"/><span>{toolsLabel}</span></>}>
        {TOOLS.map(({key,title,Icon})=>
          <Button key={key} variant="light" className="nav-item solar-button" title={ui(title)}
            aria-current={view===key?'page':undefined} onPress={()=>open(key)}>
            <Icon className="icon" aria-hidden="true"/><span>{ui(title)}</span>
          </Button>)}
      </SidebarGroup>
      <div className="vc-nav-divider" role="separator"/>
      <Button as="a" href="#/distributor/dashboard?view=business" variant="light" className="nav-item solar-button vc-overview"
        aria-current={view==='business'?'page':undefined} title={ui('Business overview')}>
        <LayoutDashboard className="icon" aria-hidden="true"/><span>{ui('Business overview')}</span>
      </Button>
      {children}
    </nav>
    {showCompany && <div className="vc-company"><HomeCompanyMenu/></div>}
    <div className="sidebar-bottom vc-account-links">
      <Button as="a" href="#/account-security" className="workspace-person vc-owner" variant="light"
        aria-label={ui('Account security')} title={person.name}>
        <span className="person">{person.name.slice(0,2).toUpperCase()}</span>
        <span><strong>{person.name}</strong><small>{ui('Business owner')}</small></span>
      </Button>
      <Button isIconOnly radius="full" variant="light" data-account-action="logout" aria-label={ui('Sign out')} title={ui('Sign out')}>
        <LogOut size={17} aria-hidden="true"/>
      </Button>
    </div>
  </>;
}

export function VceoPanel({host, headingHost, shortcutHost, closeMenu,initialView,children}) {
  useInterfaceLanguage();
  const account = window.Account;
  const company = account.activeCompany;
  const preferenceKey = 'mysolar.vceo.home.' + account.user.id + '.' + (company?.id || 'setup');
  const [home, setHome] = useState(() => {
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (VIEWS.some(item => item.key === saved)) return saved;
    } catch { /* Browser storage is optional. */ }
    return 'chat';
  });
  const [view, setView] = useState(() => VIEWS.some(item=>item.key===initialView) ? initialView : home);
  const [chatPreset, setChatPreset] = useState(null);
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const canRead = canReadWorkspace(account);
  const title = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    account.api('/companies/current/operations/dashboard', 'GET', undefined, {signal:controller.signal})
      .then(data => {if (!controller.signal.aborted) setSnapshot(dashboardSnapshot(data, window.I18n.money));})
      .catch(() => {if (!controller.signal.aborted) setError('The company summary could not be loaded.');});
    return () => controller.abort();
  }, [account, company?.id, canRead, attempt]);

  function selectView(next) {
    closeMenu();
    setView(next);
    requestAnimationFrame(() => {
      window.scrollTo({top:0, behavior:'instant'});
      title.current?.focus({preventScroll:true});
    });
  }

  const playbooks = PLAYBOOKS.map(group => ({...group, links:group.links.filter(link => allowedPath(link.path))}))
    .filter(group => group.links.length);
  const person = account.person();
  const current = VIEWS.find(item => item.key === view);
  const recordsView = ['priorities','people','sales','ops','money','risks'].includes(view);
  const loadingSummary = (view==='overview'||recordsView) && canRead && !error && !snapshot.hasDashboard;
  const status = error || (!company ? ui('Set up or select a company to see its business figures.')
    : !canRead ? 'Company figures appear when dashboard access is active.'
    : !snapshot.hasDashboard ? 'Loading company figures…' : 'No metrics are available for this workspace.');

  return <>
    <OwnerNavigation view={view} selectView={selectView}>{children}</OwnerNavigation>
    {shortcutHost && createPortal(SHORTCUTS.map(({key,title:label,shortTitle,Icon}) =>
      <Button key={key} variant="light" className={'solar-button vc-shortcut'+(view===key?' active':'')}
        title={ui(label)} aria-current={view===key?'page':undefined} onPress={() => selectView(key)}>
        <Icon className="icon" aria-hidden="true"/><span>{ui(shortTitle)}</span>
      </Button>
    ),shortcutHost)}
    {createPortal(<>
      <div className="vc-heading">
        <h1 ref={title} id={titleId} tabIndex={-1}>
          {view==='chat' ? <><span className="vc-chat-title">{ui(current.title)}</span><span className="vc-short-title">{ui(current.shortTitle)}</span></> : ui(current.title)}
        </h1>
        {view!=='chat' && <span className="vc-subtitle">{ui(current.description)}</span>}
      </div>
      {view!=='chat' && <Button className="vc-primary vc-talk" onPress={() => selectView('chat')} aria-label={ui('Talk to Ummukulsu')}>
        <UmmukulsuAvatar size={26}/><span>{ui('Talk to Ummukulsu')}</span>
      </Button>}
    </>,headingHost)}
    {createPortal(<section className="vc-workspace" aria-labelledby={titleId}>
      {loadingSummary && <DashboardSkeleton kind={recordsView?'dashboard-list':'dashboard'} label={status}/>}
      {view==='overview' && !loadingSummary && <BusinessPulse snapshot={snapshot} status={status} name={person.name} selectView={selectView}
        onRetry={error ? ()=>{setError('');setAttempt(n=>n+1);} : undefined}/>}
      <VceoChat active={view==='chat'} account={account} canRead={canRead} allowedPath={allowedPath}
        key={preferenceKey} headingHost={headingHost} preset={chatPreset} selectView={selectView}/>
      {recordsView && !loadingSummary &&
        <RecordView view={view} snapshot={snapshot} group={playbooks.find(group=>group.key===view && group.steps)} status={status}/>}
      {(view==='automation'||view==='approvals') && <AutomationView approvals={view==='approvals'} allowed={allowedPath} canRead={canRead}/>}
      {view==='reports' && <ReportsView available={canRead && allowedPath('/distributor/reports')}/>}
      {view==='settings' && <WorkspaceSettings home={home} allowed={allowedPath} setHome={key=>{
        setHome(key);
        try {localStorage.setItem(preferenceKey,key);} catch { /* Keep the preference for this visit. */ }
      }}/>}
      {view==='skills' && <div className="vc-playbooks">{playbooks.length ? playbooks.map(group=>
        <article className="vc-panel vc-skill" key={group.key}><group.Icon className="vc-book-icon" size={24}/>
          <h2>{group.title}</h2><p>{group.summary}</p>
          <div className="vc-links">
            <Button size="sm" className="vc-primary" onPress={()=>{
              selectView('chat');
              setChatPreset({question:'Brief me on '+group.title});
            }}>Start briefing <ArrowUpRight size={15}/></Button>
            <Dropdown>
              <DropdownTrigger><Button className="vc-link" size="sm">Workflows <ChevronDown size={14}/></Button></DropdownTrigger>
              <DropdownMenu aria-label={group.title}>
                {group.links.map(link=><DropdownItem key={link.path} href={'#'+link.path}>{link.label}</DropdownItem>)}
              </DropdownMenu>
            </Dropdown>
          </div>
        </article>) : <div className="vc-panel"><p>Playbooks appear when your role has access to the related workflows.</p></div>}</div>}
    </section>,host)}
  </>;
}
