'use client';

import {useState} from 'react';
import {Button, Chip, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Form, Input,
  Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Select, SelectItem,
  Table, TableBody, TableCell, TableColumn, TableHeader, TableRow} from '@heroui/react';
import {Check, ChevronDown, ChevronRight, Ellipsis, Eye, Pencil, Trash2} from 'lucide-react';
import {motion, useReducedMotion} from 'framer-motion';
import {TablePages, useTablePageSize} from './table-pages.jsx';

const date=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const money=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
const fields=[['title','Name'],['detail','Details'],['city','City'],['amount','Amount (₹)']];
const columnNames={record:'Record',detail:'Details',date:'Date',amount:'Amount',status:'Status',action:'Actions'};

function RecordDialog({row,mode,statuses,editable,edit,close,save,saving,error}) {
  const editing=mode==='edit',deleting=mode==='delete';
  const [status,setStatus]=useState(row.status);
  function submit(event) {
    event.preventDefault();
    const values=Object.fromEntries(new FormData(event.currentTarget));
    if (row.amount!=null) values.amount=Number(values.amount);
    save(row,{...values,status});
  }
  return <Modal isOpen placement="center" scrollBehavior="inside" className="record-dialog"
    isDismissable={!saving} isKeyboardDismissDisabled={saving} hideCloseButton={saving}
    onClose={close}>
    <ModalContent>
      <ModalHeader>{editing?'Edit record':deleting?'Delete record?':row.title}</ModalHeader>
      <ModalBody>
        <small>{row.ref} · {date.format(new Date(row.date))}</small>
        {editing ? <Form id="record-editor" onSubmit={submit} validationBehavior="native">
          {fields.map(([key,label])=>row[key]!=null && <Input key={key} label={label} name={key} isRequired
            isDisabled={saving} defaultValue={String(row[key])} classNames={{inputWrapper:'record-input'}}
            {...(key==='amount'?{type:'number',min:0,max:999999999,step:1}:
              {maxLength:key==='city'?60:100,validate:value=>value.trim()?true:'Enter a value.'})}/>)}
          <Select label="Status" selectedKeys={[status]} disallowEmptySelection isDisabled={saving}
            classNames={{trigger:'record-input'}} onSelectionChange={keys=>setStatus([...keys][0])}>
            {statuses.map(value=><SelectItem key={value}>{value}</SelectItem>)}
          </Select>
        </Form> : deleting ? <p>Delete <strong>{row.title}</strong> from this preview? This can’t be undone.</p> :
          <dl>{[...fields.slice(1),['status','Status']].map(([key,label])=>row[key]!=null &&
            <div key={key}><dt>{label}</dt><dd>{key==='amount'?money.format(row.amount):row[key]}</dd></div>)}</dl>}
        {error && <p role="alert">{error}</p>}
      </ModalBody>
      <ModalFooter>
        <Button radius="full" variant="flat" isDisabled={saving} onPress={close}>{editing||deleting?'Cancel':'Done'}</Button>
        {editing ? <Button radius="full" type="submit" form="record-editor" className="record-save" isLoading={saving}>Save changes</Button> :
          deleting ? <Button radius="full" color="danger" isLoading={saving} onPress={()=>save(row,null)}>Delete</Button> :
          editable && <Button radius="full" className="record-save" onPress={edit}><Pencil size={15}/>Edit record</Button>}
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

export function PreviewTable({label,records,statuses,endpoint,onSaved,clearFilters,limit=10,recent=false}) {
  const [page,setPage]=useState(1);
  const [dialog,setDialog]=useState(null);
  const [saving,setSaving]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const reduced=useReducedMotion();
  const [host,size]=useTablePageSize(limit);
  const pages=Math.ceil(records.length/size);
  const current=Math.max(1,Math.min(page,pages));
  const start=(current-1)*size;
  const visible=recent?records.slice(0,5):records.slice(start,start+size);
  const columns=['record','detail','date',...(records.some(row=>row.amount!=null)?['amount']:[]),'status','action'];
  function open(row,mode) {
    setError('');
    setNotice('');
    setDialog(mode?{row,mode}:null);
  }
  async function save(row,changes) {
    if (saving || !onSaved) return;
    setSaving(row.ref);
    setError('');
    setNotice('');
    try {
      const payload={ref:row.ref,revision:row.revision??0};
      const updated=await window.Account.api(endpoint,changes?'PATCH':'DELETE',changes?{...payload,changes}:payload,{timeout:20000});
      onSaved(updated);
      setDialog(null);
      setNotice(row.ref+(changes?' updated.':' deleted.'));
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving('');
    }
  }
  function cell(row,key) {
    if (key==='record') return <>
      <Button className="record-title" variant="light" data-demo-ref={row.ref} onPress={()=>open(row,'view')}
        aria-label={'View '+row.title+' '+row.ref}>{row.title}</Button>
      <small>{row.ref}</small>
    </>;
    if (key==='detail') return <>{row.detail}<small>{row.city}</small></>;
    if (key==='date') return <time dateTime={row.date}>{date.format(new Date(row.date))}</time>;
    if (key==='amount') return money.format(row.amount);
    if (key==='status') {
      if (!onSaved) return <Chip size="sm" className="overview-badge">{row.status}</Chip>;
      return <Dropdown placement="bottom-start" className="record-menu">
        <DropdownTrigger>
          <Button className="overview-badge" radius="full" size="sm" isDisabled={!!saving}
            isLoading={saving===row.ref} aria-label={'Change status for '+row.ref+', '+row.status}>
            <span className="record-dot" data-index={statuses.indexOf(row.status)}/>{row.status}<ChevronDown size={14}/>
          </Button>
        </DropdownTrigger>
        <DropdownMenu aria-label={'Status for '+row.ref} onAction={key=>{if (key!==row.status) void save(row,{status:key});}}>
          {statuses.map(value=><DropdownItem key={value} textValue={value}
            endContent={row.status===value?<Check size={16}/>:null}>{value}</DropdownItem>)}
        </DropdownMenu>
      </Dropdown>;
    }
    if (!onSaved) return <Button isIconOnly size="sm" variant="light" className="record-more" radius="full"
      aria-label={'View details for '+row.ref} onPress={()=>open(row,'view')}><ChevronRight size={17}/></Button>;
    return <Dropdown placement="bottom-end" className="record-menu">
      <DropdownTrigger>
        <Button isIconOnly radius="full" size="sm" className="record-more" isDisabled={!!saving}
          aria-label={'Actions for '+row.ref}><Ellipsis size={19}/></Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={'Record actions for '+row.ref} onAction={value=>open(row,value)}>
        <DropdownItem key="view" startContent={<Eye size={16}/>}>View details</DropdownItem>
        <DropdownItem key="edit" startContent={<Pencil size={16}/>}>Edit record</DropdownItem>
        <DropdownItem key="delete" startContent={<Trash2 size={16}/>} color="danger" className="record-delete">Delete record</DropdownItem>
      </DropdownMenu>
    </Dropdown>;
  }
  return <div ref={host} className="record-grid">
    {!recent && <div className="overview-page">
      <span role="status">{visible.length ? (start+1)+'–'+(start+visible.length)+' of '+records.length : 'No matching records'}</span>
      {clearFilters && <Button variant="flat" radius="full" size="sm" onPress={clearFilters}>Clear filters</Button>}
      <TablePages label={label+' pages'} page={current} total={pages} onChange={setPage}/>
    </div>}
    <span className="sr-only" role="status">{notice}</span>
    {!dialog && error && <p role="alert">{error}</p>}
    <motion.div key={current} initial={reduced?false:{opacity:.5,y:5}} animate={{opacity:1,y:0}}
      transition={{duration:.19,ease:'easeOut'}}>
      <Table removeWrapper aria-label={label} classNames={{base:'overview-list',table:'record-table'}}>
        <TableHeader>{columns.map(key=><TableColumn key={key} isRowHeader={key==='record'}
          className={'record-'+key+'-col'}>{columnNames[key]}</TableColumn>)}</TableHeader>
        <TableBody emptyContent="No records to display.">
          {visible.map(row=><TableRow key={row.ref} textValue={row.title}>
            {columns.map(key=><TableCell key={key} className={'record-'+key+'-col'}>{cell(row,key)}</TableCell>)}
          </TableRow>)}
        </TableBody>
      </Table>
    </motion.div>
    {dialog && <RecordDialog {...dialog} statuses={statuses} editable={!!onSaved} edit={()=>open(dialog.row,'edit')}
      close={()=>{if(!saving) open(null,null);}} save={save} saving={!!saving} error={error}/>}
  </div>;
}
