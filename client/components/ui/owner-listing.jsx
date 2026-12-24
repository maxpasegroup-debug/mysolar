'use client';

import {useState} from 'react';
import Image from 'next/image';
import {Avatar,Button,Chip,Dropdown,DropdownItem,DropdownMenu,DropdownTrigger,
  Modal,ModalBody,ModalContent,ModalFooter,ModalHeader} from '@heroui/react';
import {ArrowUpRight,Building2,ChevronRight,Ellipsis,Globe,History,Layers3,Mail,
  MapPin,Package,Pencil,Phone,RefreshCw,Settings2,Store} from 'lucide-react';
import {Action,Loader,useCompanyData} from './owner-growth.jsx';

const base='/companies/current';
export const listingOverlay={wrapper:'ol-overlay',backdrop:'ol-backdrop'};
const states={pending_review:'In review',onboarding:'In progress',pending:'In review'};
const label=value=>states[value]||String(value||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const join=values=>values.filter(Boolean).join(', ');
const timestamp=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

function ListingTools({active}){
  const tools=[
    ['/distributor/setup','Company setup',Settings2],
    ['/distributor/website','Branded website',Globe],
    ...(active?[['/distributor/catalogue','Products & services',Package]]:[])
  ];
  return <Dropdown placement="bottom-start" classNames={{content:'ol-menu'}}>
    <DropdownTrigger>
      <Button className="og-action" isIconOnly aria-label="Listing tools" title="Listing tools"><Ellipsis size={19}/></Button>
    </DropdownTrigger>
    <DropdownMenu aria-label="Listing tools" onAction={path=>window.Account.navigate(path)}>
      {tools.map(([path,name,Icon])=><DropdownItem key={path} startContent={<Icon size={17}/>}>{name}</DropdownItem>)}
    </DropdownMenu>
  </Dropdown>;
}

function ListingHero({company,brand,published,refresh}){
  const name=brand.public_name||company.name;
  const status=published?'Published':company.marketplace_status==='pending'?'In review':'Unpublished';
  return <section className="og-panel ol-banner">
    <div className="ol-cover">
      <Image src="/assets/solar-business-storefront.webp" alt="" fill sizes="(max-width: 740px) 100vw, 44vw"/>
      <Action isIconOnly aria-label="Refresh listing" title="Refresh listing" onPress={refresh}><RefreshCw size={17}/></Action>
    </div>
    <div className="ol-identity">
      <div className="ol-caption"><Store size={16}/>My business listing
        <Chip size="sm" className={'om-tag'+(published?' om-highlight':'')}>{status}</Chip>
      </div>
      <div className="ol-name">
        {brand.logo_url&&<Avatar src={brand.logo_url} aria-hidden="true" name={name} radius="md"/>}
        <h1>{name}</h1>
      </div>
      <p>{brand.description||'Add a short description to tell customers what your business offers.'}</p>
      <div className="ol-contacts">
        {brand.public_phone&&<span><Phone size={15}/>{brand.public_phone}</span>}
        {brand.public_email&&<span><Mail size={15}/>{brand.public_email}</span>}
        {!brand.public_phone&&!brand.public_email&&<span><Mail size={15}/>No public contact details</span>}
      </div>
      <div className="og-actions">
        <Action primary path="/distributor/branding"><Pencil size={15}/>Edit public identity</Action>
        {published?<Action path={'/storefront?company='+company.id}>View storefront<ArrowUpRight size={15}/></Action>:
          <Action path="/distributor/setup">Company setup</Action>}
        <ListingTools active={company.lifecycle==='active'}/>
      </div>
    </div>
  </section>;
}

function ListingGroup({icon:Icon,name,items,source,empty,action,path}){
  return <section className="ol-group">
    <div className="og-heading">
      <h2><span className="om-symbol"><Icon size={19}/></span>{name}
        {items&&<Chip size="sm" className="ol-total">{items.length}</Chip>}
      </h2>
      <Action path={path}>{action}<ChevronRight size={15}/></Action>
    </div>
    {!items?<Loader {...source}/>:items.length?
      <div className="ol-tags">{items.map((item,i)=>
        <Chip key={i} className="ol-tag">{item}</Chip>)}</div>:<p>{empty}</p>}
  </section>;
}

export function reviewState(company,onboarding,published){
  const {lifecycle,marketplace_status:market}=company;
  if(lifecycle==='suspended')return {note:'Company access is suspended. Contact support to discuss reactivation.'};
  if(lifecycle==='pending_review')return {note:'Your company is under review. Withdraw the submission if you need to make changes.',
    action:'withdraw',title:'Withdraw to edit',confirm:'You will need to submit the company again after editing.'};
  if(lifecycle!=='active'){
    const saved=[onboarding.profile_saved_at,onboarding.brand_saved_at,onboarding.business_saved_at].filter(Boolean).length;
    return saved<3?{note:saved+' of 3 setup steps saved. Complete your company details, public identity and services before submitting.'}:
      {note:'Your setup is saved. Activation and marketplace publication are reviewed separately.',
        action:'submit',title:'Submit for activation review'};
  }
  if(market==='pending'||market==='approved')return {
    note:published?'Customers can find your business in the marketplace.':market==='pending'?
      'Your listing is awaiting review. It will stay private until published.':'Your listing is approved and awaiting publication.',
    action:'market-withdraw',title:'Withdraw marketplace inclusion',
    confirm:published?'Customers will no longer see your listing. You’ll need a new review to publish it again.':
      'This will withdraw your marketplace request. You can request another review later.'};
  return {note:'Check your public details and coverage before requesting marketplace review.',
    action:'market-request',title:'Request marketplace review'};
}

function CompanyDetails({data}){
  const {company,profile,business}=data;
  const fields=[
    ['Legal name',profile.legal_name],['Display name',company.name],
    ['Business contact',[company.business_email,company.phone].filter(Boolean).join(' · ')],
    ['Location',join([profile.address,profile.district||company.city,profile.state,profile.pin_code])],
    ['Setup service areas',join(business.service_areas)],
    ['Marketplace interest',business.marketplace_requested?'Requested':'Not requested']
  ];
  return <dl className="om-facts">{fields.map(([name,value])=>
    <div key={name}><dt>{name}</dt><dd>{value||'Not provided'}</dd></div>)}</dl>;
}

function Activity({items}){
  return items.length?<ol className="ol-history">{items.map(entry=><li key={entry.id}>
    <strong>{label(entry.kind)}</strong>
    <small>{entry.operator||'Company event'} · {timestamp.format(new Date(entry.created_at))}</small>
    {entry.previous_state&&<span>{label(entry.previous_state)} → {label(entry.new_state)}</span>}
    {entry.reason&&<p>{entry.reason}</p>}
  </li>)}</ol>:<p>No review events yet.</p>;
}

export function ReviewAction({state,company,pressEvents}){
  const [open,setOpen]=useState(false);
  const {action,title,confirm}=state;
  if(!action)return null;
  const reviewButton=<Button type="button" className="og-primary" data-org-action={action}
    data-revision={company.revision} {...pressEvents}>{title}</Button>;
  if(!confirm)return reviewButton;
  return <>
    <Action onPress={()=>setOpen(true)}>{title}</Action>
    <Modal isOpen={open} onOpenChange={setOpen} placement="center" scrollBehavior="inside"
      classNames={listingOverlay} className="og-modal ol-dialog" size="md">
      <ModalContent>
        <ModalHeader>{title}</ModalHeader>
        <ModalBody><p>{confirm}</p><p className="org-feedback" role="alert"/></ModalBody>
        <ModalFooter><Action onPress={()=>setOpen(false)}>Cancel</Action>{reviewButton}</ModalFooter>
      </ModalContent>
    </Modal>
  </>;
}

function ListingStatus({data,published,pressEvents}){
  const [dialog,setDialog]=useState(null);
  const {company,onboarding,history}=data;
  const state=reviewState(company,onboarding,published);
  const close=()=>setDialog(null);
  return <section className="og-panel ol-status">
    <div className="og-heading">
      <h2>Listing status</h2>
      <Action onPress={()=>setDialog('history')}><History size={15}/>Review history</Action>
    </div>
    <dl>
      {[['Company',company.lifecycle],['Marketplace review',company.marketplace_status]].map(([name,state])=>
        <div key={name}><dt>{name}</dt><dd>
          <Chip size="sm" className={['active','approved'].includes(state)?'om-tag om-highlight':'ol-total'}>{label(state)}</Chip>
        </dd></div>)}
    </dl>
    <p>{state.note}</p>
    <ReviewAction state={state} company={company} pressEvents={pressEvents}/>
    <Action onPress={()=>setDialog('details')}><Building2 size={16}/>Company details<ChevronRight size={16}/></Action>
    <Modal isOpen={!!dialog} onClose={close} scrollBehavior="inside" placement="center"
      classNames={listingOverlay} className="og-modal ol-dialog" size="lg">
      <ModalContent>
        <ModalHeader>{dialog==='history'?'Review and company activity':'Company details'}</ModalHeader>
        <ModalBody>
          {dialog==='history'?<Activity items={history}/>:<CompanyDetails data={data}/>}
        </ModalBody>
        <ModalFooter>
          <Action onPress={close}>Close</Action>
          {dialog==='details'&&<Action primary path="/distributor/setup?step=profile">Edit company details</Action>}
        </ModalFooter>
      </ModalContent>
    </Modal>
  </section>;
}

export function OwnerListing({pressEvents}){
  const setup=useCompanyData(base+'/setup');
  // The marketplace visibility check also accounts for publication eligibility.
  const listing=useCompanyData(base+'/os/leads');
  const coverage=useCompanyData(base+'/service-areas');
  const refresh=()=>{setup.refresh();listing.refresh();coverage.refresh();};
  if(!setup.data||!listing.data)return <section className="og-panel"><Loader error={setup.error||listing.error} refresh={refresh}/></section>;
  const {company,brand,business}=setup.data;
  const {published}=listing.data;
  return <>
    <ListingHero company={company} brand={brand} published={published} refresh={refresh}/>
    <div className="ol-body">
      <div className="og-panel om-preview ol-offering">
        <ListingGroup icon={Layers3} name="Services" items={business.services.map(label)} action="Edit services"
          path="/distributor/setup?step=business" empty="Choose the solar services you offer."/>
        <ListingGroup icon={MapPin} name="Service areas" items={coverage.data?.areas.map(area=>area.label)}
          source={coverage} action="Manage service areas" path="/distributor/service-areas"
          empty="Add the locations where you serve customers."/>
      </div>
      <ListingStatus data={setup.data} published={published} pressEvents={pressEvents}/>
    </div>
  </>;
}
