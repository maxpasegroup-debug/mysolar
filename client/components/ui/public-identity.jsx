'use client';

import Image from 'next/image';
import {useRef,useState} from 'react';
import {Avatar,Button,Chip,Form,Input,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,
  Select,SelectItem,Tab,Tabs,Textarea} from '@heroui/react';
import {ArrowRight,Building2,Eye,Globe,ImageIcon,LockKeyhole,Mail,MapPin,MessageSquareText,
  Palette,Phone,RotateCcw,Store,Sun} from 'lucide-react';
import {Action} from './owner-growth.jsx';
import {listingOverlay} from './owner-listing.jsx';

const sections=[
  ['profile','Profile',Store],['style','Style',Palette],['location','Map & domain',MapPin]
];
const colors=[['primary','Primary'],['secondary','Secondary'],['accent','Accent']];
const hex=/^#[\da-f]{6}$/i;
const appearance={warm:'Warm neutral',clean:'Clean white'};

function initial(brand){
  return {
    publicName:brand.public_name,logoUrl:brand.logo_url,welcome:brand.welcome_text,
    primary:brand.primary_color,secondary:brand.secondary_color,accent:brand.accent_color,
    email:brand.public_email,phone:brand.public_phone,description:brand.description,appearance:brand.appearance,
    requestedDomain:brand.requested_domain,publicLatitude:String(brand.public_latitude??''),
    publicLongitude:String(brand.public_longitude??'')
  };
}

function approvedLogo(value,hosts){
  if(!value)return;
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&hosts.includes(url.hostname)
      &&/\.(png|jpe?g|webp)$/i.test(url.pathname)&&!url.search&&!url.hash)return url.href;
  }catch{
    // Incomplete or unapproved URLs never reach the preview image.
  }
}

const coordinate=(value,limit)=>/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())&&Math.abs(Number(value))<=limit;

function validate(values,hosts){
  const errors={};
  const {publicName,description,phone,email,publicLatitude:lat,publicLongitude:lng,requestedDomain,logoUrl}=values;
  if(!publicName.trim())errors.publicName='Enter a public company name.';
  if(!description.trim())errors.description='Add a company description.';
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))errors.email='Enter a valid email address.';
  if(phone&&(!/^\+?[\d ()-]{7,24}$/.test(phone.trim())||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))))errors.phone='Enter a valid phone number.';
  if(logoUrl&&!approvedLogo(logoUrl,hosts))errors.logoUrl='Use an approved HTTPS image URL without query parameters.';
  if(lat.trim()||lng.trim()){
    if(!coordinate(lat,90))errors.publicLatitude='Enter a latitude between −90 and 90.';
    if(!coordinate(lng,180))errors.publicLongitude='Enter a longitude between −180 and 180.';
  }
  if(requestedDomain&&!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(requestedDomain.trim()))
    errors.requestedDomain='Enter a domain without a protocol, path or port.';
  return errors;
}

function StorefrontPreview({values,logo,defaults}){
  const {publicName,welcome,description,phone,email,publicLatitude:lat,publicLongitude:lng}=values;
  // Replace inherited legacy colours in this private preview only. Keep the saved brand intact.
  const theme=Object.fromEntries(colors
    .filter(([key])=>hex.test(values[key])&&values[key].toLowerCase()!==defaults[key].toLowerCase())
    .map(([key])=>['--pi-'+key,values[key]]));
  return <div className="pi-store" data-appearance={values.appearance} style={theme}>
    <div className="pi-scene">
      <Image alt="" src="/assets/dashboard-solar-home.webp" fill sizes="(max-width: 840px) 90vw, 40vw"/>
    </div>
    <div className="pi-copy">
      <Avatar className="pi-logo" radius="md" src={logo} showFallback fallback={<Sun size={29}/>}
        imgProps={{referrerPolicy:'no-referrer'}} aria-label="Storefront logo"/>
      <h3>{publicName||'Your company name'}</h3>
      {welcome&&<strong>{welcome}</strong>}
      <p>{description||'Your description will appear here.'}</p>
      {(email||phone||coordinate(lat,90)&&coordinate(lng,180))&&<div className="pi-contact">
        {email&&<span><Mail size={16}/>{email}</span>}
        {phone&&<span><Phone size={16}/>{phone}</span>}
        {coordinate(lat,90)&&coordinate(lng,180)&&<span><MapPin size={16}/>{lat}, {lng}</span>}
      </div>}
    </div>
    <div className="pi-tagline"><Sun size={17}/>Your company. A brighter outlook.</div>
  </div>;
}

export function PublicIdentity({data,locked,notice}){
  const {brand,company,defaults,logoHosts}=data;
  const readOnly=Boolean(locked)||!window.Account.session.permissions.includes('company.brand.manage');
  const [values,setValues]=useState(()=>initial(brand));
  const [section,setSection]=useState('profile');
  const [preview,setPreview]=useState(false);
  const [errors,setErrors]=useState({});
  const [message,setMessage]=useState(notice);
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const update=(name,value)=>{
    if(readOnly||saving.current)return;
    setValues(current=>({...current,[name]:value}));
    setErrors(current=>({...current,[name]:undefined}));
    setMessage('');
    setFailure('');
  };
  function reset(){
    if(readOnly||saving.current)return;
    setValues(current=>({...current,...defaults,publicName:company.name,logoUrl:'',email:'',phone:'',requestedDomain:''}));
    setErrors({});
    setFailure('');
    setMessage('Defaults previewed. Save to apply them to this company.');
  }
  async function save(event){
    event.preventDefault();
    if(readOnly||saving.current)return;
    setMessage('');
    setFailure('');
    const invalid=validate(values,logoHosts);
    setErrors(invalid);
    const first=Object.keys(invalid)[0];
    if(first){
      setSection(first==='logoUrl'?'style':['publicLatitude','publicLongitude','requestedDomain'].includes(first)?'location':'profile');
      return;
    }
    if(company.id!==window.Account.activeCompany?.id){
      setFailure('Your active company changed. Refresh before saving.');
      return;
    }
    saving.current=true;
    setBusy(true);
    try{
      const {publicLatitude,publicLongitude}=values;
      await window.Organization.saveBrand({...values,revision:company.revision,
        publicLatitude:publicLatitude.trim()?Number(publicLatitude):null,
        publicLongitude:publicLongitude.trim()?Number(publicLongitude):null});
    }catch(error){
      setFailure(error.message);
    }finally{
      saving.current=false;
      setBusy(false);
    }
  }
  const props=(name,label)=>({
    name,label,labelPlacement:'outside-top',value:values[name],onValueChange:value=>update(name,value),
    isInvalid:Boolean(errors[name]),errorMessage:errors[name],isReadOnly:readOnly||busy,
    classNames:{base:'pi-field',inputWrapper:'og-field',label:'pi-label',input:'pi-input'}
  });
  const field=(name,label,Icon,extra)=><Input {...props(name,label)} startContent={Icon?<Icon size={16}/>:null} {...extra}/>;
  const panels={
    profile:<>
      {field('publicName','Public company name',Building2,{isRequired:!readOnly,maxLength:100})}
      {field('welcome','Storefront welcome text',MessageSquareText,{maxLength:200})}
      <div className="pi-pair">
        {field('email','Public email',Mail,{type:'email',maxLength:254,placeholder:readOnly?'Not provided':'Optional'})}
        {field('phone','Public phone',Phone,{type:'tel',maxLength:24,placeholder:readOnly?'Not provided':'Optional'})}
      </div>
      <Textarea {...props('description','Company description')} isRequired={!readOnly} minRows={4} maxRows={9}
        maxLength={500} description={values.description.length+' / 500'}/>
    </>,
    style:<>
      {field('logoUrl','Logo URL',ImageIcon,{type:'url',maxLength:500,placeholder:'Optional',
        description:logoHosts.length?'Use a PNG, JPEG or WebP from '+logoHosts.join(', ')+'. Leave blank for the sun logo.':
          'No logo hosts configured. Leave this blank to use the sun logo.'})}
      <div className="pi-colors">
        {colors.map(([key,label])=><Input key={key} {...props(key,label+' colour')} type="color"
          isDisabled={readOnly||busy} endContent={<span>{values[key]}</span>}/>)}
      </div>
      <p>Choose dark primary and secondary colours so white text stays readable.
        {colors.some(([key])=>values[key].toLowerCase()===defaults[key].toLowerCase())&&
          ' The private preview uses dashboard colours in place of the original defaults.'}</p>
      <Select label="Storefront appearance" name="appearance" labelPlacement="outside-top"
        isDisabled={readOnly||busy} disallowEmptySelection selectedKeys={[values.appearance]}
        onSelectionChange={keys=>{if(keys.size)update('appearance',[...keys][0]);}}
        classNames={{base:'pi-field',label:'pi-label',trigger:'og-field',popoverContent:'ol-menu'}}>
        {Object.entries(appearance).map(([key,label])=><SelectItem key={key}>{label}</SelectItem>)}
      </Select>
    </>,
    location:<>
      <div><h3>Public map pin</h3><p>Use your customer entrance for Google Maps directions. Leave both fields blank to remove the pin.</p></div>
      <div className="pi-pair">
        {field('publicLatitude','Latitude',MapPin,{inputMode:'decimal',placeholder:'−90 to 90'})}
        {field('publicLongitude','Longitude',MapPin,{inputMode:'decimal',placeholder:'−180 to 180'})}
      </div>
      {field('requestedDomain','Future custom domain',Globe,{maxLength:253,placeholder:'solar.your-company.example'})}
      <p>Domain not connected. Saving a preference here does not configure or verify DNS.</p>
    </>
  };
  const sample=<StorefrontPreview values={values} defaults={defaults} logo={approvedLogo(values.logoUrl,logoHosts)}/>;
  return <div className="pi-layout">
    <section className="og-panel pi-profile">
      <div className="og-heading">
        <h2><Store size={19}/>Public profile</h2>
        <Action className="og-action pi-show" onPress={()=>setPreview(true)}><Eye size={16}/>Preview</Action>
      </div>
      <Tabs aria-label="Public identity settings" selectedKey={section} onSelectionChange={setSection} isDisabled={busy}
        classNames={{base:'pi-tabs',tabList:'pi-list',tab:'pi-tab',cursor:'pi-cursor',tabContent:'pi-tab-label',panel:'pi-panel'}}>
        {sections.map(([id,name,Icon])=><Tab key={id} title={<><Icon size={16}/>{name}</>}>
          <fieldset disabled={readOnly} className="pi-fields">
            <Form id="org-brand" className="pi-form og-controls" onSubmit={save} validationBehavior="aria" noValidate>
              {panels[id]}
              {!readOnly&&<>
                {company.storefront_published&&<p>Saving changes takes your listing offline until a new marketplace review.</p>}
                {message&&<p role="status">{message}</p>}
                {failure&&<p role="alert">{failure}</p>}
                <div className="og-actions">
                  <Button type="button" className="og-action" isDisabled={busy} onPress={reset}><RotateCcw size={15}/>Reset to defaults</Button>
                  <Button type="submit" className="og-primary" isLoading={busy} isDisabled={busy}>Save brand<ArrowRight size={16}/></Button>
                </div>
              </>}
            </Form>
          </fieldset>
        </Tab>)}
      </Tabs>
    </section>
    <aside className="og-panel pi-preview">
      <div className="og-heading">
        <h2><Eye size={19}/>Storefront preview</h2>
        <Chip size="sm" className="cs-chip" startContent={<LockKeyhole size={13}/>}>Private</Chip>
      </div>
      {sample}
      <p>Only a preview. Saving your brand does not publish your storefront.</p>
    </aside>
    <Modal isOpen={preview} onOpenChange={setPreview} placement="center" scrollBehavior="inside"
      size="lg" classNames={listingOverlay} className="og-modal ol-dialog pi-dialog">
      <ModalContent>
        <ModalHeader className="pi-modal-title"><LockKeyhole size={16}/>Storefront preview</ModalHeader>
        <ModalBody className="pi-modal-content">{sample}</ModalBody>
        <ModalFooter><Action onPress={()=>setPreview(false)}>Close</Action></ModalFooter>
      </ModalContent>
    </Modal>
  </div>;
}
