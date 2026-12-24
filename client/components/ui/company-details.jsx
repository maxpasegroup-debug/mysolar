'use client';

import Image from 'next/image';
import {useRef,useState} from 'react';
import {Autocomplete,AutocompleteItem,Button,Chip,Form,Input,Radio,RadioGroup,Select,SelectItem} from '@heroui/react';
import {ArrowRight,Building2,Check,ContactRound,Globe,Languages,Layers3,LockKeyhole,Mail,
  MapPin,Phone,Store,UserRound,Warehouse,Wrench} from 'lucide-react';

const languages={en:'English',ml:'മലയാളം',ta:'தமிழ்'};
const presetIcons={distributor:Warehouse,dealer:Store,installer:Wrench,both:Layers3};
const other='__other__';
const match=(options,value)=>options.find(option=>option.toLowerCase()===value?.toLowerCase())||'';

function savedFields({company,profile}){
  const state=match(Object.keys(window.IndiaGeography),profile.state);
  const district=match(window.IndiaGeography[state]||[],profile.district);
  return {
    legalName:profile.legal_name,displayName:company.name,contactPerson:profile.primary_contact,
    businessPreset:window.Workspace.currentPreset({profile}),language:profile.language,website:profile.website,
    email:company.business_email,phone:company.phone,address:profile.address,pin:profile.pin_code,state,
    district:district||(profile.district?other:''),districtOther:district?'':profile.district
  };
}

function Fact({icon:Icon,label,value}){
  return <div>
    <dt>{Icon&&<Icon size={16}/>}{label}</dt>
    <dd>{value||'Not provided'}</dd>
  </div>;
}

function SavedDetails({data}){
  const {company,profile}=data;
  const key=window.Workspace.currentPreset(data);
  const PresetIcon=presetIcons[key];
  return <section id="org-profile" className="co-layout co-summary" aria-label="Saved company details">
    <section className="og-panel">
      <div className="og-heading">
        <h2><Building2 size={19}/>Company details</h2>
        <Chip size="sm" className="cs-chip" startContent={<LockKeyhole size={13}/>}>Private</Chip>
      </div>
      <div className="co-banner">
        <Image src="/assets/solar-business-storefront.webp" alt="" fill sizes="(max-width: 850px) 90vw, 40vw"/>
        <div>
          <span>Workspace display name</span>
          <h3>{company.name}</h3>
          <span className="co-preset"><PresetIcon size={15}/>{window.Workspace.presets[key].label}</span>
        </div>
      </div>
      <dl className="co-facts">
        <Fact icon={Building2} label="Legal name" value={profile.legal_name}/>
        <Fact icon={Languages} label="Operating language" value={languages[profile.language]}/>
        <Fact icon={Globe} label="Website" value={profile.website}/>
      </dl>
    </section>
    <section className="og-panel">
      <h2><ContactRound size={19}/>Business contact</h2>
      <dl className="co-facts">
        <Fact icon={UserRound} label="Contact person" value={profile.primary_contact}/>
        <Fact icon={Mail} label="Business email" value={company.business_email}/>
        <Fact icon={Phone} label="Business phone" value={company.phone}/>
      </dl>
      <section className="co-address">
        <h3><MapPin size={17}/>Business address</h3>
        <p>{profile.address||'Not provided'}</p>
        <dl>
          <Fact label="District" value={profile.district}/>
          <Fact label="State / Union territory" value={profile.state}/>
          <Fact label="PIN code" value={profile.pin_code}/>
          <Fact label="Country" value="India"/>
        </dl>
      </section>
    </section>
  </section>;
}

function validate(fields){
  const errors={};
  for(const [name,label] of Object.entries({legalName:'legal name',displayName:'workspace name',
    contactPerson:'contact person',address:'business address',...(fields.district===other?{districtOther:'district name'}:{})})){
    if(!fields[name].trim())errors[name]='Enter the '+label+'.';
    else if(/[<>]/.test(fields[name]))errors[name]='Use plain text only.';
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim()))errors.email='Enter a valid business email.';
  if(!/^\+?[\d ()-]{7,24}$/.test(fields.phone.trim())||!/^\d{7,15}$/.test(fields.phone.replace(/\D/g,'')))
    errors.phone='Enter a valid phone number.';
  if(!fields.state)errors.state='Choose a state or Union territory.';
  if(!fields.district)errors.district='Choose a district.';
  if(!/^[1-9]\d{5}$/.test(fields.pin))errors.pin='Enter a six-digit Indian PIN code.';
  if(fields.website.trim()){
    try{
      const url=new URL(fields.website.trim());
      if(url.protocol!=='https:'||url.username||url.password||url.port||/[<>\s]/.test(fields.website.trim()))throw Error();
    }catch{errors.website='Enter a complete HTTPS address without a custom port or credentials.';}
  }
  return errors;
}

function WorkspaceChoices({value,onChange,disabled}){
  return <RadioGroup label="Business workspace" name="businessPreset" isDisabled={disabled}
    value={value} onValueChange={onChange} classNames={{base:'co-workspaces',label:'pi-label',wrapper:'co-options'}}>
    {Object.entries(window.Workspace.presets).map(([key,item])=>{
      const Icon=presetIcons[key];
      return <Radio key={key} value={key} aria-label={item.label}
        classNames={{base:'co-choice',wrapper:'co-radio',labelWrapper:'co-choice-wrap',label:'co-choice-label'}}>
        <span className="co-symbol"><Icon size={18}/>{key===value&&<Check size={16} strokeWidth={2.5}/>}</span>
        <strong>{item.label}</strong>
        <span>{item.description}</span>
      </Radio>;
    })}
  </RadioGroup>;
}

const fieldClasses={base:'pi-field',inputWrapper:'og-field',label:'pi-label',input:'pi-input'};

function ProfileEditor({data,notice}){
  const [fields,setFields]=useState(()=>savedFields(data));
  const [errors,setErrors]=useState({});
  const [message,setMessage]=useState(notice);
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const geography=window.IndiaGeography;
  const update=(name,value)=>{
    if(saving.current||fields[name]===value)return;
    const patch={[name]:value};
    if(name==='state')patch.district='';
    if(name==='state'||name==='district')patch.districtOther='';
    setFields(prev=>({...prev,...patch}));
    setErrors(prev=>({...prev,...Object.fromEntries(Object.keys(patch).map(key=>[key,undefined]))}));
    setMessage('');
    setFailure('');
  };
  async function save(event){
    event.preventDefault();
    if(saving.current)return;
    setFailure('');
    setMessage('');
    const errors=validate(fields);
    setErrors(errors);
    if(Object.keys(errors).length){
      const first=event.currentTarget.querySelector('[name="'+Object.keys(errors)[0]+'"]');
      first?.focus();
      return;
    }
    if(data.company.id!==window.Account.activeCompany?.id){
      setFailure('Your active company changed. Refresh before saving.');
      return;
    }
    saving.current=true;
    setBusy(true);
    try{
      const {districtOther,...profile}=fields;
      await window.Organization.saveProfile({...profile,revision:data.company.revision,countryCode:'IN',
        businessType:window.Workspace.presetTypes[fields.businessPreset],website:fields.website.trim(),
        district:fields.district===other?districtOther.trim():fields.district});
    }catch(error){
      setFailure(error.message);
    }finally{
      saving.current=false;
      setBusy(false);
    }
  }
  const control=(name,label)=>({name,label,labelPlacement:'outside-top',isRequired:name!=='website',
    isInvalid:Boolean(errors[name]),errorMessage:errors[name]});
  const field=(name,label,Icon,maxLength,props)=>
    <Input {...control(name,label)} value={fields[name]} onValueChange={value=>update(name,value)}
      startContent={Icon&&<Icon size={16}/>} isReadOnly={busy} maxLength={maxLength} classNames={fieldClasses} {...props}/>;
  const region=(name,label,items)=>
    <Autocomplete {...control(name,label)} key={name==='state'?name:fields.state}
      selectedKey={fields[name]||null} onSelectionChange={key=>update(name,key||'')}
      placeholder={name==='district'&&!fields.state?'Choose a state first':'Search or select'}
      isDisabled={busy||name==='district'&&!fields.state} allowsCustomValue={false}
      inputProps={{classNames:fieldClasses,autoComplete:'off'}} className="co-region"
      popoverProps={{classNames:{content:'ol-menu'}}}>
      {items.map(key=><AutocompleteItem key={key}>{key===other?'Other / district not listed':key}</AutocompleteItem>)}
    </Autocomplete>;
  return <Form id="org-profile" className="co-layout co-editor" validationBehavior="aria" noValidate onSubmit={save}>
    <section className="og-panel pi-form og-controls">
      <h2><Building2 size={19}/>Company details</h2>
      <div className="co-pair">
        {field('legalName','Legal or registered name',Building2,150,{autoComplete:'organization'})}
        {field('displayName','Workspace display name',Store,100)}
      </div>
      <WorkspaceChoices value={fields.businessPreset} onChange={key=>update('businessPreset',key)} disabled={busy}/>
      <p>Changing the workspace keeps your records, permissions and plan intact.</p>
      <div className="co-pair">
        <Select label="Operating language" name="language" labelPlacement="outside-top" isDisabled={busy}
          disallowEmptySelection selectedKeys={[fields.language]} startContent={<Languages size={16}/>}
          onSelectionChange={keys=>{if(keys.size)update('language',[...keys][0]);}}
          popoverProps={{placement:'top-start'}} classNames={{base:'pi-field',label:'pi-label',trigger:'og-field',popoverContent:'ol-menu'}}>
          {Object.entries(languages).map(([code,name])=><SelectItem key={code}>{name}</SelectItem>)}
        </Select>
        {field('website','Website (optional)',Globe,500,{type:'url',autoComplete:'url',placeholder:'https://'})}
      </div>
    </section>
    <section className="og-panel pi-form og-controls">
      <h2><ContactRound size={19}/>Business contact</h2>
      {field('contactPerson','Primary contact person',UserRound,100,{autoComplete:'name'})}
      <div className="co-pair">
        {field('email','Business email',Mail,254,{type:'email',autoComplete:'email'})}
        {field('phone','Business phone',Phone,24,{type:'tel',autoComplete:'tel'})}
      </div>
      <div className="og-heading co-place">
        <h2><MapPin size={19}/>Business address</h2>
        <Chip size="sm" className="cs-chip">India</Chip>
      </div>
      {field('address','Street address and city',MapPin,300,{autoComplete:'street-address'})}
      {data.profile.state&&!fields.state&&!match(Object.keys(geography),data.profile.state)&&
        <p role="status">Previously saved state was {data.profile.state}. Choose its current name.</p>}
      <div className="co-pair">
        {region('state','State / Union territory',Object.keys(geography))}
        {region('district','District',[...(geography[fields.state]||[]),other])}
      </div>
      {fields.district===other&&field('districtOther','District name',null,100)}
      {message&&<p role="status">{message}</p>}
      {failure&&<p role="alert">{failure}</p>}
      <div className="co-pair co-finish">
        {field('pin','PIN code',null,6,{inputMode:'numeric',autoComplete:'postal-code'})}
        <Button type="submit" className="og-primary" isLoading={busy} isDisabled={busy}>Save and continue<ArrowRight size={16}/></Button>
      </div>
    </section>
  </Form>;
}

export function CompanyDetails({data,locked,notice}){
  return locked?<SavedDetails data={data}/>:<ProfileEditor data={data} notice={notice}/>;
}
