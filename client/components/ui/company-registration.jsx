import {useEffect,useRef,useState} from 'react';
import {SiteLogo} from '../site-logo.jsx';
import {Button,Card,Checkbox,Form,Progress,Select,SelectItem,Skeleton,Textarea} from '@heroui/react';
import {ArrowLeft,ArrowRight,Check,CheckCircle2,Save,X} from 'lucide-react';
import {motion} from 'framer-motion';
import {AuthInput} from './auth-input.jsx';
import {LocationPreview} from './location-preview.jsx';
import {CompanyDescription} from './company-description.jsx';
import {ServiceAreaField} from './service-area-field.jsx';
import {steps,areas,initialDraft,checkStep,submitRegistration} from './company-registration.js';

export function RegistrationProgress({index,title=steps[index]}){
  return <div className="cr-progress">
    <div><strong>{title}</strong><span>Step {index+1} of {steps.length}</span></div>
    <Progress disableAnimation aria-label="Company registration" size="sm" value={index+1} maxValue={steps.length}
      classNames={{track:'cr-track',indicator:'cr-fill'}}/>
    <ol>{steps.map((name,i)=><li key={name} aria-current={index===i?'step':undefined} data-complete={i<index}>
      <span>{i<index?<Check size={12}/>:i+1}</span>{name}
    </li>)}</ol>
  </div>;
}

const titles=['About your company','Business location','Your customer listing','Products you offer','Plan your team','Review your registration'];
const languages={en:'English',ml:'Malayalam',ta:'Tamil'};
const choices=values=>values.map(key=>[key,key]);
function Choice({label,name,value,options,change,disabled}){
  return <Select name={name} label={label} aria-label={label} placeholder="Choose an option" isDisabled={disabled}
    labelPlacement="outside-top" isRequired disallowEmptySelection selectedKeys={value?[value]:[]}
    onSelectionChange={keys=>{const next=[...keys][0];if(next&&next!==value)change(next);}}
    classNames={{label:'business-signin-label',trigger:'business-signin-control',base:'cr-select'}}
    popoverProps={{
      portalContainer:document.getElementById('onboarding-dialog'),
      ...(name==='language'&&{placement:'top-start',shouldFlip:false})
    }}>
    {options.map(([id,text])=><SelectItem key={id}>{text}</SelectItem>)}
  </Select>;
}
function Options({label,options,selected,change}){
  return <fieldset className="cr-options"><legend>{label}</legend>
    {options.map(([id,text])=><Checkbox key={id} value={id} isSelected={selected.includes(id)}
      onValueChange={checked=>change(checked?[...selected,id]:selected.filter(v=>v!==id))}>{text}</Checkbox>)}
  </fieldset>;
}
function Plan({catalogue,team,update}){
  return <>
    <p className="cr-note">You’re the owner. Add planned positions now or continue on your own. No invitations will be sent.</p>
    {catalogue.departments.map(department=><fieldset key={department.name} className="cr-team">
      <legend>{department.name}</legend>
      {department.roles.map(([id,label])=>{
        const selected=team.find(item=>item.role===id);
        return <div key={id}>
          <div>
            <Checkbox isSelected={!!selected} onValueChange={checked=>update(checked?[...team,{role:id,count:1}]:team.filter(item=>item.role!==id))}>{label}</Checkbox>
            {selected?.names?.map(name=><div key={name}>
              <Button size="sm" variant="light" type="button" aria-label={'Remove '+name+' from '+label}
                endContent={<X size={14}/>} onPress={()=>update(team.flatMap(item=>item!==selected?[item]:
                  item.count<=1?[]:[{...item,count:item.count-1,names:item.names.filter(n=>n!==name)}]))}>{name}</Button>
            </div>)}
          </div>
          {selected&&<AuthInput name={id} label="People" aria-label={label+' count'} type="number" isRequired min={selected.names?.length||1} max={100} step={1}
            value={String(selected.count||'')} onValueChange={value=>update(team.map(item=>item.role===id?{...item,count:Math.max(Number(value),item.names?.length||0)}:item))}/>}
        </div>;
      })}
    </fieldset>)}
  </>;
}
function Review({draft,catalogue,edit,locked}){
  const f=draft.fields;
  const names=(options,values)=>options.filter(([id])=>values.includes(id)).map(([,text])=>text).join(', ');
  const roles=new Map(catalogue.departments.flatMap(dep=>dep.roles));
  const entries=[
    [f.name,f.legalName!==f.name&&f.legalName,window.Workspace.presets[f.businessPreset]?.label,f.contactPerson,f.email,f.emergencyContact,
      'WhatsApp '+(f.whatsapp||f.emergencyContact),f.website,languages[f.language]],
    [f.address,f.districtOther||f.district,f.state,'India '+f.pin],
    [f.listingDescription,names(catalogue.services,draft.listingServices),areas(f.serviceAreas).join(', '),f.logoUrl,
      draft.marketplaceRequested?'Request marketplace review':'Keep off the marketplace'],
    [names(catalogue.products,draft.products),f.otherProducts],
    draft.team.length?draft.team.map(({role,count,names})=>roles.get(role)+' × '+count+(names?.length?' · '+names.join(', '):'')):['Owner only']
  ];
  return <div className="cr-review">{entries.map((entry,i)=><div key={i}><div><strong>{steps[i+2]}</strong>
    {entry.filter(Boolean).map((text,j)=><span key={j}>{text}</span>)}</div>
    {!locked&&<Button size="sm" variant="light" type="button" aria-label={'Edit '+steps[i+2]} onPress={()=>edit(i)}>Edit</Button>}
  </div>)}</div>;
}

export function CompanyRegistration({saved,navigate,setBusy}){
  const account=window.Account;
  const [draft,setDraft]=useState(null);
  const [catalogue,setCatalogue]=useState(null);
  const [attempt,setAttempt]=useState(0);
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const [done,setDone]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const revision=useRef(null),working=useRef(false),progress=useRef({}),heading=useRef(null);
  const step=draft?.step??0;
  const home=()=>navigate('/distributor/dashboard');
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    (async()=>{
      try{
        const data=saved||await account.api('/auth/setup-draft','GET',undefined,{signal});
        if(signal.aborted)return;
        revision.current=data.revision;
        setCatalogue(data.catalogue);
        setDraft(initialDraft(data.draft,account.user));
      }catch(err){if(!signal.aborted)setError(err.message);}
    })();
    return ()=>controller.abort();
  },[account,saved,attempt]);
  useEffect(()=>{
    const dialog=heading.current?.closest('dialog');
    if(dialog)dialog.scrollTop=0;
    heading.current?.focus({preventScroll:true});
  },[step,done]);
  function patch(changes){setDraft(prev=>({...prev,...changes}));setError('');setConfirmed(false);}
  const fields=draft?.fields||{};
  function update(changes){
    setDraft(prev=>({...prev,fields:{...prev.fields,...changes}}));
    setError('');setConfirmed(false);
  }
  function applyLocation(location){
    if(working.current||step!==1)return false;
    const {address,state,district,pin}=location;
    const savedDistrict=fields.districtOther||fields.district;
    if((fields.state&&state&&fields.state!==state)||
      (savedDistrict&&district&&savedDistrict!==district)||
      (fields.pin&&pin&&fields.pin!==pin))return false;
    const changes={};
    if(!fields.address.trim()&&address)changes.address=address;
    if(!fields.pin&&pin)changes.pin=pin;
    if(!fields.state&&state)changes.state=state;
    if(state&&district&&!fields.district){
      const listed=window.IndiaGeography[state]?.includes(district);
      changes.district=listed?district:'__other__';
      changes.districtOther=listed?'':district;
    }
    update(changes);
    return true;
  }
  function move(next){patch({step:next});}
  const field=(name,label,props={})=><AuthInput name={name} iconName={name==='name'?'companyName':name} label={label} value={fields[name]} isRequired maxLength={100}
    onValueChange={value=>update({[name]:value})} {...props}/>;
  const choice=(name,label,options)=><Choice name={name} label={label} options={options} value={fields[name]}
    change={value=>update({[name]:value,...(name==='state'?{district:'',districtOther:''}:name==='district'?{districtOther:''}:{})})}
    disabled={name==='district'&&!fields.state}/>;
  const text=(name,label,required=false)=><Textarea label={label} name={name} labelPlacement="outside-top" value={fields[name]}
    isRequired={required} minRows={2} maxLength={500} onValueChange={value=>update({[name]:value})}
    classNames={{label:'business-signin-label',inputWrapper:'business-signin-control'}}/>;
  async function save(next){
    const result=await account.api('/auth/setup-draft','PUT',{revision:revision.current,draft:next});
    revision.current=result.revision;
    account.invalidate();
  }
  async function run(action){
    if(working.current)return;
    working.current=true;setBusy(true);setPending(true);setError('');
    try{await action();}
    catch(err){setError((progress.current.id?'Your company was saved. Review submission is still unconfirmed. ':'')+err.message);}
    finally{working.current=false;setBusy(false);setPending(false);}
  }
  function later(){
    if(done||!draft||progress.current.id){home();return;}
    void run(async()=>{await save(draft);home();});
  }
  async function submit(event){
    event.preventDefault();
    if(!draft)return;
    const problem=checkStep(draft,step);
    if(problem){setError(problem);return;}
    if(step<5){
      const next={...draft,step:step+1};
      void run(async()=>{await save(next);move(next.step);});
      return;
    }
    for(let i=0;i<5;i++){
      const issue=checkStep(draft,i);
      if(issue){move(i);setError(issue);return;}
    }
    if(!confirmed){setError('Confirm your registration details before submitting.');return;}
    void run(async()=>{
      await submitRegistration(account,draft,progress.current);
      setDone(true);
    });
  }
  return <Card shadow="none" className="signup-card cr-card" data-company-registration={done?'complete':step}>
    <div className="signup-banner"><SiteLogo reverse/>
      <Button type="button" variant="flat" radius="full" size="sm" isIconOnly isDisabled={pending}
        aria-label={done?'Close':'Save and close'} data-company-close="" onPress={later}><X size={19}/></Button>
    </div>
    <div className="signup-body">
      {!done&&<RegistrationProgress index={step+2}/>}
      <div className="signup-heading">
        {done&&<CheckCircle2 size={38} aria-hidden="true"/>}
        <h1 ref={heading} tabIndex={-1} id="ob-title">{done?'Submitted for review':titles[step]}</h1>
        {done&&<p>{fields.name} is awaiting platform review. Publication and activation require approval. No subscription has started.</p>}
      </div>
      {done?<Button className="cr-primary" onPress={home}>Open business Home</Button>:!draft?
        error?<><p role="alert" className="signup-error">{error}</p><Button onPress={()=>{setError('');setAttempt(n=>n+1);}}>Try again</Button></>:
        <Skeleton className="cr-loading" aria-label="Loading company setup"/>:
        <Form key={step} data-onboarding-form="" className="business-signin-form cr-form" onSubmit={submit} validationBehavior="native">
          <motion.div inert={pending} className="cr-fields" initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} transition={{duration:.2}}>
            {step===0&&<>
              <div className="cr-pair">{field('name','Company name')}{field('legalName','Legal business name',{maxLength:150})}</div>
              {choice('businessPreset','Business type',Object.entries(window.Workspace.presets).map(([key,p])=>[key,p.label]))}
              <div className="cr-pair">{field('contactPerson','Contact person')}{field('email','Business email',{type:'email',maxLength:254})}</div>
              <div className="cr-pair">{field('emergencyContact','Business phone',{type:'tel',maxLength:24})}
                {field('whatsapp','WhatsApp (optional)',{type:'tel',maxLength:24,isRequired:false,placeholder:'Same as business phone'})}</div>
              <div className="cr-pair">{field('website','Website (optional)',{type:'url',maxLength:500,isRequired:false,placeholder:'https://'})}
                {choice('language','Preferred language',Object.entries(languages))}</div>
            </>}
            {step===1&&<>
              <p className="cr-note">Enter your registered business address in India.</p>
              {field('address','Street address and city',{maxLength:300,autoComplete:'street-address'})}
              <LocationPreview onLocation={applyLocation}/>
              <div className="cr-pair">{choice('state','State / Union territory',choices(Object.keys(window.IndiaGeography)))}
                {choice('district','District',[...choices(window.IndiaGeography[fields.state]||[]),['__other__','Other district']])}</div>
              {fields.district==='__other__'&&field('districtOther','District name')}
              {field('pin','Postal PIN',{maxLength:6,inputMode:'numeric',autoComplete:'postal-code'})}
            </>}
            {step===2&&<>
              <CompanyDescription fields={fields} services={draft.listingServices} pending={pending}
                onChange={listingDescription=>update({listingDescription})}/>
              {catalogue.logoHosts?.length>0&&field('logoUrl','Logo URL (optional)',{type:'url',maxLength:500,isRequired:false,description:catalogue.logoHosts.join(', ')})}
              <Options label="Services" options={catalogue.services} selected={draft.listingServices} change={listingServices=>patch({listingServices})}/>
              <ServiceAreaField value={fields.serviceAreas} pin={fields.pin} pending={pending}
                onChange={serviceAreas=>update({serviceAreas})}/>
              <Checkbox isSelected={draft.marketplaceRequested} onValueChange={marketplaceRequested=>patch({marketplaceRequested})}>Request marketplace listing review</Checkbox>
              <p className="cr-note">If published, customers can contact you at {fields.email}. Company approval alone does not publish your listing.</p>
            </>}
            {step===3&&<>
              <Options label="Product categories" options={catalogue.products} selected={draft.products} change={products=>patch({products})}/>
              {text('otherProducts','Other products (optional)')}
            </>}
            {step===4&&<Plan catalogue={catalogue} team={draft.team} update={team=>patch({team})}/>}
            {step===5&&<>
              <Review draft={draft} catalogue={catalogue} edit={move} locked={pending||!!progress.current.id}/>
              <Checkbox isRequired isSelected={confirmed} onValueChange={setConfirmed}>I confirm these details and request platform review.</Checkbox>
            </>}
          </motion.div>
          {error&&<p className="signup-error" role="alert">{error}</p>}
          <div className="cr-actions">
            {step>0&&!progress.current.id&&<Button type="button" variant="flat" isDisabled={pending} onPress={()=>move(step-1)}><ArrowLeft size={16}/>Back</Button>}
            <Button type="button" variant="light" isDisabled={pending} onPress={later}><Save size={16}/>{progress.current.id?'Home':'Finish later'}</Button>
            <Button type="submit" className="cr-primary" isLoading={pending} endContent={<ArrowRight size={16}/>}>
              {step===5?(progress.current.id?'Retry submission':'Submit for review'):'Continue'}
            </Button>
          </div>
        </Form>}
    </div>
  </Card>;
}
