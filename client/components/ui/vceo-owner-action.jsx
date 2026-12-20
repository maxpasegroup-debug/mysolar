'use client';

import {useEffect,useRef,useState} from 'react';
import {Autocomplete,AutocompleteItem,Button,Input,Select,SelectItem,Textarea,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,Spinner} from '@heroui/react';
import {Check,ClipboardCheck,Search} from 'lucide-react';
import {current,operations,ownerForm,reviewLabel,initialValues} from './vceo-owner-forms.js';
import {ownerResources} from '../../../shared/vceo-owner.js';
import {scopedReviewAllowed} from './vceo-workspace.js';

const describe = row=>[row.label||row.title||row.name||row.reference,row.employeeId||row.sku||row.status,row.id.slice(0,8)].filter(Boolean).join(' · ');

function RecordPicker({account,resource,initial='',label,onSelect,relation=false}){
  const [query,setQuery]=useState(initial);
  const [page,setPage]=useState(1);
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [selected,setSelected]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({search:query,page:String(page)});
    const path=relation ? operations+'/options?type='+resource+'&'+params
      : resource==='employees' ? current+'/team/employees?'+params : operations+'/list/'+resource+'?'+params;
    const timer=setTimeout(()=>{
      account.api(path,'GET',undefined,{signal:controller.signal}).then(result=>{
        if (!controller.signal.aborted) setData({...result,items:result.items||result.employees});
      }).catch(err=>{if (!controller.signal.aborted) setError(err.message);});
    },180);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[account,resource,query,page,relation]);
  function reset(){
    setData(null);setSelected(null);setError('');onSelect(null);
  }
  return <div className="vc-owner-picker">
    <Input label={'Find '+label.toLowerCase()} size="sm" maxLength={100} value={query} isClearable
      startContent={<Search size={15}/>} onValueChange={next=>{if(next!==query){reset();setQuery(next);setPage(1);}}}/>
    {error ? <p role="alert">{error}</p> : !data ? <Spinner size="sm" aria-label="Finding records"/>
      : !data.items.length ? <span role="status">No records found. Try another search.</span> : <>
      <Select label={label} isRequired size="sm" selectedKeys={selected?[selected]:[]}
        onSelectionChange={keys=>{
          const id=Array.from(keys)[0];
          setSelected(id);onSelect(data.items.find(item=>item.id===id));
        }}>
        {data.items.map(row=><SelectItem key={row.id} textValue={describe(row)}>{describe(row)}</SelectItem>)}
      </Select>
      {data.total>data.pageSize && <div>
        <Button size="sm" variant="light" isDisabled={page<=1} onPress={()=>{reset();setPage(page-1);}}>Previous</Button>
        <Button size="sm" variant="light" isDisabled={page*data.pageSize>=data.total} onPress={()=>{reset();setPage(page+1);}}>Next</Button>
      </div>}
    </>}
  </div>;
}

function ReviewField({field,account,value,change}){
  const {name,label,type,required,options,resource}=field;
  if (resource) return <RecordPicker account={account} resource={resource} label={label} relation onSelect={row=>change(row?.id||'')}/>;
  const props={label,name,isRequired:required,size:'sm',labelPlacement:'outside-top'};
  if (field.suggestions?.length) return <Autocomplete {...props} allowsCustomValue
    inputValue={value} onInputChange={change} defaultItems={field.suggestions}
    placeholder="Choose a planned member or enter a name">
    {person=><AutocompleteItem key={person.role+':'+person.name} textValue={person.name}
      description={person.role.replaceAll('_',' ')}>{person.name}</AutocompleteItem>}
  </Autocomplete>;
  if (options) return <Select {...props} selectionMode={field.multiple?'multiple':'single'}
    selectedKeys={field.multiple?value:value?[value]:[]} onSelectionChange={keys=>change(field.multiple?Array.from(keys):Array.from(keys)[0]||'')}>
    {options.map(item=><SelectItem key={item.id??item}>{item.label??item.replaceAll('_',' ')}</SelectItem>)}
  </Select>;
  if (type==='textarea') return <Textarea {...props} minRows={2} maxLength={500} value={value} onValueChange={change}/>;
  return <Input {...props} type={type} value={value} maxLength={254} onValueChange={change}/>;
}

export function OwnerAction({account,review,requestId,onComplete,autoOpen}){
  const [open,setOpen]=useState(false);
  const [target,setTarget]=useState(review.target || null);
  const [form,setForm]=useState(null);
  const [values,setValues]=useState({});
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [step,setStep]=useState(0);
  const writing=useRef(false);
  const title=reviewLabel(review);
  const {operation,resource}=review;
  const pick=resource!=='setup' && operation!=='create';
  const destructive=['remove','deleteFile','withdraw'].includes(operation);
  const matches=()=>account.user?.id===review.userId && (operation==='draft' ?
    !account.activeCompany && !account.session.companies?.length :
    account.activeCompany?.id===review.companyId && (review.actorRole ? scopedReviewAllowed(account,review) : account.activeCompany?.role==='owner'));
  function select(row){
    setTarget(row);setForm(null);setError('');
  }
  useEffect(()=>{if(autoOpen)setOpen(true);},[autoOpen]);
  useEffect(()=>{
    if (!open || (pick && !target)) return;
    const controller=new AbortController();
    const read=path=>account.api(path,'GET',undefined,{signal:controller.signal});
    (async()=>{
      try{
        let row={},result;
        if (target){
          result=await read(resource==='employees' ? current+'/team/employees/'+target.id
            : operations+'/record/'+resource+'/'+target.id);
          row=result.record||result.employee;
          const name=row.name || row.title || row.reference;
          if (row.id!==target.id || (target.revision!=null && target.revision!==row.revision)
              || review.target && (target.label!==name || target.status && target.status!==(row.status||row.stage)))
            throw new Error('This record changed. Close the dialog and select it again.');
        }
        const next=await ownerForm(read,review,row,review.userId,requestId,result);
        if (controller.signal.aborted) return;
        setValues(initialValues(next,review));
        setForm(next);
      }catch(err){if(!controller.signal.aborted)setError(err.message);}
    })();
    return ()=>controller.abort();
  },[account,open,review,requestId,resource,pick,target,step]);
  if (!title || !matches()) return null;
  async function save(){
    if (writing.current || !form || !matches()) return;
    if (form.fields.some(f=>f.required && !(f.multiple?values[f.name].length:values[f.name]?.trim()))){
      setError('Complete the required fields before confirming.');return;
    }
    writing.current=true;setSaving(true);setError('');
    try {
      const path=typeof form.path==='function'?form.path(values):form.path;
      const payload={...(form.transform?form.transform(values):values),...form.fixed};
      const result=await account.api(path,form.method||'POST',payload);
      account.invalidate();
      if (form.continueReview) {
        setForm(null);
        setStep(previous=>previous+1);
        return;
      }
      setOpen(false);
      onComplete(form.receipt?.(values)||result.message||'Saved.');
      if (form.refresh) await account.refresh();
    }catch(err){setError(err.message);}
    finally{writing.current=false;setSaving(false);}
  }
  return <>
    <Button size="sm" radius="full" className="vc-primary vc-review" onPress={()=>{select(review.target||null);setOpen(true);}}
      startContent={<ClipboardCheck size={16}/>}>{title}</Button>
    <Modal isOpen={open} onOpenChange={state=>{if(!writing.current)setOpen(state);}} scrollBehavior="inside"
      isDismissable={!saving} isKeyboardDismissDisabled={saving} hideCloseButton={saving} disableAnimation={matchMedia('(prefers-reduced-motion: reduce)').matches} classNames={{base:'vc-owner-dialog'}}>
      <ModalContent>
        <ModalHeader>{title}</ModalHeader>
        <ModalBody inert={saving||undefined}>
          <strong>{account.activeCompany?.name||'Private setup'}</strong>
          {pick && !review.target && <RecordPicker account={account} resource={resource} label={ownerResources[resource][0]} initial={review.value} onSelect={select}/>}
          {target && <strong>{describe(target)}</strong>}
          {!form && (!pick || target) && !error && <Spinner size="sm" aria-label="Loading details"/>}
          {form?.description && <p>{form.description}</p>}
          {form?.fields.map(field=><ReviewField key={field.name} account={account} field={field} value={values[field.name]}
            change={value=>{setError('');setValues(previous=>({...previous,[field.name]:value}));}}/>)}
          {error && <p role="alert">{error}</p>}
        </ModalBody>
        <ModalFooter>
          <Button variant="light" isDisabled={saving} onPress={()=>setOpen(false)}>Cancel</Button>
          <Button className="vc-owner-confirm" isDisabled={!form} isLoading={saving} onPress={save}>
            {form?.confirm || (destructive || operation==='submit'?title:'Confirm and save')}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </>;
}

export function OwnerReceipt({text}){
  return <div className="vc-owner-receipt" role="status"><Check size={16}/>{text}</div>;
}
