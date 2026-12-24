'use client';

import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {Button,Card,CardBody,Chip,Input,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,
  Progress,Select,SelectItem,Textarea} from '@heroui/react';
import {ArrowRight,ArrowUpRight,Building2,CalendarDays,ChartNoAxesCombined,Check,ChevronRight,Inbox,MapPin,MessageSquareText,
  Package,PackageOpen,RefreshCw,Search,Send,SlidersHorizontal,Store,Tags} from 'lucide-react';
import {Action,Loader,PageNav,useCompanyData} from './owner-growth.jsx';
import {OwnerCoverage} from './owner-coverage.jsx';
import {OwnerListing} from './owner-listing.jsx';
import {ProductPicture} from './product-gallery.jsx';

const base='/companies/current';
const report='/distributor/vceo?view=listingPerformance';
const label=value=>String(value||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const date=value=>new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
const price=o=>o.price_paise==null?label(o.price_mode):
  (o.estimated?'Est. ':'')+new Intl.NumberFormat('en-IN',{style:'currency',currency:o.currency}).format(o.price_paise/100)+' / '+o.price_unit;
const availability=['unknown','in_stock','on_request','out_of_stock','service_available'];
const leadStatuses=['unread','submitted','sent','discussion','quotation_received','preferred','closed','cancelled'];
const offerStatuses=['live','draft','pending','approved','rejected','inactive'];
const canWrite=()=>window.Account.activeCompany.lifecycle==='active' &&
  (!window.Account.activeCompany.osAccess?.managed || window.Account.activeCompany.osAccess.unlocked);
const canReadOffers=()=>canWrite()||window.Account.activeCompany.osAccess?.hadAccess;
function offerList(live=false){
  const params=new URLSearchParams();
  if(!canWrite()&&canReadOffers())params.set('access','read-only');
  if(live&&canReadOffers())params.set('status','live');
  return '/distributor/offers'+(params.size?'?'+params:'');
}

function Refresh({onPress}){
  return <Action onPress={onPress}><RefreshCw size={15}/>Refresh</Action>;
}

function Tag({children,highlight}){
  return <Chip size="sm" className={highlight?'om-tag om-highlight':'om-tag'}>{children}</Chip>;
}

function Presence(){
  const listing=useCompanyData(base+'/os/leads');
  const coverage=useCompanyData(base+'/service-areas');
  const stats=useCompanyData(base+'/os/listing-performance');
  if(!listing.data)return <Loader {...listing}/>;
  const {company,brand,published}=listing.data;
  const active=company.lifecycle==='active';
  const status=published?'Published':company.marketplace_status==='pending'?'In review':'Unpublished';
  const areas=coverage.data?.areas;
  const refresh=()=>{listing.refresh();coverage.refresh();stats.refresh();};
  const figures=stats.data;
  return <>
    <section className="og-panel">
      <div className="og-heading">
        <div><p className="om-kicker">Marketplace overview</p>
          <h1>{brand.public_name||company.name}</h1></div>
        <div className="og-actions"><Tag highlight={published}>{status}</Tag><Refresh onPress={refresh}/></div>
      </div>
      <p>{!active?'Complete setup and check your activation status before accepting enquiries.':
        published?'Customers can discover your business and send you enquiries.':
        company.marketplace_status==='pending'?'Your listing is awaiting marketplace review.':
        'Check your public details and service areas before requesting marketplace review.'}</p>
      <div className="og-actions">
        <Action primary path="/distributor/public-profile"><Store size={16}/>My business listing</Action>
        <Action path="/distributor/setup">Company setup</Action>
        {published&&<Action path={'/storefront?company='+company.id}>View storefront<ArrowUpRight size={15}/></Action>}
      </div>
    </section>
    <section className="og-panel">
      <div className="og-heading"><h2>Marketplace activity</h2>
        <Action path={report}><ChartNoAxesCombined size={16}/>Listing performance</Action></div>
      {!figures?<Loader {...stats}/>:<div className="om-stats">
        {[
          ['My Solar Leads',figures.enquiries,active?'/distributor/leads':null,Inbox],
          ['Unread',figures.enquiries-figures.viewed,active?'/distributor/leads?status=unread':null,Send],
          ['Published offers',figures.offers,active?offerList(true):null,Package],
          ['Service areas',areas?.length??'—','/distributor/service-areas',MapPin]
        ].map(([name,value,path,Icon])=><Card key={name} shadow="none" className="om-stat">
          <CardBody><Icon size={19}/><strong>{value}</strong>
            {path?<Action path={path}>{name}<ChevronRight size={15}/></Action>:<span>{name}</span>}
          </CardBody></Card>)}
      </div>}
      {coverage.error&&<Loader {...coverage}/>}
      <div className="og-actions">
        {active&&<Action path="/distributor/catalogue">Products &amp; services</Action>}
        {active&&<Action path={offerList()}>Product offers</Action>}
        {canWrite()&&window.Account.navAllowed('/distributor/crm')&&<Action path="/distributor/crm">Review follow-ups</Action>}
        {active&&!canWrite()&&<Action path="/distributor/subscription">Plan &amp; access</Action>}
        <Action path="/distributor/branding">Brand identity</Action>
        <Action path="/distributor/setup?step=business">Services &amp; coverage</Action>
      </div>
    </section>
  </>;
}

function PublishedView({website}){
  const info=useCompanyData(base+'/os/leads');
  const [page,setPage]=useState(1);
  const {company,brand,published}=info.data||{};
  const publicPage=useCompanyData(!website&&published?'/public/vendors/'+company.id+'?page='+page:null);
  if(!info.data)return <Loader {...info}/>;
  const offers=publicPage.data?.offers;
  return <>
    <section className="og-panel">
      <div className="og-heading"><div><p className="om-kicker">{brand.public_name||company.name}</p>
        <h1>{website?'Branded website':'Product offers'}</h1></div>
        <Action path="/distributor/subscription">Plan &amp; access</Action>
      </div>
      {website?<div className="om-preview"><div><b>Current public identity</b>
        <p>{brand.description}</p><p>{[brand.public_email,brand.public_phone].filter(Boolean).join(' · ')}</p></div></div>:
        <p>{published?'These are the offers currently visible to customers.':'Your business listing is unpublished.'}</p>}
      <p>{website?'Creating and publishing a branded site requires a plan with branded website access.':
        'Editing private offers requires an active workspace plan.'}</p>
      <div className="og-actions">
        <Action primary path={website?'/distributor/branding':'/distributor/catalogue'}>{website?'Edit brand identity':'Browse catalogue'}</Action>
        <Action path="/distributor/public-profile">My business listing</Action>
        {published&&<Action path={'/storefront?company='+company.id}>View storefront</Action>}
        {!website&&canReadOffers()&&<Action path={offerList()}>View saved offers</Action>}
      </div>
    </section>
    {!website&&published&&<section className="og-panel">
      {!offers?<Loader {...publicPage}/>:<>
        <div className="og-heading"><h2>Published offers · {offers.total}</h2><PageNav data={offers} change={setPage}/></div>
        {!offers.items.length&&<p>No published offers yet.</p>}
        {offers.items.map(row=><div className="og-heading" key={row.id}>
          <b>{row.product_name}</b><span>{price(row)} · {label(row.availability)}</span>
        </div>)}
      </>}
    </section>}
  </>;
}

function ProductDetails({id,close,action}){
  const result=useCompanyData('/public/products/'+id);
  const item=result.data?.product;
  return <Modal isOpen onClose={close} scrollBehavior="inside" className="og-modal">
    <ModalContent>
      <ModalHeader>{item?.name||'Product details'}</ModalHeader>
      <ModalBody>{!item?<Loader {...result}/>:<>
        <p>{[item.brand,item.model,item.category_name].filter(Boolean).join(' · ')}</p>
        <p>{item.description}</p>
        <dl className="om-facts">{Object.entries({...item.attributes,unit:item.unit,warranty:item.warranty})
          .filter(([,value])=>value!=null && value!=='').map(([name,value])=><div key={name}>
            <dt>{label(name)}</dt><dd>{Array.isArray(value)?value.join(', '):String(value)}</dd>
          </div>)}</dl>
        <p>{result.data.offers.total} published seller offers</p>
      </>}</ModalBody>
      <ModalFooter><Action onPress={close}>Close</Action>{item&&action}</ModalFooter>
    </ModalContent>
  </Modal>;
}

function LeadPreview({row,close,refresh}){
  const company=window.Account.activeCompany.id;
  const url=base+'/enquiries/'+row.id;
  const result=useCompanyData(url);
  const data=result.data;
  const [text,setText]=useState('');
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const saving=useRef(false);
  const unread=data?.recipients.some(r=>r.company_id===company&&!r.viewed_at);
  const writable=data?.permissions.includes('enquiries.manage') && !['closed','cancelled'].includes(data.enquiry.status);
  async function save(action){
    if(saving.current || company!==window.Account.activeCompany?.id)return;
    saving.current=true;
    setBusy(action);setError('');setNotice('');
    try{
      await window.Account.api(url+'/'+action,'POST',action==='view'?{}:{kind:'response',body:text.trim()});
      if(company!==window.Account.activeCompany?.id)return;
      window.Account.invalidate();
      if(action==='messages')setText('');
      setNotice(action==='view'?'Marked as read.':'Reply sent.');
      refresh();result.refresh();
    }catch(ex){setError(ex.message);}
    finally{saving.current=false;setBusy('');}
  }
  return <Modal isOpen onClose={close} isDismissable={!busy} isKeyboardDismissDisabled={!!busy}
    hideCloseButton={!!busy} scrollBehavior="inside" className="og-modal">
    <ModalContent>
      <ModalHeader>{row.title}</ModalHeader>
      <ModalBody>
        {notice&&<p role="status">{notice}</p>}
        {error&&<p role="alert">{error}</p>}
        {!data?<Loader {...result}/>:<>
          <b>{data.enquiry.requested_item}</b>
          <p>{[row.district,row.state,row.pin].filter(Boolean).join(' · ')}</p>
          {data.enquiry.requirements&&<p>{data.enquiry.requirements}</p>}
          {unread&&<div><Action onPress={()=>save('view')} isLoading={busy==='view'} isDisabled={!!busy}>
            <Check size={15}/>Mark as read</Action><small>This notifies the customer.</small></div>}
          {!!data.messages.items.length&&<div><b>Latest message</b><p>{data.messages.items[0].body}</p></div>}
          {writable&&<Textarea label="Reply to customer" value={text} maxLength={2000} onValueChange={setText}
            isDisabled={!!busy} classNames={{inputWrapper:'og-field'}}/>}
        </>}
      </ModalBody>
      <ModalFooter>
        <Action path={'/distributor/enquiry?id='+row.id} isDisabled={!!busy}>Full enquiry</Action>
        {writable&&<Action primary isDisabled={!text.trim()||!!busy} isLoading={busy==='messages'}
          onPress={()=>save('messages')}><Send size={14}/>Send reply</Action>}
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

const lists={
  leads:{title:'My Solar Leads',url:base+'/enquiries',filters:['search','status','category','area','from','to']},
  catalogue:{title:'Products & services',url:'/public/products',filters:['search','kind','category','brand','pin','price','availability','sellers']},
  offers:{title:'Product offers',url:base+'/offers',filters:['search','status']}
};

const setupSteps=[
  ['profile','Company details','Business name, address and contact details',Building2],
  ['brand','Public identity','The name and logo customers see',Store],
  ['business','Services & coverage','What you offer and where you work',MapPin]
];

function SetupProgress(){
  const setup=useCompanyData(base+'/setup');
  if(!setup.data)return <Loader {...setup}/>;
  const saved=step=>Boolean(setup.data.onboarding[step+'_saved_at']);
  const completed=setupSteps.filter(([step])=>saved(step)).length;
  const next=setupSteps.find(([step])=>!saved(step))?.[0];
  return <div className="om-progress">
    <div className="og-heading">
      <h2>Company setup</h2>
      <Progress aria-label="Company setup progress" value={completed} maxValue={setupSteps.length}
        showValueLabel valueLabel={completed+' of '+setupSteps.length+' saved'} size="sm"
        classNames={{base:'om-meter',labelWrapper:'om-count',track:'om-track',indicator:'om-completed'}}/>
    </div>
    {setupSteps.map(([step,name,hint,Icon])=>
      <Button key={step} as="a" href={'#/distributor/setup?step='+step} variant="light" className="om-step">
        <span className="om-symbol" data-current={step===next}><Icon size={20} aria-hidden="true"/></span>
        <span className="om-step-copy"><strong>{name}</strong><small>{hint}</small></span>
        {saved(step)?<span className="om-saved"><Check size={16} aria-hidden="true"/>Saved</span>:
          step===next?<Tag highlight>Next step</Tag>:null}
        <ChevronRight size={17} aria-hidden="true"/>
      </Button>)}
  </div>;
}

// This view is available before activation. Only load the owner's setup progress,
// never the live enquiries or private offers behind these two tabs.
export function MarketplaceSetup({view}){
  const {activeCompany:company,companies,permissions}=window.Account.session;
  const choose=!company && companies.length>0;
  const review=company?.lifecycle==='pending_review',suspended=company?.lifecycle==='suspended';
  const canManage=company?.role==='owner' && permissions.includes('company.onboarding.manage');
  const leads=view==='leads';
  const status=choose?'Select a company':review?'In review':suspended?'Access paused':'Setup in progress';
  const description=choose?'Choose a company to open its marketplace workspace.':
    suspended?'Marketplace access is paused. Check your company status for more information.':
    review?'Your company is waiting for approval. You can check the status of your application here.':
    company&&!canManage?'Your company owner needs to finish setting up the marketplace.':
    leads?'Finish setting up your company so customers can send enquiries about your solar services.':
    'Complete setup to browse the solar catalogue. With an active plan, you can set prices and publish offers.';
  const path=choose?'/distributor/dashboard?companies=1':review||suspended?'/distributor/setup?step=review':'/distributor/setup';
  const action=choose?'Choose company':review||suspended?'View status':company?'Continue setup':'Set up my company';
  return <div className="owner-growth owner-marketplace om-setup" data-market-view={view}>
    <section className="og-panel">
      <div className="om-intro">
        <div className="om-intro-copy">
          <Tag>{status}</Tag>
          <h1>{lists[view].title}</h1>
          <p>{description}</p>
          <div className="og-actions">
            {(!company||canManage)&&<Action primary path={path}>{action}<ArrowRight size={16}/></Action>}
            <Action path="/distributor/dashboard">Back to Home</Action>
          </div>
        </div>
        <div className="om-art" aria-hidden="true">
          <Image src={leads?'/assets/solar-customer-rooftop.webp':'/assets/solar-product-studio.webp'}
            alt="" fill sizes="(max-width: 660px) 125px, (max-width: 1200px) 30vw, 400px"/>
        </div>
      </div>
      {canManage&&!review&&!suspended&&<SetupProgress/>}
    </section>
  </div>;
}

function LeadRow({item,preview}){
  const location=[item.district,item.state,item.pin].filter(Boolean).join(' · ');
  return <Card as="article" shadow="none" className="og-item om-lead">
    <CardBody className="om-record">
      <span className="om-symbol" data-unread={!item.viewed_at}><MessageSquareText size={20} aria-hidden="true"/></span>
      <div className="om-info">
        <div className="om-lead-title"><h3>{item.title}</h3>{!item.viewed_at&&<Tag highlight>Unread</Tag>}</div>
        <p>{item.requested_item}</p>
        <div className="om-meta">
          {location&&<small><MapPin size={14} aria-hidden="true"/>{location}</small>}
          <small><CalendarDays size={14} aria-hidden="true"/>{date(item.created_at)}</small>
        </div>
      </div>
      <div className="om-status"><Tag>{label(item.status)}</Tag></div>
      <div className="og-actions om-row-actions">
        <Action path={'/distributor/enquiry?id='+item.id}>Full enquiry<ArrowUpRight size={14}/></Action>
        <Action primary onPress={preview}>Preview<ChevronRight size={14}/></Action>
      </div>
    </CardBody>
  </Card>;
}

function ProductRow({item,category,offer,preview,action}){
  const model=[item.brand,item.model,offer?.distributor_sku].filter(Boolean).join(' · ');
  return <Card as="article" shadow="none" className="og-item om-product">
    <CardBody className="om-record">
      <div className="om-photo"><ProductPicture product={item} category={category} showIllustrationLabel/></div>
      <div className="om-info">
        <div className="og-actions">
          <Tag>{item.category_name||label(item.kind)}</Tag>
          {offer&&<Tag highlight={offer.live}>{offer.live?'Live':label(offer.status)+' · Private'}</Tag>}
        </div>
        <h3>{item.name}</h3>
        {model&&<p>{model}</p>}
        <small>{offer?price(offer)+' · '+label(offer.availability):
          item.offer_count+' published seller '+(Number(item.offer_count)===1?'offer':'offers')}</small>
      </div>
      <div className="og-actions om-row-actions">
        <Action onPress={preview}>Details</Action>
        {action}
      </div>
    </CardBody>
  </Card>;
}

function ListView({view,route}){
  const leads=view==='leads',catalogue=view==='catalogue',offers=view==='offers';
  const {title,url,filters}=lists[view];
  const [filter,setFilter]=useState(()=>{
    const params=new URLSearchParams(route.split('?')[1]);
    return Object.fromEntries([...filters,'page'].filter(k=>params.get(k)).map(k=>[k,params.get(k)]));
  });
  const [draft,setDraft]=useState(filter);
  const [expanded,setExpanded]=useState(false);
  const [selected,select]=useState(null);
  const [categories,setCategories]=useState([]);
  const query=new URLSearchParams(Object.entries(filter).filter(([key,value])=>value&&(key!=='page'||Number(value)>1))).toString();
  const result=useCompanyData(url+(query?'?'+query:''));
  const {data}=result;
  useEffect(()=>{if(data?.categories)setCategories(data.categories);},[data]);
  const ids=catalogue&&data?.items.map(item=>item.id).join(',');
  const match=useCompanyData(ids&&canReadOffers()?base+'/offers?productIds='+ids:null);
  const matches=new Map(match.data?.items.map(item=>[item.product_id,item]));
  const refresh=()=>{result.refresh();match.refresh();};
  const apply=next=>{setDraft(next);setFilter(next);setExpanded(false);};
  const input=(key,name,type='text',max=100)=><Input {...(key==='search'&&!offers?{'aria-label':name,placeholder:name}:{label:name})}
    type={type} value={draft[key]||''}
    onValueChange={value=>setDraft(current=>({...current,[key]:value}))} maxLength={max}
    startContent={key==='search'?<Search size={16}/>:null} classNames={{inputWrapper:'og-field'}}/>;
  const dropdown=(key,name,values)=><Select label={name} disallowEmptySelection
    selectedKeys={[draft[key]||'all']} classNames={{trigger:'og-field'}}
    onSelectionChange={keys=>setDraft(current=>({...current,[key]:keys.has('all')?'':[...keys][0]}))}>
    {[{id:'all',name:'All'},...values].map(item=><SelectItem key={item.id||item}>{item.name||label(item)}</SelectItem>)}
  </Select>;
  function editor(productId,offer){
    if(!canWrite())return null;
    if(catalogue&&!match.data)return null;
    return <Action primary path={'/distributor/offer?'+(offer?'id='+offer.id:'product='+productId)}>
      {offer?'Manage offer':'Add offer'}<ChevronRight size={14}/></Action>;
  }
  return <>
    <section className="og-panel om-list-head">
      <div className="og-heading">
        <div className="om-list-title">
          {offers?<p className="om-kicker">My Solar Marketplace</p>:
            <span className="om-symbol">{leads?<Inbox size={21}/>:<Package size={21}/>}</span>}
          <h1>{title}</h1>
        </div>
        <div className="og-actions">
          {leads?<Action path={report}><ChartNoAxesCombined size={16}/>Listing performance</Action>:<>
            {offers&&<Action path="/distributor/catalogue">Browse catalogue</Action>}
            {catalogue&&<Action path={offerList()}><Tags size={15}/>Product offers</Action>}
            <Action path="/distributor/service-areas">{catalogue&&<MapPin size={15}/>}Service areas</Action>
          </>}
          {offers?<Refresh onPress={refresh}/>:<Action isIconOnly aria-label="Refresh" title="Refresh" onPress={refresh}>
            <RefreshCw size={16}/></Action>}
        </div>
      </div>
      {!leads&&!canWrite()&&<div className="og-heading"><p>Browse the catalogue here. Managing offers requires an active workspace plan.</p>
        <Action path="/distributor/subscription">Plan &amp; access</Action></div>}
      <form className="om-form" onSubmit={event=>{event.preventDefault();apply({...draft,page:1});}}>
        <div className="og-controls om-basic">
          {input('search',leads?'Search enquiries':'Product, brand or model','search')}
          {offers&&dropdown('status','Status',offerStatuses)}
          {!offers&&<Action className="og-action om-toggle" type="button" aria-expanded={expanded} aria-controls="om-filters"
            onPress={()=>setExpanded(value=>!value)}><SlidersHorizontal size={15}/>Filters</Action>}
          <div className="og-actions">
            <Button type="submit" className="og-primary" size="sm">{offers&&<Search size={15}/>}Search</Button>
            <Action type="button" onPress={()=>apply({})}>Reset</Action>
          </div>
        </div>
        {!offers&&<div id="om-filters" className="og-controls om-advanced" data-expanded={expanded}>
          {catalogue?dropdown('kind','Type',['product','service']):dropdown('status','Status',leadStatuses)}
          {dropdown('category','Category',categories.filter(c=>c.has_products!==false||c.id===draft.category))}
          {catalogue&&input('brand','Brand')}
          {leads&&input('area','Service area or PIN')}
          {leads&&<>{input('from','From date','date')}{input('to','To date','date')}</>}
          {catalogue&&<>{input('pin','Delivery PIN','text',6)}
            {dropdown('price','Price',['price_available','request_quote','contact_distributor'])}
            {dropdown('availability','Availability',availability)}
            {dropdown('sellers','Seller offers',[{id:'available',name:'With offers'}])}</>}
        </div>}
        {!offers&&<div className="om-applied">
          {filters.filter(k=>k!=='search'&&filter[k]).map(k=><Chip key={k} size="sm" className="om-tag"
            onClose={()=>apply({...filter,[k]:'',page:1})}>{label(k)} · {k==='category'?categories.find(c=>c.id===filter[k])?.name||'Selected':label(filter[k])}</Chip>)}
        </div>}
      </form>
    </section>
    <section className="og-panel om-results" aria-label={title+' results'}>
      {!data?<Loader {...result}/>:<>
        <div className="og-heading">
          <h2 aria-live="polite">{data.total} {leads?(data.total===1?'enquiry':'enquiries'):offers?(data.total===1?'offer':'offers'):(data.total===1?'listing':'listings')}</h2>
          <PageNav data={data} change={page=>setFilter({...filter,page})}/>
        </div>
        {match.error&&<Loader {...match}/>}
        {!data.items.length?<div className="og-empty">
          <span className="om-symbol">{catalogue?<PackageOpen size={26}/>:<Inbox size={26}/>}</span>
          <b>{query?'No matches found':leads?'No enquiries yet':offers?'No offers yet':'No published products or services yet'}</b>
          {!offers&&<p>{query?'Try a different search or clear your filters.':leads?
            'Customer requests will appear here when they reach your business.':
            'You can add offers once products and services are published.'}</p>}
          {query?<Action onPress={()=>apply({})}>Clear filters</Action>:
            <Action path={offers?'/distributor/catalogue':'/distributor/public-profile'}>{offers?'Browse catalogue':'My business listing'}</Action>}
        </div>:<div className={catalogue?'om-grid':'om-rows'}>
          {data.items.map(item=>{
            const preview=()=>select(item);
            if(leads)return <LeadRow key={item.id} item={item} preview={preview}/>;
            if(catalogue){
              const offer=matches.get(item.id);
              return <ProductRow key={item.id} item={item} category={categories.find(c=>c.id===item.category_id)}
                preview={preview} offer={offer} action={editor(item.id,offer)}/>;
            }
            return <Card key={item.id} shadow="none" className="og-item">
              <CardBody className="om-record">
                <div className="om-info">
                  <div className="og-actions">
                    <Tag highlight={item.live}>{item.live?'Live':label(item.status)+' · Private'}</Tag>
                  </div>
                  <h3>{item.product_name}</h3>
                  <p>{[item.brand,item.model,item.distributor_sku].filter(Boolean).join(' · ')}</p>
                  <small>{price(item)} · {label(item.availability)}</small>
                </div>
                <div className="og-actions">{editor(item.product_id,item)}</div>
              </CardBody>
            </Card>;
          })}
        </div>}
      </>}
    </section>
    {selected&&(leads?<LeadPreview row={selected} close={()=>select(null)} refresh={refresh}/>:
      <ProductDetails id={selected.id} close={()=>select(null)} action={editor(selected.id,matches.get(selected.id))}/>)}
  </>;
}

export function OwnerMarketplace({view,route,pressEvents}){
  const directory=view==='catalogue'||view==='leads';
  return <div className={'owner-growth owner-marketplace'+(directory?' om-directory':'')} data-market-view={view}>
    {view==='coverage'&&<OwnerCoverage/>}
    {lists[view]&&<ListView view={view} route={route}/>}
    {view==='profile'&&<OwnerListing pressEvents={pressEvents}/>}
    {view==='overview'&&<Presence/>}
    {(view==='published'||view==='website-access')&&<PublishedView website={view==='website-access'}/>}
  </div>;
}
