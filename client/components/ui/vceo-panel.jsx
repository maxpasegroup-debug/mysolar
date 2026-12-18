'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger} from '@heroui/react';
import {
  ArrowLeft, ArrowUpRight, Bot, Boxes,
  ChevronDown, ClipboardCheck, Rocket, TrendingUp, Users, Wallet
} from 'lucide-react';

import {dashboardSnapshot} from '../../../shared/vceo-briefing.js';
import {ui} from './vceo-copy.js';
import {useInterfaceLanguage} from './interface-language.js';
import {VceoChat} from './vceo-chat.jsx';
import {AutomationView, BusinessPulse, RecordView, ReportsView, VIEWS, WorkspaceSettings} from './vceo-views.jsx';

const EMPTY_SNAPSHOT = {kpis: [], team: [], attention: [], groups: [], events: [], hasDashboard: false};
const SHORTCUTS = VIEWS.filter(item => item.shortTitle);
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

export function VceoPanel({host, headingHost, shortcutHost, closeMenu}) {
  useInterfaceLanguage();
  const account = window.Account;
  const company = account.activeCompany;
  const preferenceKey = 'mysolar.vceo.home.' + account.user.id + '.' + (company?.id || 'setup');
  const [home, setHome] = useState(() => {
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (VIEWS.some(item => item.key === saved)) return saved;
    } catch { /* Browser storage is optional. */ }
    return 'overview';
  });
  const [view, setView] = useState(home);
  const [chatPreset, setChatPreset] = useState(null);
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const canRead = company?.lifecycle === 'active' && account.session.permissions.includes('workspace.read')
    && !(company.osAccess?.managed && !company.osAccess.unlocked);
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
  const status = error || (!company ? ui('Set up or select a company to see its business figures.')
    : !canRead ? 'Company figures appear when dashboard access is active.'
    : !snapshot.hasDashboard ? 'Loading company figures…' : 'No metrics are available for this workspace.');

  return <>
    <nav aria-label={'Ummukulsu · '+ui('Virtual CEO')} className="vc-nav">
      {VIEWS.map(({key,title:label,Icon}) =>
        <Button key={key} variant="light" className={'nav-item solar-button'+(view===key?' active':'')}
          title={ui(label)} aria-label={ui(label)} aria-current={view===key?'page':undefined} onPress={() => selectView(key)}>
          <Icon className="icon" aria-hidden="true"/><span>{ui(label)}</span>
        </Button>)}
      <Button as="a" href="#/distributor/dashboard" className="nav-item solar-button vc-return" variant="light"
        aria-label={ui('Business workspace')} title={ui('Business workspace')}>
        <ArrowLeft className="icon" aria-hidden="true"/><span>{ui('Business workspace')}</span>
      </Button>
    </nav>
    {shortcutHost && createPortal(SHORTCUTS.map(({key,title:label,shortTitle,Icon}) =>
      <Button key={key} variant="light" className={'solar-button vc-shortcut'+(view===key?' active':'')}
        title={ui(label)} aria-current={view===key?'page':undefined} onPress={() => selectView(key)}>
        <Icon className="icon" aria-hidden="true"/><span>{ui(shortTitle)}</span>
      </Button>
    ),shortcutHost)}
    <Button as="a" href="#/account-security" className="workspace-person vc-owner" variant="light"
      aria-label={ui('Account security')} title={person.name}>
      <span className="person">{person.name.slice(0,2).toUpperCase()}</span>
      <span><strong>{person.name}</strong><small>{company?.name || ui('Business owner')}</small></span>
    </Button>
    {createPortal(<>
      <div className="vc-heading">
        <h1 ref={title} id={titleId} tabIndex={-1}>
          {view==='chat' ? <><span className="vc-chat-title">{ui(current.title)}</span><span className="vc-short-title">{ui(current.shortTitle)}</span></> : ui(current.title)}
        </h1>
        {view!=='chat' && <span className="vc-subtitle">{ui(current.description)}</span>}
      </div>
      {view!=='chat' && <Button className="vc-primary vc-talk" onPress={() => selectView('chat')} aria-label={ui('Talk to Ummukulsu')}>
        <Bot size={17} aria-hidden="true"/><span>{ui('Talk to Ummukulsu')}</span>
      </Button>}
    </>,headingHost)}
    {createPortal(<section className="vc-workspace" aria-labelledby={titleId}>
      {view==='overview' && <BusinessPulse snapshot={snapshot} status={status} name={person.name} selectView={selectView}
        onRetry={error ? ()=>{setError('');setAttempt(n=>n+1);} : undefined}/>}
      <VceoChat active={view==='chat'} account={account} canRead={canRead} allowedPath={allowedPath}
        key={preferenceKey} headingHost={headingHost} preset={chatPreset} selectView={selectView}/>
      {['priorities','people','sales','ops','money','risks'].includes(view) &&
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
