'use client';

import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {Button, Modal, ModalBody, ModalContent, Textarea} from '@heroui/react';
import {
  ArrowRight, ArrowUpRight, BadgeIndianRupee, BarChart3, Boxes, BrainCircuit, CheckCircle2,
  ChevronRight, CircleDollarSign, ClipboardCheck, Crown, Radar, Rocket, Send, ShieldCheck,
  Sparkles, TrendingUp, Users, Wallet, WandSparkles, X, Zap
} from 'lucide-react';

const EMPTY_SNAPSHOT = {kpis: [], team: [], attention: [], hasDashboard: false, precompany: false};

function allowedPath(path) {
  const base = path.split('?')[0];
  if (window.Account?.activeCompany) return Boolean(window.Account?.navAllowed?.(base));
  return Boolean(window.Account?.navPreviewAllowed?.(base));
}

function readSnapshot() {
  const root = document.querySelector('.boss-dashboard');
  if (!root) return document.querySelector('.precompany-dashboard')
    ? {...EMPTY_SNAPSHOT, precompany: true}
    : EMPTY_SNAPSHOT;
  const kpis = Array.from(root.querySelectorAll('.boss-kpi')).slice(0, 4).map(card => ({
    label: card.querySelector('div > span')?.textContent.trim() || 'Metric',
    value: card.querySelector('strong')?.textContent.trim() || '—',
    note: card.querySelector('small')?.textContent.trim() || ''
  }));
  const team = Array.from(root.querySelectorAll('.boss-team .boss-team-stat')).slice(0, 3).map(stat => ({
    value: stat.querySelector('strong')?.textContent.trim() || '—',
    label: stat.querySelector('span')?.textContent.trim() || 'Team'
  }));
  const attention = Array.from(root.querySelectorAll('.boss-attention-item strong'))
    .map(node => node.textContent.trim()).filter(Boolean).slice(0, 4);
  return {kpis, team, attention, hasDashboard: true};
}

const PLAYBOOKS = [
  {
    key: 'people', kicker: '01 // PEOPLE', title: 'Build a team that runs itself',
    Icon: Users, tone: 'lime', summary: 'Recruit, empower and govern your people.',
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
    key: 'sales', kicker: '02 // REVENUE ENGINE', title: 'Turn pipeline into confirmed orders',
    Icon: TrendingUp, tone: 'gold', summary: 'Make every enquiry count.',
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
    key: 'money', kicker: '03 // CASH COMMAND', title: 'Protect cash and collect faster',
    Icon: Wallet, tone: 'rose', summary: 'Know what is owed and what is due.',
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
    key: 'ops', kicker: '04 // OPERATIONS', title: 'Stock, projects & service in rhythm',
    Icon: Boxes, tone: 'cyan', summary: 'Remove friction from delivery.',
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
    key: 'growth', kicker: '05 // GROWTH LAB', title: 'Expand your market presence',
    Icon: Rocket, tone: 'violet', summary: 'Turn visibility into demand.',
    steps: [
      'Sharpen your public profile, offers and service coverage.',
      'Request marketplace publication for approved offers.',
      'Explore branding, website and plan access for the next stage.'
    ],
    links: [
      {label: 'Public profile', path: '/distributor/public-profile'},
      {label: 'Service areas', path: '/distributor/service-areas'},
      {label: 'Products & items', path: '/distributor/catalogue'},
      {label: 'Plan & access', path: '/distributor/subscription'},
      {label: 'Own the Automation', path: '/distributor/white-label'}
    ]
  }
];

const QUICK_PROMPTS = [
  'What needs my attention?',
  'Build my team',
  'Grow sales',
  'Collect cash',
  'Check stock & service',
  'Boardroom brief'
];

function greeting() {
  const name = window.Account?.person?.().name?.split(' ')[0] || 'Boss';
  const company = window.Account?.activeCompany?.name || 'your solar business';
  return {
    id: 'welcome',
    from: 'vceo',
    text: `Good day, ${name}. I’m Ummukulsu, your V-CEO for ${company}. Ask me what to prioritise, or pick a quick brief below. I work from the dashboard snapshot on this screen and open the workflows you are permitted to use.`
  };
}

function buildReply(query, snapshot) {
  const q = query.toLowerCase();
  const metrics = snapshot.kpis.length
    ? snapshot.kpis.map(k => `${k.label}: ${k.value}`).join(' · ')
    : 'The dashboard metrics have not loaded into this view yet.';
  const attention = snapshot.attention.length
    ? snapshot.attention.join(', ')
    : 'nothing is flagged in the dashboard attention list right now';
  const team = snapshot.team.length
    ? snapshot.team.map(t => `${t.value} ${t.label.toLowerCase()}`).join(' · ')
    : 'team figures are not shown in the current snapshot';

  if (/team|employee|hire|staff|people|invite|role|permission|department|designation|payroll|attendance/.test(q)) {
    return {
      text: `People is your first lever, Boss. Current snapshot: ${team}. Open Team Management to review active employees and invitations, invite a new person with a defined company role, and audit roles and permissions before delegating. Payroll and attendance views appear only where your company’s records and access allow them.`,
      actions: [
        {label: 'Open team roster', path: '/distributor/team?view=employees'},
        {label: 'Add an employee', path: '/distributor/team?view=add'},
        {label: 'Roles & permissions', path: '/distributor/team?view=permissions'},
        {label: 'Invitations', path: '/distributor/team?view=invitations'}
      ]
    };
  }
  if (/attention|urgent|priority|now|today|exception|overdue|risk/.test(q)) {
    return {
      text: `Here is the attention radar: ${attention}. Start with overdue collections and any low-stock alerts, then clear customer follow-ups. Open the reports workspace for the wider picture, or ask me about sales, cash, team or operations for a focused plan.`,
      actions: [
        {label: 'Reports & attention', path: '/distributor/reports'},
        {label: 'Invoices & money', path: '/distributor/accounts'},
        {label: 'Available stock', path: '/distributor/inventory'},
        {label: 'Tasks', path: '/distributor/tasks'}
      ]
    };
  }
  if (/sale|quotation|quote|lead|crm|customer|enquir|follow|order|pipeline|revenue/.test(q)) {
    return {
      text: 'Revenue play for today: sweep new enquiries and follow-ups, send or chase quotations that are still open, and move confirmed quotes into orders. Clear the oldest promised follow-up first. Your live snapshot — ' + metrics + '.',
      actions: [
        {label: 'Customers', path: '/distributor/customers'},
        {label: 'Follow-ups', path: '/distributor/crm'},
        {label: 'New enquiries', path: '/distributor/leads'},
        {label: 'Quotations', path: '/distributor/quotations'},
        {label: 'Orders', path: '/distributor/orders'}
      ]
    };
  }
  if (/money|cash|invoice|payment|collect|finance|outstanding|receipt|profit|receivable|due|bill/.test(q)) {
    return {
      text: 'Cash discipline beats guesswork. Review outstanding invoices first, follow up on overdue balances, and match recorded receipts against the ledger. Check supplier bills next so payouts never surprise you. Dashboard readout — ' + metrics + '.',
      actions: [
        {label: 'Invoices & money to collect', path: '/distributor/accounts'},
        {label: 'Supplier bills', path: '/distributor/payables'},
        {label: 'Business reports', path: '/distributor/reports'}
      ]
    };
  }
  if (/stock|inventory|product|purchase|supplier|procure|warehouse|service|project|install|task|operation/.test(q)) {
    return {
      text: 'Operations check: resolve low stock before it blocks sales, confirm supplier purchases, then review tasks, installations and service requests. Keep each item moving to a clear next step and owner. Snapshot attention: ' + attention + '.',
      actions: [
        {label: 'Available stock', path: '/distributor/inventory'},
        {label: 'Purchases', path: '/distributor/procurement'},
        {label: 'Tasks', path: '/distributor/tasks'},
        {label: 'Projects', path: '/distributor/projects'},
        {label: 'Service requests', path: '/distributor/service'}
      ]
    };
  }
  if (/growth|market|brand|website|profile|plan|subscription|scale|boost|expand/.test(q)) {
    return {
      text: 'For growth, make your business easy to find and easy to trust: refresh your public profile and service areas, review your catalogue and offers, and check plan access before adding more capacity. Brand identity and branded-website options are available from the workspace.',
      actions: [
        {label: 'Public profile', path: '/distributor/public-profile'},
        {label: 'Brand identity', path: '/distributor/branding'},
        {label: 'Products & items', path: '/distributor/catalogue'},
        {label: 'Plan & access', path: '/distributor/subscription'},
        {label: 'Own the Automation', path: '/distributor/white-label'}
      ]
    };
  }
  if (/report|kpi|performance|number|overview|summary|brief|board|business at a glance|status/.test(q)) {
    return {
      text: `Boardroom brief: ${metrics}. Attention radar: ${attention}. People pulse: ${team}. My recommended order is cash and exceptions first, revenue follow-ups second, then your team and operations rhythm.`,
      actions: [
        {label: 'Business performance', path: '/distributor/reports'},
        {label: 'Team management', path: '/distributor/team?view=overview'},
        {label: 'Invoices & money', path: '/distributor/accounts'},
        {label: 'Orders', path: '/distributor/orders'}
      ]
    };
  }
  return {
    text: `I hear you, Boss. I’m a local V-CEO copilot in this build, so I turn the visible dashboard snapshot into priorities and open permitted workflows rather than running autonomous actions. Current readout — ${metrics}. Try asking about attention, team, sales, cash, stock or growth.`,
    actions: [
      {label: 'Open dashboard', path: '/distributor/dashboard'},
      {label: 'Team management', path: '/distributor/team?view=overview'},
      {label: 'Invoices & money', path: '/distributor/accounts'},
      {label: 'Reports', path: '/distributor/reports'}
    ]
  };
}

const RITUAL = [
  {time: 'AM', title: 'Cash & radar', note: 'Clear overdue invoices and flagged exceptions.', Icon: BadgeIndianRupee, path: '/distributor/accounts'},
  {time: 'MIDDAY', title: 'People & pipeline', note: 'Coach the team and push quotations forward.', Icon: Users, path: '/distributor/team?view=employees'},
  {time: 'CLOSE', title: 'Orders & tomorrow', note: 'Confirm stock, tasks and service handovers.', Icon: ClipboardCheck, path: '/distributor/tasks'}
];

export function VceoLauncher() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [messages, setMessages] = useState(() => [greeting()]);
  const chatRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    setSnapshot(readSnapshot());
    const onHash = () => setOpen(false);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [open]);

  useEffect(() => {
    if (!open || !chatRef.current) return;
    const node = chatRef.current;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    node.scrollTo({top: node.scrollHeight, behavior: reduced ? 'auto' : 'smooth'});
  }, [messages, open]);

  function close() {
    setOpen(false);
  }

  function go(path) {
    setOpen(false);
    if (typeof window.Account?.navigate === 'function') window.Account.navigate(path);
    else window.location.hash = '#' + path;
  }

  function send(text) {
    const value = String(text ?? '').trim();
    if (!value) return;
    const reply = buildReply(value, snapshot);
    const actions = reply.actions.filter(action => allowedPath(action.path));
    setMessages(current => [
      ...current,
      {id: 'u' + Date.now() + Math.random(), from: 'boss', text: value},
      {id: 'v' + Date.now() + Math.random(), from: 'vceo', text: reply.text, actions}
    ]);
    setDraft('');
  }

  function resetChat() {
    setSnapshot(readSnapshot());
    setMessages([greeting()]);
    setDraft('');
  }

  const playbooks = useMemo(() => PLAYBOOKS.map(group => ({
    ...group,
    links: group.links.filter(link => allowedPath(link.path))
  })).filter(group => group.links.length), [open]);

  const ritual = useMemo(() => RITUAL.filter(item => allowedPath(item.path)), [open]);

  return <>
    <Button type="button" radius="lg" disableRipple className="nav-item vceo-nav-trigger"
      aria-haspopup="dialog" aria-expanded={open} onPress={() => setOpen(true)}
      title="Open V-CEO Ummukulsu, your virtual chief executive">
      <span className="vceo-nav-sigil" aria-hidden="true"><Sparkles size={16} strokeWidth={2.2}/></span>
      <span className="vceo-nav-copy"><strong>V-CEO</strong><small>Ummukulsu</small></span>
      <span className="vceo-nav-live" aria-hidden="true"/>
    </Button>
    <Modal isOpen={open} onClose={close} placement="center" size="5xl" scrollBehavior="inside" hideCloseButton
      classNames={{base: 'vceo-modal', wrapper: 'vceo-modal-wrapper', backdrop: 'vceo-backdrop', body: 'vceo-modal-body'}}>
      <ModalContent aria-labelledby={titleId}>
        <ModalBody className="vceo-body">
          <div className="vceo-shell">
            <div className="vceo-noise" aria-hidden="true"/>
            <div className="vceo-beams" aria-hidden="true"/>
            <Button isIconOnly radius="full" aria-label="Close V-CEO Ummukulsu" className="vceo-close" onPress={close}>
              <X size={20} strokeWidth={2.4} aria-hidden="true"/>
            </Button>

            <header className="vceo-hero">
              <div className="vceo-hero-identity">
                <div className="vceo-orb" aria-hidden="true">
                  <span className="vceo-orb-ring ring-one"/>
                  <span className="vceo-orb-ring ring-two"/>
                  <span className="vceo-orb-ring ring-three"/>
                  <span className="vceo-orb-core"><BrainCircuit size={36} strokeWidth={1.8}/></span>
                  <span className="vceo-orb-crown"><Crown size={15} strokeWidth={2.2}/></span>
                </div>
                <div className="vceo-hero-copy">
                  <p className="vceo-eyebrow"><Sparkles size={13} aria-hidden="true"/> MY SOLAR OS // OWNER-ONLY EXECUTIVE LAYER</p>
                  <h2 id={titleId} className="vceo-title">
                    <span className="vceo-title-giant">Ummukulsu</span>
                    <span className="vceo-title-outline">V-CEO</span>
                  </h2>
                  <p className="vceo-subtitle">Virtual Chief Executive · Boardroom-grade command for your entire business.</p>
                  <div className="vceo-badges" aria-label="Assistant status">
                    <span className="vceo-badge live"><span className="vceo-dot" aria-hidden="true"/> OWNER MODE</span>
                    <span className="vceo-badge">WORKSPACE SNAPSHOT</span>
                    <span className="vceo-badge warn">LOCAL COPILOT · AI EXECUTION NOT CONNECTED</span>
                  </div>
                </div>
              </div>
              <div className="vceo-hero-stats" aria-label="Dashboard snapshot">
                {snapshot.kpis.length ? snapshot.kpis.map((kpi, index) => (
                  <article key={kpi.label} className="vceo-stat">
                    <span className="vceo-stat-index">0{index + 1}</span>
                    <small>{kpi.label}</small>
                    <strong>{kpi.value}</strong>
                    <p>{kpi.note}</p>
                  </article>
                )) : (
                  <article className="vceo-stat vceo-stat-empty">
                    <span className="vceo-stat-index">{snapshot.precompany ? 'SETUP' : 'SNAP'}</span>
                    <small>{snapshot.precompany ? 'Owner workspace stage' : 'Dashboard metrics'}</small>
                    <strong>{snapshot.precompany ? 'Pre-company' : 'Awaiting live view'}</strong>
                    <p>{snapshot.precompany
                      ? 'Live business metrics appear once your company workspace is set up and active. Explore any areas below as previews.'
                      : 'Open V-CEO from your company dashboard to read its visible metrics.'}</p>
                  </article>
                )}
              </div>
            </header>

            <div className="vceo-ticker" aria-hidden="true">
              <div className="vceo-ticker-track">
                <span>PEOPLE FIRST ✦ CASH DISCIPLINE ✦ STOCK READY ✦ SALES MOMENTUM ✦ SERVICE EXCELLENCE ✦ BOARDROOM CLARITY ✦ OWNER MODE ✦ Ummukulsu V-CEO ✦ </span>
                <span>PEOPLE FIRST ✦ CASH DISCIPLINE ✦ STOCK READY ✦ SALES MOMENTUM ✦ SERVICE EXCELLENCE ✦ BOARDROOM CLARITY ✦ OWNER MODE ✦ Ummukulsu V-CEO ✦ </span>
              </div>
            </div>

            <div className="vceo-bento">
              <section className="vceo-card vceo-brief" aria-labelledby="vceo-brief-title">
                <div className="vceo-card-head">
                  <div>
                    <p className="vceo-kicker">BOARDROOM BRIEF</p>
                    <h3 id="vceo-brief-title">Attention radar</h3>
                  </div>
                  <Radar size={24} aria-hidden="true"/>
                </div>
                {snapshot.attention.length ? (
                  <ul className="vceo-alert-list">
                    {snapshot.attention.map(item => (
                      <li key={item}><Zap size={15} aria-hidden="true"/><span>{item}</span></li>
                    ))}
                  </ul>
                ) : (
                  <p className="vceo-empty-copy">No exceptions are flagged in the dashboard attention list right now. Review enquiries, quotations and reports for pending work.</p>
                )}
                {snapshot.team.length > 0 && (
                  <div className="vceo-team-pulse" aria-label="Team snapshot">
                    {snapshot.team.map(stat => (
                      <div key={stat.label}><strong>{stat.value}</strong><span>{stat.label}</span></div>
                    ))}
                  </div>
                )}
                <div className="vceo-card-actions">
                  {allowedPath('/distributor/reports') && (
                    <Button size="sm" radius="full" className="vceo-btn vceo-btn-primary" onPress={() => go('/distributor/reports')}>
                      <BarChart3 size={15} aria-hidden="true"/> Open reports
                    </Button>
                  )}
                  {allowedPath('/distributor/accounts') && (
                    <Button size="sm" radius="full" variant="flat" className="vceo-btn" onPress={() => go('/distributor/accounts')}>
                      <CircleDollarSign size={15} aria-hidden="true"/> Money
                    </Button>
                  )}
                </div>
              </section>

              <section className="vceo-card vceo-copilot" aria-labelledby="vceo-copilot-title">
                <div className="vceo-card-head">
                  <div>
                    <p className="vceo-kicker">PRIVATE LINE TO THE CEO</p>
                    <h3 id="vceo-copilot-title">Ask Ummukulsu</h3>
                  </div>
                  <Button size="sm" radius="full" variant="flat" className="vceo-btn vceo-btn-ghost" onPress={resetChat}>
                    <WandSparkles size={14} aria-hidden="true"/> New briefing
                  </Button>
                </div>
                <div className="vceo-chat" ref={chatRef} role="log" aria-live="polite" aria-label="Conversation with Ummukulsu">
                  {messages.map(message => (
                    <div key={message.id} className={`vceo-msg ${message.from}`}>
                      <span className="vceo-msg-avatar" aria-hidden="true">{message.from === 'vceo' ? <Sparkles size={14}/> : 'B'}</span>
                      <div className="vceo-msg-bubble">
                        <p>{message.text}</p>
                        {message.actions?.length > 0 && (
                          <div className="vceo-msg-actions">
                            {message.actions.map(action => (
                              <Button key={action.path} size="sm" radius="full" className="vceo-btn vceo-btn-mini" onPress={() => go(action.path)}>
                                {action.label} <ArrowUpRight size={13} aria-hidden="true"/>
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="vceo-prompts" aria-label="Suggested questions">
                  {QUICK_PROMPTS.map(prompt => (
                    <Button key={prompt} size="sm" radius="full" variant="flat" className="vceo-chip-btn" onPress={() => send(prompt)}>
                      {prompt}
                    </Button>
                  ))}
                </div>
                <form className="vceo-composer" onSubmit={event => {event.preventDefault(); send(draft);}}>
                  <Textarea aria-label="Message Ummukulsu" placeholder="Ask Ummukulsu what to do next…"
                    value={draft} onValueChange={setDraft} minRows={1} maxRows={3} radius="lg" variant="bordered"
                    onKeyDown={event => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing) {
                        event.preventDefault();
                        send(draft);
                      }
                    }}
                    classNames={{base: 'vceo-input', inputWrapper: 'vceo-input-wrap', input: 'vceo-input-field'}}/>
                  <Button type="submit" isIconOnly radius="lg" aria-label="Send message to Ummukulsu" className="vceo-send" isDisabled={!draft.trim()}>
                    <Send size={18} strokeWidth={2.2} aria-hidden="true"/>
                  </Button>
                </form>
                <p className="vceo-disclaimer"><ShieldCheck size={13} aria-hidden="true"/> Ummukulsu is a local V-CEO copilot in this build. It reads the visible dashboard snapshot and opens permitted workflows. Live AI execution, background changes and autonomous employee actions are not connected.</p>
              </section>

              {ritual.length > 0 && (
                <section className="vceo-ritual" aria-label="CEO operating rhythm">
                  {ritual.map(item => (
                    <Button key={item.time} variant="light" className="vceo-ritual-step" onPress={() => go(item.path)}>
                      <span className="vceo-ritual-time">{item.time}</span>
                      <span className="vceo-ritual-icon" aria-hidden="true"><item.Icon size={18}/></span>
                      <span className="vceo-ritual-copy"><strong>{item.title}</strong><small>{item.note}</small></span>
                      <ChevronRight size={16} aria-hidden="true"/>
                    </Button>
                  ))}
                </section>
              )}

              {playbooks.map((group, index) => (
                <section key={group.key} className={`vceo-card vceo-playbook vceo-playbook-${group.key} vceo-tone-${group.tone}`} data-span={group.key === 'people' ? '5' : group.key === 'sales' ? '7' : '4'}>
                  <div className="vceo-playbook-top">
                    <span className="vceo-playbook-icon" aria-hidden="true"><group.Icon size={24} strokeWidth={1.9}/></span>
                    <span className="vceo-playbook-number">0{index + 1}</span>
                  </div>
                  <p className="vceo-kicker">{group.kicker}</p>
                  <h3>{group.title}</h3>
                  <p className="vceo-playbook-summary">{group.summary}</p>
                  <ol className="vceo-steps">
                    {group.steps.map(step => <li key={step}><CheckCircle2 size={14} aria-hidden="true"/><span>{step}</span></li>)}
                  </ol>
                  <div className="vceo-card-actions">
                    {group.links.map(link => (
                      <Button key={link.path} size="sm" radius="full" variant="flat" className="vceo-btn vceo-btn-link" onPress={() => go(link.path)}>
                        {link.label} <ArrowRight size={13} aria-hidden="true"/>
                      </Button>
                    ))}
                  </div>
                </section>
              ))}
            </div>

            <footer className="vceo-footer">
              <span><Crown size={14} aria-hidden="true"/> Ummukulsu // V-CEO by MY SOLAR OS</span>
              <span>Owner-only command layer · Actions open existing permitted workflows.</span>
            </footer>
          </div>
        </ModalBody>
      </ModalContent>
    </Modal>
  </>;
}
