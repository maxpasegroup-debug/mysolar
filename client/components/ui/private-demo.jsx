'use client';

import {useEffect, useState} from 'react';
import {Button, Card, CardBody, Chip, Input, Modal, ModalBody, ModalContent, ModalFooter,
  ModalHeader, Pagination, Progress, Select, SelectItem, Skeleton} from '@heroui/react';
import {Activity, Bell, Boxes, BriefcaseBusiness, Building2, ChevronRight, CircleUserRound,
  ClipboardList, CreditCard, FileText, FolderKanban, House, LogOut, MessagesSquare, Package,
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

export function PrivateDemo() {
  const [view,setView] = useState('customer');
  const [section,setSection] = useState('');
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const [leaving,setLeaving] = useState(false);
  const [logoutError,setLogoutError] = useState('');
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const params=new URLSearchParams({view});
    if(section) params.set('section',section);
    window.Account.api('/auth/private-demo?'+params,'GET',undefined,{signal})
      .then(result=>{if(!signal.aborted)setData(result);})
      .catch(err=>{if(!signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[view,section,retry]);
  function change(nextView,nextSection='') {
    setError('');
    setView(nextView);
    setSection(nextSection);
  }
  async function signOut(){
    if(leaving) return;
    setLeaving(true);
    setLogoutError('');
    try {
      await window.Account.api('/auth/logout','POST',{});
      window.location.replace('/distributor/login');
    } catch(err) {
      setLogoutError(err.message);
      setLeaving(false);
    }
  }
  const sections = data?.view===view ? data.sections : [];
  const active = section || sections[0]?.id;
  const ready = sections.length>0 && data.section===active;
  const label = sections.find(item=>item.id===active)?.label;
  return <div className="private-demo" data-demo-view={view}>
    <header className="pd-glass pd-top">
      <div className="pd-brand"><SiteLogo/></div>
      <nav aria-label="Dashboard preview">
        {views.map(({id,label,icon:Icon})=><Button key={id} radius="full" aria-pressed={view===id}
          data-demo-role={id} onPress={()=>{if(view!==id)change(id);}}><Icon size={17}/>{label}</Button>)}
      </nav>
      <Button className="pd-logout" radius="full" isLoading={leaving} onPress={signOut}
        startContent={<LogOut size={16}/>}>Sign out</Button>
    </header>
    {logoutError && <p role="alert">{logoutError}</p>}
    <div className="pd-layout">
      <aside className="pd-glass">
        <div className="pd-badge"><ShieldCheck size={18}/>Private demo</div>
        <p>Read-only sample data</p>
        {sections.length>0 && <Select aria-label="Demo section" disallowEmptySelection selectedKeys={[active]}
          classNames={{base:'pd-mobile-sections',trigger:'pd-field'}}
          onSelectionChange={keys=>{const id=[...keys][0];if(id && id!==active)change(view,id);}}>
          {sections.map(item=><SelectItem key={item.id}>{item.label}</SelectItem>)}
        </Select>}
        <nav aria-label="Demo sections">
          {sections.length ? sections.map(item=>{
            const Icon=icons[item.id];
            return <Button key={item.id} data-demo-section={item.id} aria-pressed={item.id===active}
              onPress={()=>{if(active!==item.id)change(view,item.id);}}>
              <Icon size={17}/>{item.label}<span>{item.count}</span>
            </Button>;
          }) : !error && <Skeleton className="pd-placeholder"/>}
        </nav>
      </aside>
      <section className="pd-content" aria-busy={!ready && !error}>
        {error ? <Card shadow="none"><CardBody><p role="alert">{error}</p>
          <Button onPress={()=>{setError('');setRetry(r=>r+1);}}>Try again</Button></CardBody></Card> :
          ready ? <Records key={view+'-'+active} label={label} items={data.items}
            sectionIcon={view==='customer' ? icons[active] : null}/> :
            Array.from({length:pageSize+1},(_,i)=><Skeleton className="pd-placeholder" key={i}/>)}
      </section>
    </div>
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
    <div className={SectionIcon?'pd-heading pd-glass pd-customer-heading':'pd-heading'}>
      {SectionIcon && <span className="pd-section-icon"><SectionIcon aria-hidden="true" size={22}/></span>}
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
      {rows.map(row=><Button className="pd-row" variant="light" key={row.ref} data-demo-ref={row.ref} onPress={()=>setSelected(row)}>
        <span><b>{row.title}</b><small>{row.ref} · {row.detail}</small></span>
        <span>{row.city}<small>{date.format(new Date(row.date))}</small></span>
        <span>{row.amount!=null && money.format(row.amount)}</span>
        <Chip size="sm" className="pd-status">{row.status}</Chip>
        <ChevronRight size={17}/>
      </Button>)}
    </div>
    <Modal isOpen={!!selected} onClose={()=>setSelected(null)} placement="center" className="pd-dialog">
      <ModalContent>{selected && <>
        <ModalHeader>{selected.title}</ModalHeader>
        <ModalBody>
          <p>{selected.detail} · {selected.city}</p>
          <p>{selected.ref} · {date.format(new Date(selected.date))}</p>
          <p>{selected.status}{selected.amount!=null && ' · '+money.format(selected.amount)}</p>
          <small>Private demo · Sample record</small>
        </ModalBody>
        <ModalFooter><Button className="pd-current" onPress={()=>setSelected(null)}>Done</Button></ModalFooter>
      </>}</ModalContent>
    </Modal>
  </motion.div>;
}
