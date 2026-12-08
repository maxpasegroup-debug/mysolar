'use client';

import {useState} from 'react';
import {
  Autocomplete, AutocompleteItem, Avatar, Button, Card, CardBody, Chip, Input,
  Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem
} from '@heroui/react';

export const teamPath = '/companies/current/team';
export const teamViews = [
  ['overview','Overview'], ['employees','All employees'], ['add','Add employee'],
  ['departments','Departments'], ['designations','Designations'], ['permissions','Roles & permissions'],
  ['attendance','Attendance'], ['payroll','Payroll'], ['tree','Organization tree'], ['invitations','Invitations'], ['activity','Activity logs']
];
export const employmentTypes = [
  ['full_time','Full-time'], ['part_time','Part-time'], ['contract','Contract'],
  ['freelancer','Freelancer'], ['intern','Intern'], ['temporary','Temporary']
];
export const scopeLabels = {
  company:'Company-wide',branch:'Assigned branch',department:'Assigned department',
  team:'Assigned team',records:'Assigned records only',tasks:'Assigned tasks only',custom:'Custom permissions'
};
export const title = value => String(value || '').replace(/[._-]+/g,' ').replace(/^./,c => c.toUpperCase());
export const choices = pairs => pairs.map(([id,name])=>({id,name}));
export const findName = (items,id,otherwise='Unassigned') => items?.find(item=>item.id===id)?.name || otherwise;
export const day = value => value ? new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(value)) : '—';
export function go(view,id) {
  const params = new URLSearchParams();
  if (view!=='overview') params.set('view',view);
  if (id) params.set('id',id);
  window.Account.navigate('/distributor/team'+(params.size?'?'+params:''));
}
export function Action({primary=false,children,...props}) {
  return <Button type="button" radius="full" variant="flat" className={'tm-action '+(primary?'tm-primary':'')} {...props}>{children}</Button>;
}
export function Panel({heading,action,children,variant=''}) {
  return <Card as="section" shadow="none" className={'tm-panel '+variant}><CardBody className="tm-body">
    {(heading||action)&&<div className="tm-panel-heading">{heading&&<h2>{heading}</h2>}{action}</div>}
    {children}
  </CardBody></Card>;
}
export function Field({label,value,onChange,...props}) {
  return <Input label={label} aria-label={label} labelPlacement="outside" placeholder=" " variant="flat"
    value={value??''} onValueChange={onChange} classNames={{base:'tm-field',inputWrapper:'tm-input-shell'}} {...props}/>;
}
export function Pick({label,items,value,onChange,multi=false,placeholder='Select',...props}) {
  return <Select label={label} aria-label={label} labelPlacement="outside" variant="flat" placeholder={placeholder}
    selectionMode={multi?'multiple':'single'} selectedKeys={multi?(value||[]):value?[value]:[]}
    onSelectionChange={keys=>onChange(multi?Array.from(keys,String):String(Array.from(keys)[0]??''))}
    classNames={{base:'tm-field',trigger:'tm-input-shell'}} {...props}>
    {items.map(item=><SelectItem key={item.id} textValue={item.name}>{item.name}</SelectItem>)}
  </Select>;
}
export function SearchPick({label,items,value,onChange,placeholder='Search and select',...props}) {
  return <Autocomplete label={label} aria-label={label} labelPlacement="outside" variant="flat"
    placeholder={placeholder} defaultItems={items} selectedKey={value||null} onSelectionChange={key=>onChange(key===null?'':String(key))}
    inputProps={{classNames:{base:'tm-field',inputWrapper:'tm-input-shell'}}} {...props}>
    {item=><AutocompleteItem key={item.id} textValue={item.name}>{item.name}</AutocompleteItem>}
  </Autocomplete>;
}
export function State({value}) {
  return <Chip variant="flat" size="sm" className={'tm-status tm-status-'+value}>{title(value||'pending')}</Chip>;
}
export function Person({employee}) {
  return <div className="tm-person"><Avatar size="sm" name={employee.name} src={employee.photo||undefined}
    imgProps={{referrerPolicy:'no-referrer'}}/><span><strong>{employee.name}</strong><small>{employee.employeeId||'Existing member'}</small></span></div>;
}
export function Empty({children}) {return <p className="tm-empty">{children}</p>;}
export function ErrorNote({message}) {return message?<p className="tm-error" role="alert">{message}</p>:null;}
export function Confirm({action,close,confirm}) {
  const [working,setWorking]=useState(false),[error,setError]=useState('');
  async function submit(){
    if(working)return;
    setWorking(true);setError('');
    try{await confirm();close();}
    catch(e){setError(e.message);}
    finally{setWorking(false);}
  }
  return <Modal isOpen onOpenChange={open=>{if(!open&&!working)close();}} isDismissable={!working} isKeyboardDismissDisabled={working}
    classNames={{base:'tm-dialog'}}><ModalContent><ModalHeader>{action.label}</ModalHeader><ModalBody>
    <p>{action.description}</p><ErrorNote message={error}/></ModalBody><ModalFooter>
    <Action isDisabled={working} onPress={close}>Cancel</Action><Action primary isLoading={working} onPress={submit}>Confirm</Action>
  </ModalFooter></ModalContent></Modal>;
}
export function Details({rows}){
  return <dl className="tm-details">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'—'}</dd></div>)}</dl>;
}
