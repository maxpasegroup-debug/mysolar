'use client';

import {useEffect, useState} from 'react';
import {Button, Card, CardBody, Chip, Drawer, DrawerBody, DrawerContent, DrawerHeader, Input, Progress, Select, SelectItem} from '@heroui/react';
import {PreviewTable} from './preview-table.jsx';
import {DashboardSkeleton} from './dashboard-skeleton.jsx';
import {Activity, Bell, Boxes, BriefcaseBusiness, Building2, ChevronRight, CircleUserRound,
  ClipboardList, CreditCard, CornerUpLeft, FileText, FolderKanban, House, LogOut, Menu, MessagesSquare, Package,
  Receipt, Search, ShieldCheck, ShoppingBag, Users, Wrench} from 'lucide-react';
import {SiteLogo} from '../site-logo.jsx';
import {motion} from 'framer-motion';

const views = [
  {id:'customer', label:'Customer', icon:House},
  {id:'owner', label:'Business owner', icon:BriefcaseBusiness},
  {id:'admin', label:'Platform admin', icon:ShieldCheck}
];
const icons = {
  enquiries: MessagesSquare, quotations: FileText, projects: FolderKanban, orders: ShoppingBag,
  invoices: Receipt, service: Wrench, notifications: Bell, leads: CircleUserRound, inventory: Boxes,
  team: Users, companies: Building2, listings: ClipboardList, products: Package,
  subscriptions: CreditCard, reviews: ShieldCheck, activity: Activity
};
const overviewSections = {
  customer: ['enquiries','quotations','orders','projects'],
  owner: ['leads','quotations','orders','inventory'],
  admin: ['companies','listings','products','reviews']
};
const overviewText = {
  customer: 'Follow your enquiries, compare quotations and track installation progress.',
  admin: 'Review company applications, listings and publication activity.'
};
const home = 'home';

export function PrivateDemo({user, initialRole, workspacePath}) {
  const [view,setView] = useState(initialRole);
  const [section,setSection] = useState(home);
  const [drawerOpen,setDrawerOpen] = useState(false);
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const [leaving,setLeaving] = useState(false);
  const [logoutError,setLogoutError] = useState('');
  const role = views.find(item=>item.id===view);

  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const params=new URLSearchParams({view});
    if(section!==home) params.set('section',section);
    window.Account.api('/auth/private-demo?'+params,'GET',undefined,{signal})
      .then(result=>{if(!signal.aborted)setData(result);})
      .catch(err=>{if(!signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[view,section,retry]);

  function change(nextView,nextSection=home) {
    setError('');
    setDrawerOpen(false);
    setView(nextView);
    setSection(nextSection);
  }

  async function signOut(){
    if(leaving) return;
    setLeaving(true);
    setLogoutError('');
    try {
      await window.Account.api('/auth/logout','POST',{});
      window.location.replace(user.accountType==='customer'?'/customer/login':'/distributor/login');
    } catch(err) {
      setLogoutError(err.message);
      setLeaving(false);
    }
  }
  const sections = data?.view===view ? data.sections : [];
  const current = section===home ? sections[0] : sections.find(item=>item.id===section);
  const ready = Boolean(current && data.section===current.id);

  const table=ready && {
    label:current.label,statuses:data.statuses,
    endpoint:'/auth/private-demo?view='+view+'&section='+current.id,
    onSaved:data.canManage?updated=>setData(previous=>previous===data?updated:previous):undefined
  };

  function navigation(){
    return <nav className="pd-section-nav" aria-label="Preview sections">
      {[{id:home,label:'Home'},...sections].map(item=>{
        const Icon=item.id===home?House:icons[item.id];
        return <Button key={item.id} variant="light" data-demo-section={item.id}
          aria-current={item.id===section?'page':undefined} aria-pressed={item.id===section}
          onPress={()=>change(view,item.id)}><Icon size={18} aria-hidden="true"/>{item.label}</Button>;
      })}
    </nav>;
  }

  return <div className="private-demo" data-demo-view={view}><div className="pd-shell">
    <aside className="pd-sidebar pd-glass">
      <div className="pd-brand"><SiteLogo/></div>
      <p className="pd-nav-label">{role.label} workspace</p>
      {navigation()}
      <div className="pd-profile"><CircleUserRound aria-hidden="true" size={20}/><span>{user.name}</span></div>
    </aside>
    <div className="pd-main">
      <header className="pd-top pd-glass">
        <Button className="pd-menu" variant="light" isIconOnly aria-label="Open navigation"
          aria-expanded={drawerOpen} onPress={()=>setDrawerOpen(true)}><Menu size={20}/></Button>
        <div className="pd-top-title"><strong>{role.label} preview</strong></div>
        <Select aria-label="Preview role" disallowEmptySelection selectedKeys={[view]}
          classNames={{base:'pd-role-select',trigger:'pd-field'}}
          onSelectionChange={keys=>{const id=[...keys][0];if(id && id!==view)change(id);}}>
          {views.map(({id,label,icon:Icon})=><SelectItem key={id} textValue={label}
            startContent={<Icon size={17} aria-hidden="true"/>}>{label}</SelectItem>)}
        </Select>
        {workspacePath && <Button className="pd-exit" variant="flat" aria-label="Return to workspace"
          onPress={()=>window.Account.navigate(workspacePath)} startContent={<CornerUpLeft size={16}/>}>Return to workspace</Button>}
        <Button className="pd-logout" variant="light" aria-label="Sign out" isLoading={leaving}
          onPress={signOut} startContent={<LogOut size={16}/>}>Sign out</Button>
      </header>
      {logoutError && <p role="alert">{logoutError}</p>}
      <section className="pd-content" aria-busy={!ready && !error}>
        {error ? <Card shadow="none"><CardBody><p role="alert">{error}</p>
          <Button onPress={()=>{setError('');setRetry(r=>r+1);}}>Try again</Button></CardBody></Card> :
          !ready ? <DashboardSkeleton kind={section===home?'dashboard':'dashboard-list'} label="Loading sample records"/> :
          section===home ? <Overview key={view} view={view} name={user.name} sections={sections}
            table={table} current={current} items={data.items} openSection={id=>change(view,id)}/> :
          <Records key={view+'-'+section} table={table} label={current.label} items={data.items} sectionIcon={icons[section]}/>}
      </section>
    </div>
  </div>
  <Drawer placement="left" size="xs" isOpen={drawerOpen} onOpenChange={setDrawerOpen}>
    <DrawerContent className="pd-drawer">
      <DrawerHeader>{role.label} workspace</DrawerHeader>
      <DrawerBody>{navigation()}</DrawerBody>
    </DrawerContent>
  </Drawer></div>;
}

function Overview({view,name,sections,current,items,openSection,table}) {
  return <div className="pd-home" data-demo-home>
    <section className="pd-hero pd-glass">
      {view!=='owner' && <small>Home</small>}<h1>{view==='owner'?'Business overview':view==='admin'?'Platform overview':name?'Hello, '+name:'Welcome back'}</h1>
      {view!=='owner' && <p>{overviewText[view]}</p>}
    </section>
    <div className="pd-summary">{overviewSections[view].map(id=>{
      const item=sections.find(entry=>entry.id===id);
      if(!item)return null;
      const Icon=icons[id];
      return <Button className="pd-summary-card" key={id} onPress={()=>openSection(id)}
        aria-label={item.label+', '+item.count+' sample records'}>
        <Icon size={20} aria-hidden="true"/><strong>{item.count}</strong><span>{item.label}</span>
      </Button>;
    })}</div>
    <section className="pd-glass pd-list">
      <div className="pd-list-heading"><h2>Recent {current.label.toLowerCase()}</h2>
        <Button variant="flat" size="sm" endContent={<ChevronRight size={15}/>} onPress={()=>openSection(current.id)}>View all</Button></div>
      <PreviewTable {...table} records={items} recent/>
    </section>
  </div>;
}

function Records({label,items,table,sectionIcon:SectionIcon}) {
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('all');
  const {statuses}=table;
  const term=search.trim().toLowerCase();
  const filtered=items.filter(row=>(status==='all'||status===row.status) &&
    [row.ref,row.title,row.city,row.detail].some(text=>text.toLowerCase().includes(term)));
  return <motion.div initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:0.2}}>
    <div className="pd-heading pd-glass">
      <span className="pd-section-icon"><SectionIcon aria-hidden="true" size={22}/></span>
      <h1>{label}</h1>
      <Chip variant="flat" className="pd-count">{items.length} records</Chip>
    </div>
    <div className="pd-stats" data-count={statuses.length}>
      {statuses.map(name=>{
        const count=items.filter(item=>item.status===name).length;
        return <Card key={name} isPressable shadow="none" aria-pressed={status===name}
        className="pd-glass" onPress={()=>setStatus(status===name?'all':name)}>
        <CardBody><span>{name}</span><strong>{count}</strong>
          <Progress disableAnimation size="sm" aria-label={name+' share'} value={count} maxValue={items.length||1}
            classNames={{indicator:'pd-current'}}/>
        </CardBody>
      </Card>;})}
    </div>
    <div className="pd-glass pd-list">
      <div className="pd-tools">
        <Input isClearable aria-label="Search records" placeholder="Search records" value={search} onValueChange={setSearch}
          onClear={()=>setSearch('')} startContent={<Search size={17}/>} classNames={{inputWrapper:'pd-field'}}/>
        <Select aria-label="Status" disallowEmptySelection selectedKeys={[status]}
          onSelectionChange={keys=>setStatus([...keys][0]||'all')} classNames={{trigger:'pd-field'}}>
          {['all',...statuses].map(value=><SelectItem key={value}>{value==='all'?'All statuses':value}</SelectItem>)}
        </Select>
      </div>
      <PreviewTable key={JSON.stringify([search,status])} {...table} records={filtered} limit={8}
        clearFilters={(status!=='all'||search)?()=>{setSearch('');setStatus('all');}:undefined}/>
    </div>
  </motion.div>;
}
