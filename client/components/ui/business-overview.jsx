'use client';

import {useCallback, useEffect, useState} from 'react';
import {motion, useReducedMotion} from 'framer-motion';
import {Button, Card, Link} from '@heroui/react';
import {previewMenus} from '../../../shared/business-preview.js';
import {AreaChart, plotShape} from './business-plots.jsx';
import {DashboardSkeleton} from './dashboard-skeleton.jsx';
import {BusinessRecords} from './business-records.jsx';
import {
  ArrowRight, ArrowUpRight, Boxes, Building2, ChartNoAxesCombined, ChevronRight,
  ClipboardList, ContactRound, FileText, Megaphone, PackageCheck, Plus,
  ReceiptText, RefreshCw, ShoppingCart, Users, Wallet, Wrench
} from 'lucide-react';

const areas = [
  ['sales', 'Sales', 'Leads, enquiries and quotations', '/distributor/crm', ChartNoAxesCombined],
  ['work', 'Work', 'Orders, installations and service', '/distributor/projects', ClipboardList],
  ['stock', 'Products & stock', 'Products, offers and inventory', '/distributor/inventory', Boxes],
  ['team', 'Team & reports', 'People, roles and business performance', '/distributor/team', Users],
  ['booster', 'Sales Booster', 'Online leads and sales automation', '/distributor/sales-booster', Megaphone],
  ['money', 'Money', 'Invoices and supplier bills', '/distributor/accounts', Wallet]
].map(([id,title,description,path,Icon])=>({id,title,description,path,Icon}));

const menuCharts = [
  ['customers', 'New, active and returning customers', ContactRound],
  ['quotations', 'Quoted and accepted amounts', FileText],
  ['orders', 'Delivered and pending order values', PackageCheck],
  ['procurement', 'Purchases by delivery status', ShoppingCart],
  ['service', 'Resolved, scheduled and open requests', Wrench],
  ['payables', 'Running totals of unpaid and paid bills', ReceiptText]
].map(([id,description,Icon])=>({id,title:previewMenus[id][0],description,path:'/distributor/'+id,Icon}));
const chartAreas = [...areas,...menuCharts];

const dateRange = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

function RangeBar({rows, period, onPeriod}) {
  const reduced = useReducedMotion();
  return <div className="overview-filters flex flex-wrap items-center justify-between gap-3">
    <span aria-live="polite">{dateRange.formatRange(new Date(rows.at(-period).date),new Date(rows.at(-1).date))}</span>
    <div className="overview-period flex rounded-full" role="group" aria-label="Chart period">
      {[7,30,90,180].map(days=><Button key={days} type="button" radius="full" size="sm"
        aria-label={days+' days'} aria-pressed={days===period} onPress={()=>onPeriod(days)} disableRipple>
        {period===days && <motion.span aria-hidden="true" layoutId={reduced?undefined:'overview-period'}
          className="absolute inset-0 rounded-full" transition={{duration:.23,ease:'easeOut'}}/>}
        <span className="relative">{days}D</span>
      </Button>)}
    </div>
  </div>;
}

function Links({pressEvents}) {
  return <nav className="overview-areas" aria-labelledby="overview-preview-title">
      {areas.map(({title,description,path,Icon})=>
        <Link key={path} {...pressEvents} href={'#'+path} className="overview-area" color="foreground">
          <span className="overview-icon"><Icon size={22} strokeWidth={1.8} aria-hidden="true"/></span>
          <span className="overview-copy"><strong>{title}</strong><small>{description}</small></span>
          <ArrowUpRight className="overview-arrow" size={18} aria-hidden="true"/>
        </Link>
      )}
    </nav>;
}

function Analytics({menu, pressEvents}) {
  const [data, setData] = useState(null);
  const [retry, setRetry] = useState(0);
  const [period, setPeriod] = useState(menu ? 180 : 30);
  const [drawn, setDrawn] = useState(()=>new Set());
  const onDraw = useCallback(id=>{
    setDrawn(previous=>previous.has(id) ? previous : new Set(previous).add(id));
  },[]);
  const area = menu && (menuCharts.find(item=>item.id===menu && (!data || data.series[menu])) ||
    areas.find(item=>item.id===previewMenus[menu][1]));
  const url = '/auth/business-preview' + (menu ? '?menu='+encodeURIComponent(menu) : '');
  useEffect(()=>{
    const controller = new AbortController();
    // Fetch the chart bundle alongside the data. Plot handles import failures.
    void import('apexcharts').catch(()=>{});
    window.Account.api(url,'GET',undefined,{signal:controller.signal}).then(result=>{
      if (!controller.signal.aborted) setData(result.sample ? result : false);
    }).catch(()=>{ if (!controller.signal.aborted) setData(false); });
    return ()=>controller.abort();
  },[url,retry]);

  if (data===false) return <>
    <div className="overview-filters flex flex-wrap items-center gap-3" role="alert">
      Couldn’t load charts.
      <Button size="sm" radius="full" className="overview-plans" onPress={()=>{setData(null);setRetry(n=>n+1);}}>
        <RefreshCw size={14} aria-hidden="true"/>Try again
      </Button>
    </div>
    {!menu && <Links pressEvents={pressEvents}/>}
  </>;
  const charts = menu ? [area] : chartAreas.filter(item=>!data || data.series[item.id]);
  const loading = !data || !charts.every(item=>drawn.has(item.id));
  const rows = data?.series[area?.id || 'sales'];
  return <div className="overview-stage" aria-busy={loading}>
    {loading && <DashboardSkeleton label={menu?'Loading charts and records':'Loading charts'}
      kind={menu?'business-menu':'business-charts'} shapes={charts.map(item=>plotShape(item.id))}/>}
    {data && <div className="overview-content" inert={loading} aria-hidden={loading}>
      <RangeBar period={period} onPeriod={setPeriod} rows={rows}/>
      {menu ? <BusinessRecords key={period} label={previewMenus[menu][0]} statuses={data.statuses}
        records={data.records.filter(row=>row.date>=rows.at(-period).date).reverse()} endpoint={url}
        onSaved={data.canManage?setData:undefined}>
        <AreaChart area={area} rows={rows} period={period} onDraw={onDraw} detail/>
      </BusinessRecords> :
        <nav className="overview-areas overview-charts" aria-labelledby="overview-preview-title">
          {charts.map(item=><AreaChart key={item.id} area={item} rows={data.series[item.id]}
            onDraw={onDraw} period={period} pressEvents={pressEvents}/>)}
        </nav>}
    </div>}
  </div>;
}

export function BusinessMenuPreview({menu, pressEvents}) {
  return <section className="precompany-dashboard" aria-label="Business preview">
    <Card as="header" shadow="none" className="overview-companies activation-preview">
      <div className="overview-company-heading">
        <div>
          <h1>{previewMenus[menu][0]}</h1>
          <p>Changes here stay in your private preview.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button as="a" {...pressEvents} href="#/distributor/dashboard?view=business" className="overview-plans" radius="full">Business overview</Button>
          <Button as="a" {...pressEvents} href="#/distributor/setup" className="overview-action" radius="full">Company setup</Button>
        </div>
      </div>
    </Card>
    <Analytics menu={menu} pressEvents={pressEvents}/>
  </section>;
}

export function BusinessOverview({companies, pressEvents, charts}) {
  const choosing = companies.length > 0;
  return <>
    {choosing && <Card as="section" shadow="none" className="overview-companies">
      <div className="overview-company-heading">
        <h1>Choose a company</h1>
        <Button as="a" {...pressEvents} href="#/distributor/onboarding?new=1" radius="full" className="overview-action">
          <Plus size={16} aria-hidden="true"/>Register another company
        </Button>
      </div>
      <div className="overview-company-list">
        {companies.map(company=><Button key={company.id} type="button" {...pressEvents} className="overview-company"
          data-account-action="select-company" data-company={company.id}>
          <Building2 size={20} aria-hidden="true"/>
          <span><strong>{company.name}</strong><small>{company.role_label || 'Team member'}</small></span>
          <ChevronRight size={17} aria-hidden="true"/>
        </Button>)}
      </div>
    </Card>}
    {choosing ? <h2 id="overview-preview-title">Workspace preview</h2> :
      <Card as="header" shadow="none" className="overview-intro">
        <h1 id="overview-preview-title">Workspace preview</h1>
        <p>These tools require an active company and a suitable plan.</p>
        <div className="overview-actions">
          <Button as="a" {...pressEvents} href="#/distributor/setup" radius="full" className="overview-action">
            Company setup <ArrowRight size={16} aria-hidden="true"/>
          </Button>
          <Button as="a" {...pressEvents} href="#/distributor/subscription" radius="full" className="overview-plans">
            View plans
          </Button>
        </div>
      </Card>}
    {charts && !choosing ? <Analytics pressEvents={pressEvents}/> : <Links pressEvents={pressEvents}/>}
  </>;
}
