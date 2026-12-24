'use client';

import {ui} from './vceo-copy.js';
import {ownerViewLabel} from '../../../shared/owner-workspace.js';
import {DashboardSkeleton} from './dashboard-skeleton.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {Autopilot} from './vceo-autopilot.jsx';
import {useEffect, useState} from 'react';
import {Button, Select, SelectItem} from '@heroui/react';
import {Activity, ArrowUpRight, Boxes, CalendarCheck, ChartNoAxesCombined, CircleDollarSign,
  ClipboardCheck, FileChartColumn, LibraryBig, Radar, Settings, Users, WandSparkles, Workflow} from 'lucide-react';

const growthScreens=[
  ['listingPerformance','Marketplace enquiries and replies',Activity],
  ['pipeline','Autopilot CRM',Users],
  ['growth','Sales Booster',ChartNoAxesCombined],
  ['channels','Enquiry links',Workflow],
  ['campaigns','Campaign links and results',Activity],
  ['inbox','Marketplace, digital and direct leads',ClipboardCheck],
  ['chatbots','Company-supplied answers',WandSparkles],
  ['digitalLeads','Sales Booster',Users],
  ['conversions','Sales by source',ChartNoAxesCombined]
];
export const VIEWS = [
  {key:'chat', title:'Talk to Ummukulsu', shortTitle:'Chat', Icon:UmmukulsuAvatar, description:'Executive briefing'},
  {key:'documents', title:'Document library', Icon:LibraryBig, description:'Answers with sources'},
  {key:'overview', title:'Business Pulse', shortTitle:'Pulse', Icon:Activity, description:'Owner command centre'},
  {key:'priorities', title:'Today’s Priorities', shortTitle:'Priorities', Icon:CalendarCheck, description:'Daily work'},
  {key:'approvals', title:'Boss Approvals', shortTitle:'Approvals', Icon:ClipboardCheck, description:'Executive decisions'},
  {key:'people', title:'People & Performance', Icon:Users, description:'Team overview'},
  {key:'sales', title:'Sales & Growth', Icon:ChartNoAxesCombined, description:'Sales pipeline'},
  {key:'ops', title:'Operations', Icon:Boxes, description:'Projects and service'},
  {key:'money', title:'Finance', Icon:CircleDollarSign, description:'Receivables and collections'},
  {key:'risks', title:'Future Risks', Icon:Radar, description:'Current warning signs'},
  {key:'automation', title:'Automation Centre', Icon:Workflow, description:'Autopilot and reminders'},
  {key:'skills', title:'Skills', Icon:WandSparkles, description:'Available playbooks'},
  {key:'reports', title:'Executive Reports', Icon:FileChartColumn, description:'Management reports'},
  {key:'settings', title:'Settings', Icon:Settings, description:'Workspace preferences'},
  ...growthScreens.map(([key,description,Icon])=>({key,title:ownerViewLabel(key),description,Icon,growth:true})),
  {key:'ceoActivity',title:ownerViewLabel('ceoActivity'),Icon:Activity,description:'Planning and execution history'},
  {key:'salesAutomation',title:ownerViewLabel('salesAutomation'),Icon:Workflow,description:'Assignment rules and follow-ups'},
  {key:'salesSkills',title:ownerViewLabel('salesSkills'),Icon:WandSparkles,description:'Sales playbooks'}
];

export function workspaceViews(account) {
  const company=account.activeCompany;
  const documents=company?.role==='owner' && company.lifecycle==='active'
    && !(company.osAccess?.managed && !company.osAccess.unlocked)
    && ['workspace.read','sia.read'].every(permission=>account.session.permissions.includes(permission));
  return documents ? VIEWS : VIEWS.filter(item=>item.key!=='documents');
}

export function WorkflowLink({label,path,primary=false}) {
  // Saved conversations may predate the chat-first Home screen.
  const target = path==='/distributor/dashboard' ? '/distributor/dashboard?view=business' : path;
  return <Button as="a" href={'#' + target} size="sm" variant="flat" className={primary?'vc-primary':'vc-link'}>
    {label}<ArrowUpRight size={14} aria-hidden="true"/>
  </Button>;
}

export function Metrics({items}) {
  return <dl className="vc-metrics">{items.map(item =>
    <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>;
}

function teamMetrics(snapshot) {
  return snapshot.team.map(item=>({...item,label:ui(item.label)}));
}

function recordPath(kind,id) {
  return '/distributor/record?'+new URLSearchParams({kind,id});
}

const dayFormat = new Intl.DateTimeFormat('en-IN', {day:'numeric',month:'short',timeZone:'Asia/Kolkata'});

function ActivityFeed({events,status}) {
  return <section className="vc-panel vc-activity">
    <h2>{ui('Recent activity')}</h2>
    {events.length ? <ul>{events.slice(0,5).map((event,index)=>
      <li key={event.record_id+'-'+index}>
        <Button as="a" variant="light" href={'#'+recordPath(event.record_type,event.record_id)}>
          <span>{event.action.replaceAll('_',' ')}</span><small>{dayFormat.format(new Date(event.created_at))}</small>
        </Button>
      </li>)}</ul> : <p>{status || ui('No recent activity.')}</p>}
  </section>;
}

function PriorityCards({groups,empty}) {
  if (!groups.length) return <div className="vc-panel"><p role="status">{empty}</p></div>;
  return <div className="vc-priorities">{groups.map(group =>
    <section key={group.kind} className="vc-panel vc-record-group">
      <h3>{group.title}</h3>
      <ul>{group.items.map(row=><li key={row.id}>
        <span>{row.label}{row.due_date && <small>Due {dayFormat.format(new Date(row.due_date))}</small>}</span>
        <WorkflowLink label="View record" path={recordPath(group.kind,row.id)}/>
      </li>)}</ul>
    </section>)}</div>;
}

export function BusinessPulse({snapshot,status,name,selectView,onRetry}) {
  const groups = snapshot.groups.filter(group => group.items.length);
  const figures = snapshot.kpis.slice(0,4);
  const lead = groups[0];
  const outlook = snapshot.hasDashboard ? (lead?.title || ui('No priorities flagged today.')) : status;
  return <>
    <section className="vc-panel vc-welcome">
      <UmmukulsuAvatar size={52}/>
      <div>
        <h2><bdi>{name}</bdi></h2>
        <p role="status">{outlook}</p>
      </div>
      {onRetry ? <Button className="vc-link" onPress={onRetry}>{ui('Try again')}</Button> :
        <Button className="vc-link" onPress={()=>selectView('chat')}>{ui('Open briefing')} <ArrowUpRight size={15}/></Button>}
    </section>
    <div className="vc-layout">
      <div className="vc-stack">
        <section>
          <div className="vc-section-heading"><h2>{ui('Today’s Priorities')}</h2>
            <Button variant="light" className="vc-link" onPress={()=>selectView('priorities')}>{ui('View all')} <ArrowUpRight size={14}/></Button>
          </div>
          <PriorityCards groups={groups.slice(0,2)} empty={snapshot.hasDashboard ? 'No records need attention.' : status}/>
        </section>
        <ActivityFeed events={snapshot.events} status={snapshot.hasDashboard ? null : status}/>
      </div>
      <aside className="vc-stack">
        <section className="vc-panel vc-health">
          <h2>{ui('Business health')}</h2>
          {figures.length ? <Metrics items={figures}/> : <p>{status}</p>}
        </section>
        <section className="vc-panel">
          <h2>{ui('Team overview')}</h2>
          {snapshot.team.length ? <Metrics items={teamMetrics(snapshot)}/> : <p>{ui('Team figures unavailable.')}</p>}
          <Button variant="light" className="vc-link" onPress={()=>selectView('people')}>{ui('Review team')} <ArrowUpRight size={14}/></Button>
        </section>
        <section className="vc-panel vc-tint">
          <h2>{ui('Future Risks')}</h2>
          <p>{groups.filter(group=>areaKinds.risks.includes(group.kind)).map(group=>group.title).join(' · ') ||
            (snapshot.hasDashboard ? 'No flagged records in your summary.' : status)}</p>
          <Button variant="light" className="vc-link" onPress={()=>selectView('risks')}>{ui('Review risks')} <ArrowUpRight size={14}/></Button>
        </section>
      </aside>
    </div>
  </>;
}

const areaKinds = {
  people:['tasks'], sales:['leads','orders','enquiries','quotations'],
  ops:['projects','inventory','purchases','service','tasks'], money:['invoices'],
  risks:['inventory','invoices','projects','tasks','service']
};

function departmentMetrics(view,snapshot) {
  if (view==='priorities') {
    return snapshot.kpis.filter(item=>['tasks','enquiries','quotations'].includes(item.kind));
  }
  if (view==='risks') {
    return snapshot.kpis.filter(item=>item.kind==='inventory'||item.label==='Overdue invoices');
  }
  const metrics=snapshot.kpis.filter(item=>areaKinds[view].includes(item.kind));
  if (view==='people') metrics.unshift(...teamMetrics(snapshot));
  if (view==='sales' && snapshot.sales) metrics.unshift({label:'Confirmed order value this month',value:window.I18n.money(snapshot.sales.current)});
  if (view==='sales' && snapshot.activeQuotations!=null) metrics.push({label:'Active quotations',value:snapshot.activeQuotations});
  if (view==='money' && snapshot.outstanding!=null) metrics.unshift({label:'Outstanding invoice balance',value:window.I18n.money(snapshot.outstanding)});
  return metrics;
}

export function RecordView({view,snapshot,group,status}) {
  const kinds=areaKinds[view];
  const priorities=snapshot.groups.filter(item=>item.items.length && (!kinds || kinds.includes(item.kind)));
  const metrics=departmentMetrics(view,snapshot);
  const sectionTitle = view==='risks' ? 'Records to review' : 'Work needing attention';
  return <div className="vc-detail">
    {metrics.length>0 && <Metrics items={metrics}/>}
    <div className={group?'vc-layout':'vc-stack'}>
      <section>
        <h2>{sectionTitle}</h2>
        <PriorityCards groups={priorities} empty={snapshot.hasDashboard?'No flagged records in this summary.':status}/>
      </section>
      {group && <aside className="vc-stack">
        <section className="vc-panel"><h2>{group.title}</h2>
          <div className="vc-links">{group.links.map(link=><WorkflowLink key={link.path} {...link}/>)}</div>
        </section>
        <section className="vc-panel vc-tint"><h2>Daily review</h2>
          <ol>{group.steps.map(step=><li key={step}>{step}</li>)}</ol>
        </section>
      </aside>}
    </div>
  </div>;
}

// Each read is scoped to the current company and cancelled when the screen changes.
function Resource({endpoint,children}) {
  const [attempt,setAttempt]=useState(0);
  const [result,setResult]=useState(null);
  const companyId=window.Account.activeCompany?.id;
  useEffect(()=>{
    const controller=new AbortController();
    window.Account.api(endpoint,'GET',undefined,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setResult({data,endpoint,attempt,companyId});})
      .catch(()=>{if(!controller.signal.aborted)setResult({error:true,endpoint,attempt,companyId});});
    return ()=>controller.abort();
  },[endpoint,attempt,companyId]);
  if(result?.endpoint!==endpoint || result.attempt!==attempt || result.companyId!==companyId)
    return <DashboardSkeleton kind="dashboard-list" label="Loading company records…"/>;
  if(result.error)return <div role="status"><p>Company records could not be loaded.</p>
    <Button size="sm" className="vc-link" onPress={()=>setAttempt(n=>n+1)}>{ui('Try again')}</Button></div>;
  return children(result.data);
}

function ReminderList({data}) {
  return <div className="vc-record-group"><ul>{data.catalogue.map(item=>{
    const rule=data.rules.find(rule=>rule.kind===item.kind);
    return <li key={item.kind}>
      <span><strong>{item.label}</strong><small>{item.message}</small></span>
      <span className="vc-state" data-enabled={Boolean(rule?.enabled)}>{rule?.enabled?'Approved and enabled':'Paused'}</span>
    </li>;
  })}</ul></div>;
}

export function AutomationView({approvals,canRead,allowed}) {
  const available=canRead && allowed('/distributor/automation');
  return <div className="vc-detail">
    {available && window.Account.activeCompany?.role==='owner' && <Autopilot approvals={approvals}/>}
    {approvals && allowed('/sia') && <section className="vc-panel vc-tint">
      <h2>Assistant proposals</h2>
      <p>Check the customer, message and impact before confirming a follow-up.</p>
      <WorkflowLink path="/sia" label="Review with Ummukulsu" primary/>
    </section>}
    <section className="vc-panel">
      <div className="vc-section-heading">
        <h2>{approvals?'Reminder approvals':'Company reminders'}</h2>
        {allowed('/distributor/automation') && <WorkflowLink primary label={approvals?'Review rules':'Manage reminders'} path="/distributor/automation"/>}
      </div>
      {available ? <Resource endpoint="/companies/current/automation?page=1">{data=><>
        <ReminderList data={data}/>
        {!approvals && <section className="vc-deliveries">
          <h3>Delivery activity</h3>
          {data.counts.length ? <Metrics items={data.counts.map(row=>({label:row.status,value:row.count}))}/> :
            <p>No reminder deliveries recorded.</p>}
        </section>}
      </>}</Resource> : <p>Reminder records are available with company automation access.</p>}
    </section>
    {!approvals && <section className="vc-panel vc-preferences">
      <div><h2>Delivery preferences</h2><p>Choose which approved reminders reach your account.</p></div>
      <WorkflowLink label="My reminder preferences" path="/account/reminders"/>
    </section>}
  </div>;
}

function ReportPeriods({report,to}) {
  // The reporting service returns its period as India calendar dates.
  const startOfWeek=new Date(to+'T00:00:00Z');
  startOfWeek.setUTCDate(startOfWeek.getUTCDate() - (startOfWeek.getUTCDay()+6)%7);
  const periods=[
    ['Daily report',to],
    ['Weekly review',startOfWeek.toISOString().slice(0,10)],
    ['Monthly report',to.slice(0,8)+'01']
  ];
  return <div className="vc-playbooks">{periods.map(([label,from])=>
    <section className="vc-panel" key={label}>
      <h3>{label}</h3>
      <p>{from===to?to:from+' – '+to}</p>
      <WorkflowLink label="View report" path={'/distributor/reports?'+new URLSearchParams({report,from,to})}/>
    </section>)}</div>;
}

export function ReportsView({available}) {
  const [report,setReport]=useState('');
  if (!available) return <section className="vc-panel"><p>Reports appear when management reporting is available for your company and role.</p></section>;
  return <div className="vc-detail">
    <Resource endpoint={'/companies/current/operations/reports'+(report?'?report='+encodeURIComponent(report):'')}>{data=><>
      <div className="vc-links vc-report-tabs" role="group" aria-label="Choose a report">{data.available.map(item=>
        <Button size="sm" className="vc-link" key={item.id} aria-pressed={data.report===item.id} onPress={()=>setReport(item.id)}>{item.label}</Button>)}</div>
      <section className="vc-panel">
        <div className="vc-section-heading">
          <h3>{data.title}</h3>
          <small>{data.period.from} – {data.period.to} · India time</small>
        </div>
        <Metrics items={data.summary.map(item=>({...item,value:item.format==='money'?window.I18n.money(item.value):item.value}))}/>
        <p>{data.notice}</p>
        <WorkflowLink primary label="Open full report" path={'/distributor/reports?report='+data.report}/>
      </section>
      <ReportPeriods report={data.report} to={data.period.to}/>
    </>}</Resource>
  </div>;
}

export function WorkspaceSettings({home,setHome,allowed}) {
  const account=window.Account;
  const views=workspaceViews(account);
  return <div className="vc-detail">
    <section className="vc-panel vc-preferences">
      <div><h2>Ummukulsu AI shortcut</h2><p>Choose what opens from the sidebar logo. Owner Home always opens chat.</p></div>
      <Select label="Default view" disallowEmptySelection selectedKeys={[home]} onSelectionChange={keys=>{
        const key=Array.from(keys)[0];
        if(views.some(item=>item.key===key))setHome(key);
      }} className="vc-select" classNames={{trigger:'vc-field'}}>
        {views.map(item=><SelectItem key={item.key}>{ui(item.title)}</SelectItem>)}
      </Select>
    </section>
    <div className="vc-settings">
      <section className="vc-panel">
        <h2>Account and company</h2>
        <dl className="vc-account"><dt>Workspace</dt><dd>{account.activeCompany?.name || 'Business owner'}</dd>
          <dt>Signed in as</dt><dd>{account.person().name}</dd></dl>
        <div className="vc-links">{[['/distributor/settings','Company settings'],['/account-security','Account security']]
          .filter(([path])=>allowed(path)).map(([path,label])=><WorkflowLink key={path} path={path} label={label}/>)}</div>
      </section>
      <section className="vc-panel">
        <h2>Reminders and notifications</h2>
        <div className="vc-links">{[['/account/reminders','Reminder preferences'],['/distributor/automation','Company reminders'],['/distributor/notifications','Notifications']]
          .filter(([path])=>allowed(path)).map(([path,label])=><WorkflowLink key={path} path={path} label={label}/>)}</div>
      </section>
    </div>
  </div>;
}
