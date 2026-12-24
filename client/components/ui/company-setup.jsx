'use client';

import {useState} from 'react';
import Image from 'next/image';
import {Button,Chip,Dropdown,DropdownItem,DropdownMenu,DropdownTrigger,
  Modal,ModalBody,ModalContent,ModalFooter,ModalHeader} from '@heroui/react';
import {ArrowRight,ArrowUpRight,BookOpen,Building2,Check,ChevronDown,ClipboardCheck,Clock3,
  Eye,History,House,Layers3,LockKeyhole,Mail,MapPin,Pencil,Phone,Store,Users} from 'lucide-react';
import {Action} from './owner-growth.jsx';
import {CompanyDetails} from './company-details.jsx';
import {CompanyCoverage} from './company-coverage.jsx';
import {CompanyPlan} from './company-plan.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {PublicIdentity} from './public-identity.jsx';
import {listingOverlay,ReviewAction,reviewState} from './owner-listing.jsx';

const steps=[
  ['profile','Company details'],['brand','Public identity'],
  ['business','Services & coverage'],['review','Activation review']
];
const tools=[
  ['/distributor/dashboard?view=business','Today',House],
  ['/distributor/setup','Company setup',Building2],
  ['/distributor/team','Team',Users],
  ['/distributor/setup?step=guide','Setup guide',BookOpen],
  ['/distributor/setup?step=delivery','Onboarding & delivery checks',ClipboardCheck]
];
const statusNames={pending_review:'Pending review',pending:'Pending review',onboarding:'In progress'};
const label=value=>statusNames[value]||String(value||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const when=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const stepPath=key=>'/distributor/setup?step='+key;

function SetupHeader({step,onboarding={},locked}){
  const plan=step==='sia';
  const owner=window.Account.activeCompany?.role==='owner';
  const saved=key=>Boolean(onboarding[key+'_saved_at']);
  const total=steps.filter(([key])=>saved(key)).length;
  return <section className="og-panel cs-header">
    <div className="og-heading">
      <div className="cs-title">
        <h1>{plan?'Workspace plan':'Company setup'}</h1>
        <Chip size="sm" className="cs-chip">{plan?<><LockKeyhole size={13}/> Private</>:total+' of 3 saved'}</Chip>
      </div>
      <div className="og-actions">
        {owner&&!plan&&<Action path={stepPath('sia')}><UmmukulsuAvatar size={23}/>Workspace plan</Action>}
        <Dropdown placement="bottom-end" classNames={{content:'ol-menu'}}>
          <DropdownTrigger><Button size="sm" className="og-action">More<ChevronDown size={15}/></Button></DropdownTrigger>
          <DropdownMenu aria-label="Setup tools" onAction={path=>window.Account.navigate(path)}>
            {tools.filter(([path])=>window.Account.navAllowed(path.split('?')[0])).map(([path,name,Icon])=>
              <DropdownItem key={path} startContent={<Icon size={16}/>}>{name}</DropdownItem>)}
          </DropdownMenu>
        </Dropdown>
      </div>
    </div>
    <nav className="cs-steps" aria-label="Company setup steps">
      {steps.map(([key,name],i)=><Button key={key} as="a" href={'#'+stepPath(key)}
        aria-current={step===key?'step':undefined} className="cs-step" data-saved={saved(key)}>
        <span>{key==='review'?<ClipboardCheck size={16} aria-hidden="true"/>:
          saved(key)?<Check size={17} aria-label="Saved" strokeWidth={2.4}/>:i+1}</span>
        {name}
      </Button>)}
    </nav>
    {locked&&step!=='review'&&<div className="cs-readonly"><LockKeyhole size={16}/>
      <p>{locked==='suspended'?'Editing is paused while your company is suspended.':'Editing is paused during review.'}</p>
      <Action path={stepPath('review')}>View status<ArrowRight size={15}/></Action>
    </div>}
  </section>;
}

function SectionTitle({icon:Icon,title,step,locked}){
  const verb=locked?'View':'Edit';
  return <div className="og-heading">
    <h2><Icon size={19}/>{title}</h2>
    <Action path={stepPath(step)} aria-label={verb+' '+title}>
      {locked?<Eye size={14}/>:<Pencil size={14}/>}{verb}
    </Action>
  </div>;
}

function Contacts({phone,email}){
  return <div className="cs-contacts">
    {email&&<span><Mail size={15}/>{email}</span>}
    {phone&&<span><Phone size={15}/>{phone}</span>}
    {!email&&!phone&&<span>No contact details saved</span>}
  </div>;
}

function Chips({items}){
  return <div className="cs-chips">{items.map((item,index)=>
    <Chip key={index} className="cs-chip">{item}</Chip>)}</div>;
}

function Areas({areas}){
  const [open,setOpen]=useState(false);
  return <>
    <div className="cs-area-title">
      <h3><MapPin size={16}/>Service areas <span>({areas.length})</span></h3>
      {areas.length>4&&<Action onPress={()=>setOpen(true)}>View all {areas.length}<ArrowUpRight size={14}/></Action>}
    </div>
    {areas.length?<Chips items={areas.slice(0,4)}/>:<p>No service areas saved.</p>}
    <Modal isOpen={open} onOpenChange={setOpen} placement="center" classNames={listingOverlay}
      className="og-modal ol-dialog cs-areas" scrollBehavior="inside" size="lg">
      <ModalContent>
        <ModalHeader>Service areas ({areas.length})</ModalHeader>
        <ModalBody><Chips items={areas}/></ModalBody>
        <ModalFooter><Action onPress={()=>setOpen(false)}>Close</Action></ModalFooter>
      </ModalContent>
    </Modal>
  </>;
}

function Profiles({data,locked}){
  const {company,profile,brand,business}=data;
  const address=[profile.address,profile.district||company.city,profile.state].filter(Boolean).join(', ');
  return <section className="og-panel cs-profiles" aria-label="Saved details">
    <section>
      <SectionTitle title="Company profile" icon={Building2} step="profile" locked={locked}/>
      <dl className="cs-facts">
        <div><dt>Legal name</dt><dd>{profile.legal_name||'Not provided'}</dd></div>
        <div><dt>Display name</dt><dd>{company.name}</dd></div>
        <div><dt>Business contact</dt><dd><Contacts email={company.business_email} phone={company.phone}/></dd></div>
        <div><dt>Location</dt><dd>{[address,profile.pin_code].filter(Boolean).join(' ')||'Not provided'}</dd></div>
      </dl>
    </section>
    <section>
      <SectionTitle title="Brand identity" icon={Store} step="brand" locked={locked}/>
      <h3>{brand.public_name||company.name}</h3>
      <p className="cs-description">{brand.description||'No description saved.'}</p>
      <div className="cs-public"><span>Public contact</span>
        <Contacts email={brand.public_email} phone={brand.public_phone}/>
      </div>
    </section>
    <section>
      <SectionTitle title="Business profile" icon={Layers3} step="business" locked={locked}/>
      {business.services.length?<Chips items={business.services.map(label)}/>:<p>No services saved.</p>}
      <Areas areas={business.service_areas}/>
    </section>
  </section>;
}

function StatusChip({value}){
  const pending=['pending','pending_review'].includes(value);
  const saved=['active','approved'].includes(value);
  return <Chip size="sm" className="cs-state" data-tone={pending?'pending':saved?'saved':'neutral'}
    startContent={pending?<Clock3 size={14}/>:saved?<Check size={14}/>:undefined}>{label(value)}</Chip>;
}

function Activation({data,pressEvents,notice}){
  const {company,brand,business,onboarding}=data;
  const live=company.lifecycle==='active'&&company.storefront_published;
  const state=reviewState(company,onboarding,live);
  return <section className="og-panel cs-activation">
    <div className="cs-summary">
      <div><h2>Activation review</h2><strong>{brand.public_name||company.name}</strong></div>
      <div className="cs-art"><Image src="/assets/solar-site-planning.webp" alt="" fill sizes="(max-width: 750px) 140px, 180px"/></div>
    </div>
    <dl className="cs-states">
      <div><dt>Company</dt><dd><StatusChip value={company.lifecycle}/></dd></div>
      <div><dt>Marketplace</dt><dd><StatusChip value={company.marketplace_status}/></dd></div>
      <div><dt>Marketplace interest</dt><dd>{business.marketplace_requested?'Requested':'Not requested'}</dd></div>
    </dl>
    <p>{state.note}</p>
    {company.marketplace_status==='approved'&&<p>Marketplace approval does not verify the business.</p>}
    <div id="account-feedback" role="status" aria-live="polite">{notice}</div>
    <ReviewAction state={state} company={company} pressEvents={pressEvents}/>
    {live&&<Action path={'/storefront?company='+company.id}>Open public storefront<ArrowUpRight size={15}/></Action>}
  </section>;
}

function Timeline({items}){
  const [expanded,setExpanded]=useState(false);
  return <section className="og-panel cs-timeline">
    <h2><History size={19}/>Review &amp; activity</h2>
    {!items.length?<p>No review events yet.</p>:<ol>
      {items.slice(0,expanded?items.length:3).map(item=><li key={item.id}>
        <strong>{label(item.kind)}</strong>
        <small>{item.operator||'Company event'} · <time dateTime={item.created_at}>{when.format(new Date(item.created_at))}</time></small>
        {item.previous_state&&<div>{label(item.previous_state)}<ArrowRight size={14} aria-label="to"/>{label(item.new_state)}</div>}
        {item.reason&&<p>{item.reason}</p>}
      </li>)}
    </ol>}
    {items.length>3&&<Action aria-expanded={expanded} onPress={()=>setExpanded(v=>!v)}>
      {expanded?'Show recent activity':'Show all '+items.length+' events'}<ChevronDown size={15}/>
    </Action>}
  </section>;
}

export function CompanySetup({data,step,pressEvents,notice}){
  const locked=['pending_review','suspended'].includes(data.company.lifecycle)?data.company.lifecycle:null;
  const chat=step==='sia'&&locked!=='suspended'&&window.Account.navAllowed('/distributor/vceo')
    ?'/distributor/vceo?view=chat':null;
  return <div className="owner-growth cs-workspace">
    <SetupHeader step={step} locked={locked} onboarding={data.onboarding}/>
    {step==='sia'&&<CompanyPlan data={data} locked={locked} notice={notice} chat={chat}/>}
    {step==='profile'&&<CompanyDetails data={data} locked={locked} notice={notice}/>}
    {step==='brand'&&<PublicIdentity data={data} locked={locked} notice={notice}/>}
    {step==='business'&&<CompanyCoverage data={data} locked={locked} notice={notice}/>}
    {step==='review'&&<div className="cs-review">
      <Activation data={data} pressEvents={pressEvents} notice={notice}/>
      <Profiles data={data} locked={locked}/>
      <Timeline items={data.history}/>
    </div>}
  </div>;
}
