'use client';

import {useRef,useState} from 'react';
import Image from 'next/image';
import {Button,Checkbox,CheckboxGroup,Chip,Form,Input,Modal,ModalBody,ModalContent,ModalFooter,
  ModalHeader,Tab,Tabs,Textarea} from '@heroui/react';
import {ArrowLeft,ArrowRight,BatteryCharging,Cable,Check,House,Layers3,MapPin,MessageCircle,
  Package,PanelsTopLeft,Pencil,Sun,Unplug,Users,Waves,Wrench} from 'lucide-react';
import {Action} from './owner-growth.jsx';
import {listingOverlay} from './owner-listing.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';

const symbols={solar_panels:PanelsTopLeft,inverters:Unplug,batteries:BatteryCharging,complete_systems:Sun,
  water_heaters:Waves,mounting:Layers3,accessories:Cable,pumps:Waves,installation:House,maintenance:Wrench};
const total=team=>team.reduce((sum,item)=>sum+item.count,0);
const plural=(n,word,many=word+'s')=>n+' '+(n===1?word:many);

function Products({catalogue,products,otherProducts}){
  return <>
    {products.length>0&&<ul className="cp-products">
      {catalogue.products.filter(([key])=>products.includes(key)).map(([key,name])=>{
        const Icon=symbols[key]||Package;
        return <li key={key} data-plan-product={key}><span><Icon size={18}/></span>{name}</li>;
      })}
    </ul>}
    {otherProducts&&<div className="cp-other"><strong>Other products</strong><p>{otherProducts}</p></div>}
    {!products.length&&!otherProducts&&<p>No product categories saved yet.</p>}
  </>;
}

function Team({catalogue,team}){
  if(!team.length)return <p>No positions planned yet. You can run the company on your own.</p>;
  const counts=new Map(team.map(({role,count})=>[role,count]));
  return <dl className="cp-team">
    {catalogue.departments.flatMap(group=>group.roles.filter(([id])=>counts.has(id)).map(([id,name])=>
      <div key={id} data-plan-role={id}>
        <dt>{name}<small>{group.name}</small></dt><dd data-count="">{counts.get(id)}</dd>
      </div>))}
  </dl>;
}

function PlanEditor({data,start,close}){
  const {company,profile,catalogue,plan}=data;
  const [section,setSection]=useState(start);
  const [review,setReview]=useState(false);
  const body=useRef(null);
  const [products,setProducts]=useState(plan?.products||[]);
  const [other,setOther]=useState(plan?.otherProducts||'');
  const [counts,setCounts]=useState(()=>Object.fromEntries((plan?.team||[]).map(({role,count})=>[role,String(count)])));
  const [failure,setFailure]=useState('');
  const [busy,setBusy]=useState(false);
  const saving=useRef(false);
  const team=Object.entries(counts).filter(([,n])=>Number(n)>0).map(([role,count])=>({role,count:Number(count)}));
  const invalid=value=>Boolean(value)&&(!/^\d+$/.test(value)||Number(value)>100);
  const problem=!products.length&&!other.trim()?'Choose a product category or describe another product.':
    Object.values(counts).some(invalid)?'Use a whole number from 0 to 100 for each role.':
    total(team)>250?'The team plan supports up to 250 positions.':'';
  const emergencyContact=plan?.emergencyContact||company.phone;
  function setStage(showReview){
    setReview(showReview);
    setFailure('');
    body.current?.scrollTo({top:0});
  }
  async function save(event){
    event.preventDefault();
    if(saving.current||problem)return;
    if(!review){setStage(true);return;}
    if(company.id!==window.Account.activeCompany?.id){
      setFailure('Your active company changed. Reopen the workspace plan.');
      return;
    }
    saving.current=true;
    setBusy(true);
    try{
      await window.Organization.saveWorkspacePlan({revision:company.revision,plan:{
        website:profile.website??plan?.website??'',emergencyContact,whatsapp:plan?.whatsapp||emergencyContact,
        products,otherProducts:other.trim(),team
      }});
      close();
    }catch(error){
      setFailure(error.message);
    }finally{
      saving.current=false;
      setBusy(false);
    }
  }
  return <Modal isOpen onClose={close} placement="center" size="2xl" scrollBehavior="inside"
    isDismissable={!busy} isKeyboardDismissDisabled={busy} hideCloseButton={busy}
    classNames={listingOverlay} className="og-modal ol-dialog cp-modal">
    <ModalContent>
      <ModalHeader>{review?'Review workspace plan':'Edit workspace plan'}</ModalHeader>
      <ModalBody className="cp-body" ref={body}>
        <Form id="cp-form" validationBehavior="aria" noValidate onSubmit={save}>
          {!review?<>
            <Tabs aria-label="Plan sections" selectedKey={section} onSelectionChange={setSection}
              classNames={{base:'pi-tabs',tabList:'pi-list',tab:'pi-tab',cursor:'pi-cursor',tabContent:'pi-tab-label'}}>
              <Tab key="products" title={<><Package size={16}/>Products</>}/>
              <Tab key="team" title={<><Users size={16}/>Team</>}/>
            </Tabs>
            {section==='products'?<>
              <CheckboxGroup aria-label="Product categories" name="planProducts" value={products} onValueChange={setProducts}
                classNames={{base:'cp-choices',wrapper:'cp-options'}}>
                {catalogue.products.map(([id,name])=><Checkbox key={id} value={id}
                  classNames={{base:'cp-option',wrapper:'cp-hidden',label:'cp-name'}}>
                  <span>{products.includes(id)&&<Check size={15}/>}</span>{name}
                </Checkbox>)}
              </CheckboxGroup>
              <Textarea maxLength={500} label="Other products (optional)" name="otherProducts" value={other}
                minRows={2} maxRows={4} onValueChange={setOther} labelPlacement="outside-top" classNames={{inputWrapper:'og-field'}}/>
            </>:<>
              <p>Enter the number of positions you need. Leave a role at zero to exclude it.</p>
              {catalogue.departments.map(group=><section className="cp-department" key={group.name}>
                <h3>{group.name}</h3>
                {group.roles.map(([id,name,base])=><div key={id}>
                  <div>{name}<small>Role template · {window.Account.roleLabel(base)}</small></div>
                  <Input name={id} aria-label={name+' positions'} inputMode="numeric" autoComplete="off" maxLength={3}
                    placeholder="0" value={counts[id]||''} isInvalid={invalid(counts[id])} errorMessage="Use 0–100"
                    onValueChange={value=>setCounts(prev=>({...prev,[id]:value}))}
                    classNames={{base:'cp-number',inputWrapper:'og-field'}}/>
                </div>)}
              </section>)}
            </>}
          </>:<>
            <h3>Product categories</h3>
            <Products catalogue={catalogue} products={products} otherProducts={other}/>
            <h3>Planned team</h3>
            <Team catalogue={catalogue} team={team}/>
            <p>Saving this plan does not invite employees, grant access or publish your listing.</p>
          </>}
        </Form>
      </ModalBody>
      <ModalFooter className="cp-foot">
        {failure&&<p role="alert">{failure}</p>}
        {problem&&<p role="alert">{problem}</p>}
        <span aria-live="polite">{plural(products.length,'category','categories')} · {plural(total(team),'position')}</span>
        {review?<Button type="button" className="og-action" isDisabled={busy} onPress={()=>setStage(false)}>
          <ArrowLeft size={15}/>Back
        </Button>:<Button type="button" className="og-action" onPress={close}>Cancel</Button>}
        <Button type="submit" form="cp-form" isDisabled={busy||Boolean(problem)} isLoading={busy} className="og-primary">
          {review?'Save plan':'Review plan'}<ArrowRight size={15}/>
        </Button>
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

export function CompanyPlan({data,locked,notice,chat}){
  const [editing,setEditing]=useState(null);
  const {company,profile,plan,catalogue}=data;
  const {products=[],otherProducts='',team=[]}=plan||{};
  const canEdit=!locked&&Boolean(plan?.emergencyContact||company.phone);
  const location=[profile.district||company.city,profile.state].filter(Boolean).join(', ');
  return <section id="sia-company-plan" className="cp-layout" aria-label="Private workspace plan">
    {notice&&<p role="status" className="cp-feedback">{notice}</p>}
    {!locked&&!canEdit&&<div className="og-panel cp-feedback">
      <p>Add a business phone number before saving your plan.</p>
      <Action path="/distributor/setup?step=profile">Company details<ArrowRight size={15}/></Action>
    </div>}
    <header className="co-banner cp-company">
      <Image src="/assets/solar-distributor-stock.webp" alt="" fill sizes="(max-width: 1024px) 100vw, calc(100vw - 300px)"/>
      <div className="cp-identity">
        <h2>{company.name}</h2>
        {location&&<span><MapPin size={15}/>{location}</span>}
      </div>
      {chat&&<section className="cp-help">
        <UmmukulsuAvatar size={60}/>
        <div><h2>Ummukulsu</h2>
          <p>{locked?'Ask about your review status or what happens next.':'Get help with company setup and planning your team.'}</p>
        </div>
        <Action primary path={chat}><MessageCircle size={16}/>Ask Ummukulsu</Action>
      </section>}
    </header>
    <section className="og-panel cp-catalogue">
      <div className="og-heading">
        <h2><Package size={19}/>Product categories <Chip size="sm" className="cs-chip">{products.length}</Chip></h2>
        {canEdit&&<Action onPress={()=>setEditing('products')} aria-label="Edit product categories"><Pencil size={14}/>Edit</Action>}
      </div>
      <Products catalogue={catalogue} products={products} otherProducts={otherProducts}/>
    </section>
    <section className="og-panel">
      <div className="og-heading">
        <h2><Users size={19}/>Team plan</h2>
        {canEdit&&<Action onPress={()=>setEditing('team')} aria-label="Edit team plan"><Pencil size={14}/>Edit</Action>}
      </div>
      <div className="cp-stats">
        <div><strong>{total(team)}</strong>Planned positions</div>
        <div><strong>{team.length}</strong>Roles</div>
      </div>
      <Team catalogue={catalogue} team={team}/>
      {team.length>0&&<p>Planning a position doesn’t create an employee account or grant access.</p>}
    </section>
    {canEdit&&editing&&<PlanEditor data={data} start={editing} close={()=>setEditing(null)}/>}
  </section>;
}
