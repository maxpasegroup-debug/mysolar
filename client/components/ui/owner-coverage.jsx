'use client';

import {useRef,useState} from 'react';
import {Button,Checkbox,Input,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,Select,SelectItem} from '@heroui/react';
import {MapPin,Plus,Trash2} from 'lucide-react';
import {Action,Loader,useCompanyData} from './owner-growth.jsx';

const endpoint='/companies/current/service-areas';
const scopes={locality:'Named locality',pin:'Exact PIN code',district:'Whole district',state:'Whole state'};
const blank={scope:'locality',label:'',state:'',district:'',pin:'',locality:''};

function CoverageRow({area,number,onChange,remove,editable}){
  const geography=window.IndiaGeography;
  const {scope,state,district,label,pin,locality}=area;
  const update=patch=>onChange({...area,...patch});
  const districtScope=scope==='district';
  const stateScope=scope==='state';
  const places=geography[state]||[];
  function select(name,current,options,change,disabled=false){
    const choices=current&&!Object.hasOwn(options,current)?{...options,[current]:current}:options;
    return <Select label={name} selectedKeys={current?[current]:[]} disallowEmptySelection isRequired
      isDisabled={disabled} onSelectionChange={keys=>{if(keys.size)change([...keys][0]);}}
      classNames={{trigger:'og-field'}}>
      {Object.entries(choices).map(([key,text])=><SelectItem key={key}>{text}</SelectItem>)}
    </Select>;
  }
  const choices=values=>Object.fromEntries(values.map(value=>[value,value]));
  if(!editable)return <div className="om-preview"><div><b>{label}</b><p>{[scopes[scope],locality,pin,district,state].filter(Boolean).join(' · ')}</p></div></div>;
  return <section className="om-area" aria-label={'Service area '+number}>
    <div className="og-heading">
      <h3>Area {number}</h3>
      <Action type="button" onPress={remove} aria-label={'Remove area '+number}><Trash2 size={14}/>Remove</Action>
    </div>
    <div className="og-controls">
      <Input isRequired label="Public area label" maxLength={100} value={label} name="label"
        onValueChange={value=>update({label:value})} classNames={{inputWrapper:'og-field'}}/>
      {select('Coverage scope',scope,scopes,value=>update({scope:value,confirmEntireDistrict:false}))}
    </div>
    <div className="og-controls">
      {select('State / Union territory',state,choices(Object.keys(geography)),value=>{
        if(value!==state)update({state:value,district:'',locality:'',pin:'',confirmEntireDistrict:false});
      })}
      {!stateScope&&select('District',district,choices(places),value=>{
        if(value!==district)update({district:value,pin:'',locality:'',confirmEntireDistrict:false});
      },!state)}
      {!stateScope&&!districtScope&&<Input label="PIN code" isRequired value={pin} inputMode="numeric"
        maxLength={6} pattern="[1-9][0-9]{5}" classNames={{inputWrapper:'og-field'}}
        onValueChange={value=>update({pin:value.replace(/\D/g,'')})}/>}
      {scope==='locality'&&<Input label="Locality" isRequired maxLength={100} value={locality}
        onValueChange={value=>update({locality:value})} classNames={{inputWrapper:'og-field'}}/>}
    </div>
    {districtScope&&<Checkbox isSelected={!!area.confirmEntireDistrict} isRequired
      onValueChange={checked=>update({confirmEntireDistrict:checked})}>I serve this entire district.</Checkbox>}
  </section>;
}

// Keep saved declarations unchanged unless edited. Scope changes only discard
// hidden fields when the owner explicitly confirms the new coverage.
function payload(area,original){
  if(original&&Object.keys(original).every(key=>original[key]===area[key]))return original;
  const {id,scope,state}=area;
  return {...(id?{id}:{}),scope,state,label:area.label.trim(),
    district:scope==='state'?'':area.district,
    pin:['locality','pin'].includes(scope)?area.pin:'',
    locality:scope==='locality'?area.locality.trim():'',
    confirmEntireDistrict:scope==='district'&&!!area.confirmEntireDistrict};
}

function CoverageForm({data,onSaved}){
  const company=window.Account.activeCompany.id;
  const editable=!['pending_review','suspended'].includes(data.company.lifecycle)&&
    window.Account.session.permissions.includes('service_areas.manage');
  const [rows,setRows]=useState(()=>data.areas.map(a=>({...a,key:a.id,confirmEntireDistrict:a.scope==='district'})));
  const next=useRef(0);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const saving=useRef(false);
  const areas=rows.map(row=>payload(row,data.areas.find(item=>item.id===row.id)));
  const modified=areas.length!==data.areas.length||areas.some((area,i)=>area!==data.areas[i]);
  function review(event){
    event.preventDefault();
    if(!areas.length)return setError('Keep at least one service area.');
    if(areas.some(area=>!area.label))return setError('Give each area a public label.');
    if(new Set(areas.map(a=>a.label)).size!==areas.length)return setError('Use a different label for each area.');
    if(rows.some(row=>row.scope==='district'&&!row.confirmEntireDistrict))return setError('Confirm whole-district coverage for each applicable area.');
    setError('');
    setConfirm(true);
  }
  async function save(){
    if(saving.current||window.Account.activeCompany?.id!==company)return;
    saving.current=true;
    setBusy(true);
    try{
      const result=await window.Account.api(endpoint,'PUT',{revision:data.company.revision,areas});
      if(company!==window.Account.activeCompany?.id)return;
      window.Account.invalidate();
      onSaved(result.message);
    }catch(ex){setError(ex.message);}
    finally{saving.current=false;setBusy(false);setConfirm(false);}
  }
  return <form className="og-panel" onSubmit={review} id="owner-coverage">
    <div className="og-heading"><div><h2>{rows.length} of 20 areas</h2>
      <p>{editable?'Only include locations you serve. PINs and localities must match reviewed postal records.':
        'Coverage is currently read-only.'}</p></div></div>
    {rows.map((area,i)=><CoverageRow key={area.key} area={area} number={i+1} editable={editable}
      onChange={value=>setRows(items=>items.map(row=>row.key===area.key?value:row))}
      remove={()=>setRows(items=>items.filter(row=>row.key!==area.key))}/>)}
    {error&&<p role="alert">{error}</p>}
    {editable&&<div className="og-actions">
      <Action type="button" isDisabled={rows.length>=20} onPress={()=>{
        const row={...blank,key:++next.current};
        setRows(items=>[...items,row]);
      }}><Plus size={15}/>Add area</Action>
      <Button type="submit" className="og-primary" size="sm" isDisabled={!modified||busy}>Save coverage</Button>
    </div>}
    {confirm&&<Modal isOpen onClose={()=>setConfirm(false)} isDismissable={!busy} hideCloseButton={busy}
      isKeyboardDismissDisabled={busy} scrollBehavior="inside" className="og-modal">
      <ModalContent>
        <ModalHeader>Confirm coverage changes</ModalHeader>
        <ModalBody>
          <p>Saving replaces your current coverage and takes your listing offline until a new marketplace review.</p>
          {areas.map(a=><div key={a.label}><b>{a.label}</b><small>{[scopes[a.scope],a.locality,a.pin,a.district,a.state].filter(Boolean).join(' · ')}</small></div>)}
        </ModalBody>
        <ModalFooter><Action isDisabled={busy} onPress={()=>setConfirm(false)}>Cancel</Action>
          <Action primary isLoading={busy} onPress={save}>Confirm changes</Action></ModalFooter>
      </ModalContent>
    </Modal>}
  </form>;
}

export function OwnerCoverage(){
  const result=useCompanyData(endpoint);
  const [notice,setNotice]=useState('');
  return <>
    <section className="og-panel">
      <div className="og-heading">
        <div><p className="om-kicker">My Solar Marketplace</p><h1>Service areas</h1></div>
        <div className="og-actions">
          <Action path="/distributor/public-profile"><MapPin size={15}/>My business listing</Action>
          {window.Account.activeCompany.lifecycle==='active'&&<Action path="/distributor/catalogue">Products &amp; services</Action>}
        </div>
      </div>
      {notice&&<p role="status">{notice}</p>}
    </section>
    {!result.data?<Loader {...result}/>:<CoverageForm data={result.data} onSaved={message=>{setNotice(message);result.refresh();}}/>}
  </>;
}
