'use client';

import {useEffect, useState} from 'react';
import {Button, Card, CardBody, Chip, Drawer, DrawerBody, DrawerContent, DrawerHeader, Input, Modal, ModalBody, ModalContent, ModalFooter,
  ModalHeader, Pagination, Progress, Select, SelectItem, Skeleton} from '@heroui/react';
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
const money = new Intl.NumberFormat('en-IN',{currency:'INR',style:'currency',maximumFractionDigits:0});
const date = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const pageSize = 8;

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
        <div className="pd-top-title"><small>Sample data</small><strong>{role.label} workspace</strong></div>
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
          !ready ? <div aria-label="Loading sample records">{Array.from({length:4},(_,i)=><Skeleton className="pd-placeholder" key={i}/>)}</div> :
          section===home ? <Overview key={view} view={view} name={user.name} sections={sections}
            current={current} items={data.items} openSection={id=>change(view,id)}/> :
          <Records key={view+'-'+section} label={current.label} items={data.items} sectionIcon={icons[section]}/>}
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

function Overview({view,name,sections,current,items,openSection}) {
  const [selected,setSelected]=useState(null);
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
      {items.slice(0,5).map(row=><RecordRow key={row.ref} row={row} onSelect={setSelected}/>)}
    </section>
    <RecordDetails selected={selected} close={()=>setSelected(null)}/>
  </div>;
}

function Records({label,items,sectionIcon:SectionIcon}) {
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('all');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState(null);
  const statuses=[...new Set(items.map(row=>row.status))];
  const term=search.trim().toLowerCase();
  const filtered=items.filter(row=>(status==='all'||status===row.status) &&
    [row.ref,row.title,row.city,row.detail].some(text=>text.toLowerCase().includes(term)));
  const rows=filtered.slice((page-1)*pageSize,page*pageSize);
  function filter(value){setStatus(value);setPage(1);}
  function query(value){setSearch(value);setPage(1);}
  return <motion.div initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:0.2}}>
    <div className="pd-heading pd-glass">
      <span className="pd-section-icon"><SectionIcon aria-hidden="true" size={22}/></span>
      <h1>{label}</h1>
      <Chip variant="flat" className="pd-count">{items.length} samples</Chip>
    </div>
    <div className="pd-stats" data-count={statuses.length}>
      {statuses.map(name=>{
        const count=items.filter(item=>item.status===name).length;
        return <Card key={name} isPressable shadow="none" aria-pressed={status===name}
        className="pd-glass" onPress={()=>filter(status===name?'all':name)}>
        <CardBody><span>{name}</span><strong>{count}</strong>
          <Progress disableAnimation size="sm" aria-label={name+' share'} value={count} maxValue={items.length}
            classNames={{indicator:'pd-current'}}/>
        </CardBody>
      </Card>;})}
    </div>
    <div className="pd-glass pd-list">
      <div className="pd-tools">
        <Input isClearable aria-label="Search records" placeholder="Search records" value={search} onValueChange={query}
          onClear={()=>query('')} startContent={<Search size={17}/>} classNames={{inputWrapper:'pd-field'}}/>
        <Select aria-label="Status" disallowEmptySelection selectedKeys={[status]}
          onSelectionChange={keys=>filter([...keys][0]||'all')} classNames={{trigger:'pd-field'}}>
          {['all',...statuses].map(value=><SelectItem key={value}>{value==='all'?'All statuses':value}</SelectItem>)}
        </Select>
        <span aria-live="polite">{filtered.length} results</span>
        {filtered.length>pageSize && <Pagination size="sm" isCompact showControls siblings={0} boundaries={1}
          total={Math.ceil(filtered.length/pageSize)} page={page} onChange={setPage} classNames={{cursor:'pd-current'}}/>}
      </div>
      {!rows.length && <div className="pd-empty">No matching records.
        <Button onPress={()=>{query('');filter('all');}}>Clear filters</Button></div>}
      {rows.map(row=><RecordRow key={row.ref} row={row} onSelect={setSelected}/>)}
    </div>
    <RecordDetails selected={selected} close={()=>setSelected(null)}/>
  </motion.div>;
}

function RecordRow({row,onSelect}) {
  return <Button className="pd-row" variant="light" data-demo-ref={row.ref} onPress={()=>onSelect(row)}>
        <span><b>{row.title}</b><small>{row.ref} · {row.detail}</small></span>
        <span>{row.city}<small>{date.format(new Date(row.date))}</small></span>
        <span>{row.amount!=null && money.format(row.amount)}</span>
        <Chip size="sm" className="pd-status">{row.status}</Chip>
        <ChevronRight size={17}/>
      </Button>;
}

function RecordDetails({selected,close}) {
  return <Modal isOpen={!!selected} onClose={close} placement="center" className="pd-dialog">
      <ModalContent>{selected && <>
        <ModalHeader>{selected.title}</ModalHeader>
        <ModalBody>
          <p>{selected.detail} · {selected.city}</p>
          <p>{selected.ref} · {date.format(new Date(selected.date))}</p>
          <p>{selected.status}{selected.amount!=null && ' · '+money.format(selected.amount)}</p>
          <small>Sample record</small>
        </ModalBody>
        <ModalFooter><Button className="pd-current" onPress={close}>Done</Button></ModalFooter>
      </>}</ModalContent>
    </Modal>;
}
