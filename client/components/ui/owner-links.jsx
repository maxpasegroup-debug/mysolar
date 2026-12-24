'use client';

import {useRef,useState} from 'react';
import {Button,Card,CardBody,Input,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,Select,SelectItem,Textarea} from '@heroui/react';
import {ArrowUpRight,Bot,Check,Copy,Link2,Megaphone,MessageCircle,Pause,Pencil,Play,Plus,Trash2} from 'lucide-react';

const channels={website:'Website',instagram:'Instagram',facebook:'Facebook',whatsapp:'WhatsApp',search:'Search',other:'Other'};
const content={
  channel:['channel','Connect channels','Create an enquiry link and add it to your website or social profile. Only requests made through this link are tracked.',Link2],
  campaign:['campaign','Campaigns','Give each campaign its own link. See how many requests it brings in and how many leads you win.',Megaphone],
  chatbot:['chatbot','Chatbots','Answer common questions on your MY SOLAR quotation page. Customers choose a question to see the answer you supplied.',Bot]
};
const secondary={variant:'flat',size:'sm',className:'og-action'};
const field={inputWrapper:'og-field'};
const blank=()=>({question:'',answer:''});

export function ListingAssistant({vendor,answers}){
  const [selected,choose]=useState(null);
  const [visible,toggle]=useState(false);
  return <Card shadow="none" className="og-faq"><CardBody className="og-card-body">
    <div className="og-heading"><b><Bot size={18}/>{vendor} · Questions before you request a quote?</b>
      <Button {...secondary} aria-expanded={visible} onPress={()=>toggle(!visible)}><MessageCircle size={16}/>
        {visible?'Close answers':'Ask a question'}</Button></div>
    {visible&&<><small>Answers provided by {vendor}</small>
      <div className="og-actions">{answers.map((item,i)=>
        <Button key={item.question} {...secondary} aria-pressed={selected===i} onPress={()=>choose(i)}>{item.question}</Button>
      )}</div>
      {selected!==null && <p role="status" dir="auto">{answers[selected]?.answer}</p>}</>}
  </CardBody></Card>;
}

function Editor({kind,item,endpoint,close,done}){
  const [name]=content[kind];
  const [label,rename]=useState(item?.label??'');
  const [channel,select]=useState(item?.channel??'website');
  const [answers,setAnswers]=useState(item?.answers??(kind==='chatbot'?[blank()]:[]));
  const [busy,working]=useState(false);
  const [error,fail]=useState('');
  const [operationKey]=useState(()=>crypto.randomUUID());
  const [company]=useState(()=>window.Account.activeCompany.id);
  const pending=useRef(false);
  const valid=label.trim().length>=2 && answers.every(row=>row.question.trim().length>=2 && row.answer.trim());
  const edit=(i,patch)=>setAnswers(prev=>prev.map((value,j)=>j===i?{...value,...patch}:value));
  async function save(){
    if(!valid || pending.current || window.Account.activeCompany?.id!==company)return;
    pending.current=true;
    working(true);fail('');
    try{
      const body=item?{answers,active:item.active,revision:item.revision}:{operationKey,kind,label:label.trim(),channel,answers};
      await window.Account.api(item?endpoint+'/'+item.id:endpoint,item?'PATCH':'POST',body);
      if(window.Account.activeCompany?.id===company)done();
    }catch(err){fail(err.message);}
    finally{working(false);pending.current=false;}
  }
  return <Modal isOpen onClose={close} hideCloseButton={busy} isKeyboardDismissDisabled={busy} isDismissable={!busy}
    placement="center" size="lg" scrollBehavior="inside" className="og-modal">
    <ModalContent><ModalHeader>{item?'Edit':'New'} {name}</ModalHeader>
      <ModalBody>
        <Input label="Name" value={label} isRequired minLength={2} maxLength={100} isDisabled={busy||!!item}
          classNames={field} onValueChange={rename}/>
        <Select label="Source channel" classNames={{trigger:'og-field'}} isDisabled={busy||!!item}
          selectedKeys={[channel]} disallowEmptySelection onSelectionChange={keys=>select([...keys][0])}>
          {Object.entries(channels).map(([key,label])=><SelectItem key={key}>{label}</SelectItem>)}
        </Select>
        {answers.map((entry,index)=><div className="og-question" key={index}>
          <Input label={'Question '+(index+1)} value={entry.question} isRequired isDisabled={busy}
            onValueChange={question=>edit(index,{question})} maxLength={120} classNames={field}/>
          <Textarea label={'Answer '+(index+1)} minRows={2} isRequired isDisabled={busy} value={entry.answer}
            onValueChange={answer=>edit(index,{answer})} maxLength={500} classNames={field}/>
          {answers.length>1 && <Button {...secondary} isDisabled={busy} onPress={()=>setAnswers(answers.filter((_,i)=>i!==index))}>
            <Trash2 size={14}/>Remove question {index+1}
          </Button>}
        </div>)}
        {kind==='chatbot' && answers.length<6 && <Button {...secondary} isDisabled={busy}
          onPress={()=>setAnswers(old=>[...old,blank()])}><Plus size={15}/>Add question</Button>}
        <small>Use a name of at least two characters. {kind==='chatbot'?'Customers see your questions and answers. ':''}No posts or messages will be sent.</small>
        {error && <p role="alert">{error}</p>}
      </ModalBody>
      <ModalFooter>
        <Button {...secondary} isDisabled={busy} onPress={close}>Cancel</Button>
        <Button size="sm" className="og-primary" isLoading={busy} isDisabled={!valid} onPress={save}>
          {item?'Save answers':'Create '+name}
        </Button>
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

export function GrowthLinks({kind,endpoint,data,pager,refresh}){
  const [name,title,description,Icon]=content[kind];
  const [editor,open]=useState(null);
  const [busy,working]=useState(null);
  const [copy,copied]=useState(null);
  const [error,fail]=useState('');
  const pending=useRef(false);
  const company=window.Account.activeCompany.id;
  const canManage=window.Account.session.permissions.includes('company.manage') && window.Account.session.permissions.includes('crm.manage');
  const urlFor=id=>new URL('/customer/enquiry/new?companyId='+company+'&ref='+id,window.location.origin).href;
  async function toggle(item){
    if(pending.current||company!==window.Account.activeCompany?.id)return;
    pending.current=true;
    working(item.id);fail('');
    try{
      await window.Account.api(endpoint+'/'+item.id,'PATCH',{active:!item.active,revision:item.revision});
      if(company===window.Account.activeCompany?.id)refresh();
    }catch(error){fail(error.message);}
    finally{pending.current=false;working(null);}
  }
  async function copyLink(id){
    fail('');
    try{await navigator.clipboard.writeText(urlFor(id));copied(id);}
    catch{fail('Select and copy the enquiry link below.');copied('failed-'+id);}
  }
  return <section className="og-panel">
    <div className="og-heading">
      <div><h2><Icon size={20}/>{title}</h2><p>{description}</p></div>
      {canManage && <Button className="og-primary" size="sm" onPress={()=>open({})}><Plus size={16}/>New {name}</Button>}
    </div>
    {data.published?<small>Links open the customer quotation form. A customer account and eligible installation address are required.</small>:
      <div className="og-heading"><p>Your business listing must be approved and published before customers can use a link.</p>
        <Button as="a" href="#/distributor/public-profile" {...secondary}>My business listing<ArrowUpRight size={14}/></Button></div>}
    {error&&<p role="alert">{error}</p>}
    {pager}
    {!data.items.length&&<div className="og-empty"><Icon size={28}/><b>No {name}s yet</b>
      <p>{canManage?'Create your first '+name+' to get an enquiry link.':'Your company has no saved links here.'}</p></div>}
    {data.items.map(row=><Card key={row.id} shadow="none" className="og-item"><CardBody className="og-card-body">
      <div className="og-heading">
        <div><b>{row.label}</b><small>{channels[row.channel]} · {row.active?(data.published?'Active':'Awaiting publication'):'Paused'}</small></div>
        <span>{row.enquiries} enquiries · {row.won} won</span>
      </div>
      <div className="og-actions">
        {row.active && data.published && <Button {...secondary} onPress={()=>copyLink(row.id)}>
          {copy===row.id?<Check size={15}/>:<Copy size={15}/>}{copy===row.id?'Link copied':'Copy link'}
        </Button>}
        {kind==='chatbot'&&canManage&&<Button {...secondary} onPress={()=>open({item:row})}><Pencil size={15}/>Edit answers</Button>}
        {canManage&&<Button {...secondary} isDisabled={!!busy} isLoading={busy===row.id} onPress={()=>toggle(row)}>
          {row.active?<Pause size={15}/>:<Play size={15}/>}{row.active?'Pause':'Resume'}
        </Button>}
      </div>
      {copy==='failed-'+row.id && <Input isReadOnly label="Enquiry link" value={urlFor(row.id)} classNames={field}/>}
    </CardBody></Card>)}
    {editor&&<Editor kind={kind} item={editor.item} endpoint={endpoint} close={()=>open(null)}
      done={()=>{open(null);refresh();}}/>}
  </section>;
}
