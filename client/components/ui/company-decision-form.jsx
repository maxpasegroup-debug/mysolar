'use client';

import {useRef,useState} from 'react';
import {Avatar,Button,Card,Chip,Form,Modal,ModalBody,ModalContent,ModalFooter,ModalHeader,
  Select,SelectItem,Tab,Tabs,Textarea} from '@heroui/react';
import {ArrowLeft,ArrowRight,Building2,CheckCircle2,ClipboardCheck,History,Info,MapPin,
  RefreshCw,Store,Globe} from 'lucide-react';
import {ReviewStatus} from './company-review-table.jsx';
import {listingOverlay} from './owner-listing.jsx';

const decisionNotes={
  approve:'Activate the workspace. A requested listing still needs marketplace approval and publication.',
  approve_marketplace:'Approve the listing. Customers can see it only after a separate publication decision.',
  publish:'Make this storefront and its public contact details visible to customers.',
  unpublish:'Hide the storefront from customers. Marketplace approval stays in place.',
  reject:'Return the application to setup and record a rejection. The owner can submit again.',
  request_changes:'Return the application to the owner. Explain what needs to change before resubmission.',
  return_marketplace:'Mark the listing as withdrawn so the owner can edit and request a new review.',
  reject_marketplace:'Reject the marketplace request. Company activation stays unchanged.',
  suspend:'Pause company access and take the storefront offline.',
  reactivate:'Restore the previous company status. Any storefront will remain unpublished.'
};
const readable=value=>String(value||'').replace(/^company\./,'').replaceAll(/[_.]/g,' ').replace(/^./,c=>c.toUpperCase());

function Facts({rows}){
  return <dl className="cr-facts">{rows.map(([name,value])=><div key={name}>
    <dt>{name}</dt><dd>{value===0?'0':value||'Not provided'}</dd>
  </div>)}</dl>;
}

function Tags({title,items,empty}){
  const [expanded,setExpanded]=useState(false);
  return <section className="cr-tags">
    <div className="cr-line"><h3>{title} · {items.length}</h3>
      {items.length>6&&<Button type="button" size="sm" className="cr-subtle" aria-expanded={expanded}
        onPress={()=>setExpanded(!expanded)}>{expanded?'Show less':'Show all '+items.length}</Button>}
    </div>
    {!items.length?<p>{empty}</p>:<div>{items.slice(0,expanded?items.length:6).map((text,i)=>
      <Chip size="sm" key={i} className="cr-tag">{text}</Chip>)}</div>}
  </section>;
}

function Timeline({entries,empty}){
  if(!entries.length)return <p>{empty}</p>;
  return <ol className="cr-history">{entries.map(event=><li key={event.id}>
    <div className="cr-line"><strong>{event.decision||readable(event.kind||event.action)}</strong><time>{event.date}</time></div>
    <p>{event.operator||'Company event'}{event.new_state&&<> · {readable(event.previous_state)} → {readable(event.new_state)}</>}</p>
    {event.reason&&<div>{event.reason}</div>}
  </li>)}</ol>;
}

function Evidence({data}){
  const {brand,facts,application,services,areas,coverage,history,activity}=data;
  const [section,setSection]=useState('application');
  return <Card as="section" shadow="none" className="cr-sheet cr-evidence">
    <Tabs aria-label="Review information" selectedKey={section} onSelectionChange={setSection}
      classNames={{base:'cr-tabs',tabList:'cr-list',tab:'cr-tab',cursor:'cr-cursor',tabContent:'cr-caption'}}>
      <Tab key="application" title="Application"/>
      <Tab key="storefront" title="Storefront"/>
      <Tab key="history" title="History"/>
    </Tabs>
    {section==='application'?<>
      <h2>Company details</h2><Facts rows={facts}/>
      <h2>Application &amp; coverage</h2><Facts rows={application}/>
      <Tags title="Services" items={services} empty="No services provided."/>
      <Tags title="Service areas" items={areas} empty="No service areas provided."/>
      <Tags title="Marketplace coverage" items={coverage} empty="No coverage recorded. Customers may not match this company."/>
    </>:section==='storefront'?<>
      <h2>Storefront preview</h2>
      <div className="cr-preview">
        <Avatar name={brand.public_name?.[0]||'–'} src={brand.logo_url||undefined} imgProps={{referrerPolicy:'no-referrer'}} className="cr-avatar"/>
        <h3>{brand.public_name||'No public name'}</h3>
        {brand.welcome_text&&<strong>{brand.welcome_text}</strong>}
        <p>{brand.description||'No company description supplied.'}</p>
      </div>
      <Facts rows={[[ 'Public email',brand.public_email],['Public phone',brand.public_phone],
        ['Map pin',brand.public_latitude!=null&&brand.public_longitude!=null?[brand.public_latitude,brand.public_longitude].join(', '):''],
        ['Appearance',readable(brand.appearance)]]}/>
      <Tags title="Services" items={services} empty="No services provided."/>
      <Tags title="Marketplace coverage" items={coverage} empty="No marketplace coverage recorded."/>
    </>:<>
      <h2>Review history</h2><Timeline entries={history} empty="No review events recorded."/>
      <h2>Company activity</h2><Timeline entries={activity} empty="No other activity recorded."/>
    </>}
  </Card>;
}

function Decision({company,actions,blocked}){
  const [decision,setDecision]=useState('');
  const [reason,setReason]=useState('');
  const [confirming,setConfirming]=useState(false);
  const [error,setError]=useState(null);
  const [busy,setBusy]=useState(false);
  const [checked,setChecked]=useState(false);
  const saving=useRef(false);
  const selected=actions.find(([key])=>key===decision);
  const needsReason=selected?.[2];
  const note=reason.trim().replace(/\s+/g,' ');
  const validation=needsReason&&note.length<10?'Enter a reason of at least 10 characters.':
    /[<>]/.test(note)?'Use plain text without angle brackets.':'';
  const stale=['REVISION_CHANGED','INVALID_TRANSITION'].includes(error?.code);
  function prepare(event){
    event.preventDefault();
    setChecked(true);
    if(selected&&!validation&&!busy&&!stale)setConfirming(true);
  }
  async function save(){
    if(saving.current||!selected||validation||stale)return;
    saving.current=true;
    setBusy(true);
    try{
      await window.Organization.saveCompanyReview(company.id,{revision:company.revision,action:decision,reason:note});
    }catch(failure){
      setError(failure);
      setConfirming(false);
      saving.current=false;
      setBusy(false);
    }
  }
  return <Card shadow="none" as="section" className="cr-sheet cr-decision">
    <h2><ClipboardCheck size={19}/>Review decision</h2>
    {blocked.map(({action,message})=><p className="cr-info" key={action}><Info size={16}/>{message}</p>)}
    {!actions.length?<p>No decisions are available for this company with your current access.</p>:
      <Form id="org-review" validationBehavior="aria" onSubmit={prepare}>
        <Select name="action" label="Decision" labelPlacement="outside" placeholder="Choose a decision"
          isRequired isDisabled={busy||stale} selectedKeys={decision?[decision]:[]}
          onChange={event=>{setDecision(event.target.value);setChecked(false);setError(null);}}
          classNames={{trigger:'cr-field',label:'cr-label',value:'cr-value'}} popoverProps={{classNames:{content:'cr-options'}}}>
          {actions.map(([key,label])=><SelectItem key={key}>{label}</SelectItem>)}
        </Select>
        {decision&&<p role="status" className="cr-info">{decisionNotes[decision]}</p>}
        <Textarea name="reason" label={needsReason?'Reason':'Note (optional)'} labelPlacement="outside"
          value={reason} onValueChange={value=>{setReason(value);setError(null);}} minRows={3} maxRows={6} maxLength={500} isDisabled={busy||stale}
          isRequired={needsReason} isInvalid={checked&&Boolean(validation)} errorMessage={validation}
          description={needsReason?'At least 10 characters. The company can read this reason.':'This note is visible in the company’s review history.'}
          placeholder="Explain your decision" classNames={{inputWrapper:'cr-field',input:'cr-value',label:'cr-label'}}/>
        {error&&<p role="alert">{error.message}</p>}
        {stale?<Button type="button" className="cr-primary" onPress={()=>window.Account.refresh()}><RefreshCw size={16}/>Reload review</Button>:
          <Button type="submit" className="cr-primary" isDisabled={!decision} isLoading={busy}>
            Review decision<ArrowRight size={16}/>
          </Button>}
      </Form>}
    <Modal isOpen={confirming} onClose={()=>setConfirming(false)} placement="center" size="md" scrollBehavior="inside"
      isDismissable={!busy} isKeyboardDismissDisabled={busy} hideCloseButton={busy}
      classNames={listingOverlay} className="og-modal ol-dialog cr-confirm">
      <ModalContent>
        <ModalHeader>{selected?.[1]}?</ModalHeader>
        <ModalBody><strong>{company.name}</strong><p>{decisionNotes[decision]}</p>
          {note&&<div className="cr-info">{note}</div>}
        </ModalBody>
        <ModalFooter>
          <Button className="cr-subtle" isDisabled={busy} onPress={()=>setConfirming(false)}>Cancel</Button>
          <Button data-confirm-decision={decision} className="cr-primary" isLoading={busy} onPress={save}>Confirm decision</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </Card>;
}

export function CompanyDecisionForm(data){
  const {company,actions,blocked,businessType,queueTitle,listUrl,receipt}=data;
  const steps=[[Building2,'Activation',company.lifecycle],[Store,'Marketplace',company.marketplace_status],
    [Globe,'Storefront',company.storefront_published?'published':'unpublished']];
  return <article className="cr-workspace cr-detail">
    <header className="cr-sheet cr-heading">
      <Button as="a" href={'#'+listUrl} className="cr-subtle cr-back" size="sm"><ArrowLeft size={15}/>Back to {queueTitle}</Button>
      <div className="cr-line">
        <div><h1>{company.name}</h1>
          <p>{company.city&&<MapPin size={15}/>}{[company.city,businessType].filter(Boolean).join(' · ')}</p>
        </div>
        <Button className="cr-subtle" size="sm" onPress={()=>window.Account.refresh()}><RefreshCw size={15}/>Refresh</Button>
      </div>
      <ol className="cr-stages">{steps.map(([Icon,title,value])=><li key={title}>
        <span><Icon size={17}/>{title}</span><ReviewStatus value={value}/>
      </li>)}</ol>
    </header>
    {receipt&&<div className="cr-receipt" role="status"><CheckCircle2 size={18}/>Decision saved · {receipt}</div>}
    <div className="cr-columns">
      <Evidence data={data}/>
      <Decision company={company} actions={actions} blocked={blocked}/>
    </div>
  </article>;
}
