'use client';

import {useEffect,useRef,useState} from 'react';
import {Button,Card,CardBody,Input,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,
  Pagination,Select,SelectItem,Skeleton,Table,TableBody,TableCell,TableColumn,TableHeader,TableRow} from '@heroui/react';
import {ArrowDown,ArrowUpRight,ArrowRight,Check,Inbox,Plus,RefreshCw,Rocket,Search,Store,Users,Workflow} from 'lucide-react';
import {ui} from './vceo-copy.js';
import {GrowthLinks} from './owner-links.jsx';

const base='/companies/current/operations';
const sources=[
  ['marketplace','Marketplace','My Solar Leads',Store],
  ['digital','Sales Booster','Digital media leads',Rocket],
  ['direct','Direct leads','Company-generated leads',Users]
];
const states={all:'Every status',open:'Open',incoming:'Awaiting conversion',unassigned:'Unassigned',
  due:'Follow-up due',won:'Won',lost:'Lost'};
const isoDay=value=>value?new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',
  timeZone:'Asia/Kolkata'}).format(new Date(value)):'';
const permitted=permission=>window.Account.session.permissions.includes(permission);
const sum=(totals,key)=>totals.reduce((value,item)=>value+item[key],0);
const percent=(n,d)=>d?(100*n/d).toLocaleString('en-IN',{maximumFractionDigits:1})+'%':'—';

export function useCompanyData(url){
  const company=window.Account.activeCompany?.id;
  const [revision,update]=useState(0);
  const [result,setResult]=useState({});
  const key=[company,url,revision].join(':');
  useEffect(()=>{
    const controller=new AbortController();
    const current=()=>!controller.signal.aborted && window.Account.activeCompany?.id===company;
    if(!url)return;
    window.Account.api(url,'GET',undefined,{signal:controller.signal}).then(data=>{
      if(current())setResult({data,key});
    }).catch(error=>{if(current())setResult({error:error.message,key});});
    return ()=>controller.abort();
  },[company,url,key]);
  return {...(result.key===key?result:{}),refresh:()=>update(n=>n+1)};
}

export function Action({path,children,primary=false,onPress,...props}){
  return <Button variant="flat" size="sm" className={primary?'og-primary':'og-action'}
    {...(path?{as:'a',href:'#'+path}:{onPress})} {...props}>{children}</Button>;
}

export function Loader({error,refresh}){
  return error?<div role="alert" className="og-heading"><p>{error}</p>
    <Action onPress={refresh}><RefreshCw size={15}/>Try again</Action></div>:
    <div className="og-loading" role="status" aria-label={ui('Loading')}>
      {[1,2,3].map(key=><Skeleton className="og-skeleton" key={key}/>)}
    </div>;
}

function Metrics({items}){
  return <div className="og-metrics">{items.map(([name,n])=>
    <Card key={name} shadow="none"><CardBody><span>{ui(name)}</span><strong>{n}</strong></CardBody></Card>
  )}</div>;
}

export function PageNav({data,change}){
  if(!data || data.total<=data.pageSize && data.page===1)return null;
  return <Pagination size="sm" showControls aria-label={ui('Pagination')} total={Math.max(data.page,Math.ceil(data.total/data.pageSize))}
    page={data.page} onChange={change} siblings={0} boundaries={1} classNames={{cursor:'og-page'}}/>;
}

function Listing(){
  const [days,setDays]=useState('all');
  const {data,error,refresh}=useCompanyData('/companies/current/os/listing-performance'+(days==='all'?'':'?days='+days));
  return <section className="og-panel">
    <div className="og-heading">
      <h2>Listing performance</h2>
      <div className="og-actions">
        <Select aria-label="Enquiries received" className="om-period" size="sm" disallowEmptySelection
          selectedKeys={[days]} onSelectionChange={keys=>setDays([...keys][0])}>
          {['all','7','30','90'].map(n=><SelectItem key={n}>{n==='all'?'All time':'Last '+n+' days'}</SelectItem>)}
        </Select>
        <Action onPress={refresh}><RefreshCw size={14}/>Refresh</Action>
      </div>
    </div>
    {!data?<Loader error={error} refresh={refresh}/>:<>
    <div className="og-heading"><div><h2>{data.published?'Published on MY SOLAR':'Listing is not published'}</h2>
      <p>{days==='all'?data.recent+' received in the last 30 days.':'Enquiries received in the last '+days+' days and their replies to date.'} Published offers are counted as of today.</p></div></div>
    <Metrics items={[['Published offers',data.offers],['Enquiries received',data.enquiries],
      ['Enquiries opened',data.viewed],['Replied in MY SOLAR',data.replied],['Reply rate',percent(data.replied,data.enquiries)]]}/>
    <div className="og-actions">
      <Action path="/distributor/public-profile">My business listing</Action>
      <Action path="/distributor/service-areas">Service areas</Action>
      <Action path="/distributor/catalogue">Products &amp; services</Action>
      <Action primary path="/distributor/leads">My Solar Leads<ArrowUpRight size={15}/></Action>
    </div>
    </>}
  </section>;
}

function SourceMap({totals,origin,filter,selectView}){
  return <div className="og-flow">
    <div className="og-origins">{sources.map(([id,title,subtitle,Icon])=>
      <Button key={id} variant="flat" className="og-origin" aria-pressed={origin===id} onPress={()=>filter(origin===id?'':id)}>
        <Icon size={21} aria-hidden="true"/><span>{ui(title)}<small>{ui(subtitle)}</small></span>
        <strong>{totals.find(row=>row.origin===id)?.total??0}</strong>
      </Button>)}</div>
    <div className="og-connector" aria-hidden="true"/>
    <Button className="og-crm" variant="flat" aria-pressed={!origin} onPress={()=>filter('')}>
      <Workflow size={19}/><span>Autopilot CRM<small>Allocation · Follow-up · Quotation · Conversion</small></span>
      <strong>{sum(totals,'total')}</strong>
    </Button>
    <ArrowDown size={15} aria-hidden="true"/>
    <Button className="og-assistant" onPress={()=>selectView('salesAutomation')}>
      <span>Ummukulsu AI<small>Review lead assignments and follow-ups</small></span><ArrowRight size={18}/>
    </Button>
  </div>;
}

function Analytics({totals,selectView}){
  const total=sum(totals,'total'),won=sum(totals,'won');
  return <>
    <Metrics items={[['All leads & enquiries',total],['Open',sum(totals,'open')],['Won',won],['Won / total',percent(won,total)]]}/>
    <section className="og-panel"><h2>Results by source</h2>
      <p>Each request counts once, even after it becomes a CRM lead. Won means the recorded sales stage.</p>
      <div className="og-stats">{sources.map(([key,title,,Icon])=>{
        const row=totals.find(item=>item.origin===key)||{total:0,won:0,converted:0,lost:0};
        return <div key={key}><Icon size={19}/><span><b>{title}</b>
          <small>{row.total} total · {row.converted} in CRM · {row.won} won · {row.lost} lost</small></span>
          <strong>{percent(row.won,row.total)}</strong></div>;
      })}</div>
      <div className="og-actions">
        <Action onPress={()=>selectView('pipeline')}>Open Autopilot CRM</Action>
        {permitted('workspace.read') && <Action path="/distributor/reports">Business reports</Action>}
      </div>
    </section>
  </>;
}

function ConvertLead({row,close,done}){
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState('');
  const saving=useRef(false);
  const [operationKey]=useState(()=>crypto.randomUUID());
  const company=window.Account.activeCompany.id;
  async function convert(){
    if(saving.current || company!==window.Account.activeCompany?.id)return;
    saving.current=true;
    setBusy(true);fail('');
    try{
      const result=await window.Account.api(base+'/leads','POST',{operationKey,enquiryId:row.enquiry_id,contactId:null,
        title:'',source:'',interest:'',location:'',assigneeId:null,priority:'normal',nextAction:'',followUp:null});
      if(company===window.Account.activeCompany?.id)done(result);
    }catch(e){fail(e.message);}
    finally{saving.current=false;setBusy(false);}
  }
  return <Modal isOpen onClose={close} isDismissable={!busy} isKeyboardDismissDisabled={busy} hideCloseButton={busy}
    placement="center" className="og-modal">
    <ModalContent><ModalHeader>Add to the CRM?</ModalHeader><ModalBody>
      <strong>{row.title}</strong>
      <p>This will link the enquiry and its customer to a lead using your company’s assignment rules.</p>
      {error && <p role="alert">{error}</p>}
    </ModalBody><ModalFooter>
      <Action isDisabled={busy} onPress={close}>Cancel</Action>
      <Action primary isLoading={busy} onPress={convert}>Create lead</Action>
    </ModalFooter></ModalContent>
  </Modal>;
}

function Records({data,onConvert,inbox}){
  if(!data.items.length)return <div className="og-empty"><Inbox size={25}/><b>No matching records</b>
    <p>Enquiries and recorded leads will appear here.</p></div>;
  return <Table removeWrapper aria-label={inbox?'Unified inbox':'Leads and enquiries'} classNames={{table:'og-table'}}>
    <TableHeader><TableColumn isRowHeader>Enquiry or lead</TableColumn>
      <TableColumn>Progress</TableColumn><TableColumn>Actions</TableColumn></TableHeader>
    <TableBody>{data.items.map(row=>{
      const kind=sources.find(s=>s[0]===row.origin)[1];
      const record='/distributor/record?kind=leads&id='+row.id;
      const message=row.last_sender==='customer'?'Customer replied':row.last_sender==='distributor'?'Team replied':'New enquiry';
      const quote='/distributor/quotation/new?'+(row.enquiry_id?'enquiryId='+row.enquiry_id:'leadId='+row.id);
      return <TableRow key={row.id||row.enquiry_id}>
        <TableCell><b>{row.title}</b><small>{kind} · {isoDay(row.created_at)}</small>
          {row.origin==='digital'&&<small>{row.source}</small>}</TableCell>
        <TableCell><b>{inbox&&row.enquiry_id?message:row.stage.replaceAll('_',' ')}</b>
          {row.id&&row.open&&!row.assignee_id&&<small>Unassigned</small>}
          {row.next_action&&<small>{row.next_action}</small>}
          {row.follow_up&&<small>Follow up · {isoDay(row.follow_up)}</small>}
        </TableCell>
        <TableCell><div className="og-actions">
          {row.enquiry_id && <Action path={'/distributor/enquiry?id='+row.enquiry_id}>Conversation</Action>}
          {row.id && <Action path={record}>Open lead</Action>}
          {row.open && !row.id && permitted('crm.manage') &&
            <Action primary onPress={()=>onConvert(row)}>Add to CRM</Action>}
          {row.open && row.id && permitted('quotations.manage') &&
            <Action path={quote}>Quote</Action>}
        </div></TableCell>
      </TableRow>;
    })}</TableBody>
  </Table>;
}

function Leads({view,selectView,origin}){
  const [search,changeSearch]=useState('');
  const [filter,change]=useState({origin:view==='digitalLeads'?'digital':origin,page:1,status:'',search:''});
  const [selected,select]=useState(null);
  const [notice,setNotice]=useState(null);
  const set=patch=>change(prev=>({...prev,page:1,...patch}));
  useEffect(()=>{
    if(filter.search===search.trim())return;
    const id=setTimeout(()=>change(old=>({...old,search:search.trim(),page:1})),260);
    return ()=>clearTimeout(id);
  },[search,filter.search]);
  const query=new URLSearchParams(Object.entries(filter).filter(([,v])=>v));
  const {data,error,refresh}=useCompanyData(base+'/growth/pipeline?'+query);
  const [totals,keepTotals]=useState();
  useEffect(()=>{if(data)keepTotals(data.totals);},[data]);
  const summary=data?.totals??totals;
  if(!summary || (error && ['conversions','growth'].includes(view)))return <Loader error={error} refresh={refresh}/>;
  if(view==='conversions')return <Analytics totals={summary} selectView={selectView}/>;
  if(view==='growth'){
    const digital=summary.filter(s=>s.origin==='digital');
    return <>
      <Metrics items={[['Digital leads',sum(digital,'total')],['In CRM',sum(digital,'converted')],
        ['Open',sum(digital,'open')],['Won',sum(digital,'won')]]}/>
      <div className="og-panel"><h2>Sales Booster</h2><p>Track incoming requests from links shared on your channels.</p>
        <div className="og-actions">
          <Action primary onPress={()=>selectView('channels')}>Connect channels</Action>
          <Action onPress={()=>selectView('campaigns')}>Campaigns</Action>
          <Action onPress={()=>selectView('digitalLeads')}>Lead management</Action>
          <Action onPress={()=>selectView('conversions')}>Conversion analytics</Action>
        </div>
      </div>
      <SourceMap totals={summary} origin="" filter={id=>selectView(id==='digital'?'digitalLeads':'pipeline',id)} selectView={selectView}/>
    </>;
  }
  return <>
    {view==='pipeline' && <SourceMap totals={summary} origin={filter.origin} filter={origin=>set({origin})} selectView={selectView}/>}
    <div className="og-panel">
      <div className="og-heading">
        <div><h2>{view==='inbox'?'All conversations & follow-ups':view==='digitalLeads'?'Digital leads':'Leads & enquiries'}</h2>
          <p>{data?data.total+(data.total===1?' record · ':' records · '):''}Open a lead to manage its assignment and follow-up.</p></div>
        <div className="og-actions">
          {permitted('customers.read')&&<Action path="/distributor/customers">Customers</Action>}
          {permitted('quotations.read')&&<Action path="/distributor/quotations">Quotations</Action>}
          {view!=='digitalLeads'&&permitted('crm.manage')&&<Action primary path="/distributor/new?kind=leads"><Plus size={14}/>New lead</Action>}
          <Action isIconOnly isDisabled={!data&&!error} aria-label="Refresh pipeline" onPress={refresh}><RefreshCw size={15}/></Action>
        </div>
      </div>
      <div className="og-controls">
        <Input label="Search leads" value={search} maxLength={100} onValueChange={changeSearch} isClearable
          startContent={<Search size={16}/>} classNames={{inputWrapper:'og-field'}}/>
        {view!=='digitalLeads'&&<Select label="Source" selectedKeys={[filter.origin||'all']} disallowEmptySelection
          classNames={{trigger:'og-field'}} onSelectionChange={keys=>set({origin:keys.has('all')?'':[...keys][0]})}>
          {[[ 'all','All sources'],...sources].map(([key,name])=><SelectItem key={key}>{name}</SelectItem>)}
        </Select>}
        <Select label="Status" selectedKeys={[filter.status||'all']} disallowEmptySelection classNames={{trigger:'og-field'}}
          onSelectionChange={keys=>set({status:keys.has('all')?'':[...keys][0]})}>
          {Object.entries(states).map(([key,label])=><SelectItem key={key}>{label}</SelectItem>)}
        </Select>
        <PageNav data={data} change={page=>set({page})}/>
      </div>
      {notice&&<div role="status" className="og-heading"><span><Check size={15}/> {notice.message}</span>
        <Action path={'/distributor/record?kind=leads&id='+notice.id}>Open created lead</Action></div>}
      {data?<Records data={data} onConvert={select} inbox={view==='inbox'}/>:<Loader error={error} refresh={refresh}/>}
      {selected&&<ConvertLead row={selected} close={()=>select(null)} done={result=>{
        select(null);setNotice(result);refresh();
      }}/>}
    </div>
  </>;
}

const linkKinds={campaigns:'campaign',channels:'channel',chatbots:'chatbot'};

function SourceLinks({kind}){
  const [page,setPage]=useState(1);
  const result=useCompanyData(base+'/growth/links?kind='+kind+'&page='+page);
  return result.data?<GrowthLinks kind={kind} endpoint={base+'/growth/links'} data={result.data} refresh={()=>{
    if(page===1)result.refresh();else setPage(1);
  }} pager={<PageNav data={result.data} change={setPage}/>}/>:<Loader {...result}/>;
}

export function OwnerGrowth({view,selectView,canRead,origin}){
  const listing=view==='listingPerformance';
  const company=window.Account.activeCompany;
  if(!company || (!listing && !canRead))return <div className="og-panel">
    <h2>{company?'Workspace access required':'Set up your company'}</h2>
    <p>Company setup and access determine which records are available.</p>
    <div className="og-actions"><Action path={company?'/distributor/marketplace-leads':'/distributor/onboarding'}>
      {company?'Open marketplace':'Start company setup'}</Action>
      {company&&permitted('subscription.read')&&<Action path="/distributor/subscription">Plan & access</Action>}</div>
  </div>;
  return <div className="owner-growth" data-view={view}>
    {listing?<Listing/>:linkKinds[view]?<SourceLinks kind={linkKinds[view]}/>:<Leads view={view} origin={origin} selectView={selectView}/>}
  </div>;
}
