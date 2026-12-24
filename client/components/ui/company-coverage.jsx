'use client';

import {useRef,useState} from 'react';
import {Button,Checkbox,CheckboxGroup,Chip,Form,Input,Modal,ModalBody,ModalContent,ModalFooter,
  ModalHeader,Radio,RadioGroup,Switch,Textarea} from '@heroui/react';
import {ArrowRight,BatteryCharging,Check,House,Info,Layers3,Mail,MapPin,MessageSquareText,
  PanelsTopLeft,Pencil,Phone,Plus,Search,Store,Sun,Unplug,Wrench,X} from 'lucide-react';
import {listingAreasMaxLength} from '../../../shared/listing-areas.js';
import {listingOverlay} from './owner-listing.jsx';

const services=[
  ['solar_panels','Solar panels',PanelsTopLeft],['inverters','Inverters',Unplug],
  ['batteries','Batteries',BatteryCharging],['rooftop_installation','Rooftop installation',House],
  ['maintenance','Maintenance',Wrench],['energy_consultation','Energy consultation',MessageSquareText]
];
const methods=[['email','Email',Mail],['phone','Phone',Phone]];

function initial(data,locked){
  const business=locked?data.business:window.Workspace.businessDefaults(data);
  return {services:business.services,rooftop:business.rooftop_available,areas:business.service_areas,
    contactMethod:business.preferred_contact,marketplaceRequested:business.marketplace_requested};
}

function areaError(names){
  if(!names.length)return 'Add at least one service area.';
  if(names.some(name=>name.length>100))return 'Keep each area name to 100 characters or fewer.';
  if(names.some(name=>/[<>\u0000-\u001f]/.test(name)))return 'Use plain text for area names.';
  if(names.join(',').length>listingAreasMaxLength)return 'Shorten the list to '+listingAreasMaxLength+' characters.';
}

function AreaEditor({areas,apply,close}){
  const [text,setText]=useState(()=>areas.join('\n'));
  const names=[...new Set(text.split(/\r?\n/).map(item=>item.trim()).filter(Boolean))];
  const error=areaError(names);
  return <Modal isOpen onClose={close} classNames={listingOverlay} placement="center" size="lg"
    className="og-modal ol-dialog cv-dialog" scrollBehavior="inside">
    <ModalContent>
      <ModalHeader><MapPin size={19}/>Edit service areas</ModalHeader>
      <ModalBody className="cv-modal-body">
        <Textarea name="areas" label="One district or locality per line" labelPlacement="outside-top"
          value={text} onValueChange={setText} isInvalid={Boolean(error)} errorMessage={error}
          minRows={6} maxRows={12} autoFocus classNames={{inputWrapper:'og-field',label:'cv-label'}}/>
        <p role="status">{names.length} {names.length===1?'area':'areas'} · {names.join(',').length} / {listingAreasMaxLength} characters</p>
        <p>Apply to update your draft, then save to keep these changes.</p>
      </ModalBody>
      <ModalFooter>
        <Button className="og-action" type="button" onPress={close}>Cancel</Button>
        <Button className="og-primary" type="button" isDisabled={Boolean(error)} onPress={()=>apply(names)}>
          <Check size={16}/>Apply areas
        </Button>
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

function CoverageAreas({areas,locked,busy,onChange,error}){
  const [editing,setEditing]=useState(false);
  const [search,setSearch]=useState('');
  const query=search.trim().toLowerCase();
  const visible=areas.filter(name=>name.toLowerCase().includes(query));
  return <section className="og-panel cv-areas">
    <div className="og-heading">
      <h2><MapPin size={19}/>Service areas <Chip size="sm" className="cs-chip">{areas.length}</Chip></h2>
      {!locked&&<Button className="og-action" type="button" isDisabled={busy} onPress={()=>setEditing(true)}>
        {areas.length?<><Pencil size={14}/>Edit areas</>:<><Plus size={16}/>Add areas</>}
      </Button>}
    </div>
    {areas.length>6&&<div className="og-controls">
      <Input type="text" aria-label="Search service areas" placeholder="Search service areas" autoComplete="off"
        value={search} onValueChange={setSearch} startContent={<Search size={17}/>}
        onKeyDown={event=>{if(event.key==='Enter')event.preventDefault();}}
        classNames={{inputWrapper:'og-field',base:'cv-search'}}
        endContent={search&&<Button type="button" size="sm" isIconOnly aria-label="Clear search"
          className="cv-clear" onPress={()=>setSearch('')}><X size={15}/></Button>}/>
    </div>}
    {visible.length?<ul className="cv-locations" aria-label="Covered districts and localities">
      {visible.map(name=><li key={name}><Chip className="cs-chip">{name}</Chip></li>)}
    </ul>:<p role="status">{areas.length?'No saved areas match your search.':'No service areas added yet.'}</p>}
    {error&&<p role="alert">{error}</p>}
    {editing&&<AreaEditor areas={areas} close={()=>setEditing(false)} apply={names=>{
      onChange(names);setSearch('');setEditing(false);
    }}/>}
  </section>;
}

function Offerings({selected,locked,busy,onChange,error,suggested}){
  const items=services.map(([id,name,Icon])=>{
    const active=selected.includes(id);
    const label=<><span className="cv-icon"><Icon size={19}/></span>{name}</>;
    if(locked)return active?<li key={id} className="cv-service">{label}</li>:null;
    return <Checkbox key={id} value={id} aria-label={name}
      classNames={{base:'cv-service',wrapper:'cv-box',label:'cv-name'}}>
      {label}<span className="cv-mark">{active&&<Check size={13} strokeWidth={3}/>}</span>
    </Checkbox>;
  });
  return <>
    <div className="og-heading">
      <h2><Layers3 size={19}/>Products &amp; services</h2>
      <Chip size="sm" className="cs-chip">{selected.length} {locked?'offered':'selected'}</Chip>
    </div>
    {suggested&&<p>We’ve selected services for your business type. Choose the ones you offer.</p>}
    {locked?(selected.length?<ul className="cv-grid">{items}</ul>:<p>No services saved.</p>):
      <CheckboxGroup aria-label="Products and services offered" name="services" value={selected}
        isDisabled={busy} onValueChange={onChange} classNames={{base:'cv-options',wrapper:'cv-grid'}}>{items}</CheckboxGroup>}
    {error&&<p role="alert">{error}</p>}
  </>;
}

function Preference({name,label,icon:Icon,selected,locked,busy,onChange,yes,no}){
  return <div className="cv-row">
    <h3><Icon size={17}/>{label}</h3>
    {locked?<Chip size="sm" className="cs-chip cv-state" data-enabled={selected}>{selected?yes:no}</Chip>:
      <Switch aria-label={label} name={name} isSelected={selected} onValueChange={onChange} isDisabled={busy}
        classNames={{base:'cv-switch',wrapper:'cv-track',thumb:'cv-thumb'}}/>}
  </div>;
}

function ContactPreference({value,locked,busy,onChange}){
  return <div className="cv-row">
    <h3>Preferred customer contact</h3>
    {locked?<Chip className="cs-chip" startContent={value==='phone'?<Phone size={15}/>:<Mail size={15}/>}>
      {value==='phone'?'Phone':'Email'}
    </Chip>:<RadioGroup aria-label="Preferred customer contact" name="contactMethod" value={value}
      orientation="horizontal" isDisabled={busy} onValueChange={onChange} classNames={{wrapper:'cv-methods'}}>
      {methods.map(([id,name,Icon])=><Radio key={id} value={id}
        classNames={{base:'cv-method',wrapper:'cv-box',labelWrapper:'cv-method-wrap',label:'cv-method-label'}}>
        <Icon size={15}/>{name}
      </Radio>)}
    </RadioGroup>}
  </div>;
}

export function CompanyCoverage({data,locked,notice}){
  const [draft,setDraft]=useState(()=>initial(data,locked));
  const [errors,setErrors]=useState({});
  const [feedback,setFeedback]=useState(notice);
  const saving=useRef(false);
  const [busy,setBusy]=useState(false);
  const change=key=>value=>{
    if(locked||saving.current)return;
    setDraft(current=>({...current,[key]:value}));
    setErrors(current=>({...current,[key]:undefined,save:undefined}));
    setFeedback('');
  };
  async function save(event){
    event.preventDefault();
    if(locked||saving.current)return;
    const services=draft.services.length?undefined:'Select at least one product or service.';
    const areas=areaError(draft.areas);
    setFeedback('');
    setErrors({services,areas});
    if(services||areas){
      event.currentTarget.querySelector(services?'input[name=services]':'.cv-areas .og-action')?.focus();
      return;
    }
    if(data.company.id!==window.Account.activeCompany?.id){
      setErrors({save:'Your active company changed. Refresh before saving.'});
      return;
    }
    saving.current=true;
    setBusy(true);
    try{
      await window.Organization.saveBusiness({...draft,revision:data.company.revision});
    }catch(error){
      setErrors({save:error.message});
    }finally{
      saving.current=false;
      setBusy(false);
    }
  }
  const Root=locked?'section':Form;
  const shared={locked,busy};
  return <Root id="org-business" className="cv-layout" aria-label="Services and coverage"
    {...(!locked&&{onSubmit:save,validationBehavior:'aria',noValidate:true})}>
    <section className="og-panel cv-offerings">
      <Offerings {...shared} selected={draft.services} onChange={change('services')} error={errors.services}
        suggested={!locked&&!data.onboarding.business_saved_at&&!data.business.services.length}/>
      <Preference {...shared} name="rooftop" icon={Sun} label={locked?'Rooftop installation':'Rooftop installation available'}
        selected={draft.rooftop} onChange={change('rooftop')} yes="Available" no="Unavailable"/>
      <ContactPreference {...shared} value={draft.contactMethod} onChange={change('contactMethod')}/>
      {!locked&&!data.brand['public_'+draft.contactMethod]&&<p role="status" className="cv-notice">
        <Info size={17}/>You can save this draft. Add a public {draft.contactMethod==='phone'?'phone number':'email address'} in Public identity before submitting for review.
      </p>}
    </section>
    <div className="cv-side">
      <CoverageAreas {...shared} areas={draft.areas} onChange={change('areas')} error={errors.areas}/>
      <section className="og-panel cv-market">
        <Preference {...shared} name="marketplaceRequested" icon={Store}
          label={locked?'Marketplace interest':'Request marketplace listing'}
          selected={draft.marketplaceRequested} onChange={change('marketplaceRequested')} yes="Requested" no="Not requested"/>
        <p>MY SOLAR reviews company activation, listing approval and publication separately.</p>
        {!locked&&data.company.storefront_published&&
          <p>Saving changes takes your storefront offline until it’s reviewed again.</p>}
      </section>
    </div>
    {!locked&&<div className="cv-save">
      {feedback&&<p role="status">{feedback}</p>}
      {errors.save&&<p role="alert">{errors.save}</p>}
      <Button type="submit" className="og-primary" isLoading={busy} isDisabled={busy}>Save and continue<ArrowRight size={16}/></Button>
    </div>}
  </Root>;
}
