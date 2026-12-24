'use client';

import {useEffect,useImperativeHandle,useLayoutEffect,useRef,useState} from 'react';
import {Button,Input,Spinner} from '@heroui/react';
import {ArrowLeft,Check,ClipboardCheck,X} from 'lucide-react';
import {current,initialValues,reviewLabel,setupChoicesForm} from './vceo-owner-forms.js';
import {useInterfaceLanguage} from './interface-language.js';
import {findChatLanguage} from '../../../shared/chat-languages.js';
import {guideReply} from '../../../shared/vceo-owner.js';

const fieldName=id=>id==='communications'?'communicationsReviewed':id;
const pending=step=>['todo','later','pending'].includes(step.state);
const normalized=text=>text.toLowerCase().replace(/[_\s]+/g,' ').replace(/[.!]+$/,'').trim();
const choiceLabel=key=>key.replaceAll('_',' ').replace(/^./,letter=>letter.toUpperCase());
const progress=guide=>guide.completed+' of '+guide.total+' complete';

function matches(account,review) {
  return account.user?.id===review.userId && account.activeCompany?.id===review.companyId &&
    account.activeCompany?.role==='owner';
}

async function readSetup(account,review,signal) {
  if (!matches(account,review)) throw new Error('Please reopen setup for your current company.');
  const data=await account.api(current+'/setup/guide','GET',undefined,{signal});
  if (!matches(account,review) || data.company.id!==review.companyId || !data.guide.canManage)
    throw new Error('Setup changes are unavailable for this account.');
  return data;
}

// The server reads the dashboard itself. Never include draft answers or the
// owner's reason, and never interpret generated text as a choice or approval.
async function guidanceFor(account,review,base,language,step,revision,signal) {
  if (!matches(account,review)) throw new Error('Please reopen setup for your current company.');
  const result=await account.api(base+'/setup-guidance','POST',{step,revision,language},{signal,timeout:30000});
  if (!matches(account,review) || typeof result?.answer!=='string' || !result.answer.trim())
    throw new Error('Setup guidance unavailable.');
  return result.answer;
}

// Existing offers, employees and pending invitations have their own workflows.
// Preserve those choices and all fields outside the current guided edit.
function prepare(data,guided) {
  const form=setupChoicesForm(data);
  const steps=data.guide.steps.flatMap(step=>{
    const field=form.fields.find(f=>f.name===fieldName(step.id));
    if (!field?.options || ['saved','pending'].includes(step.state) || (guided && !pending(step))) return [];
    return [{id:step.id,field,options:field.options.filter(key=>key!=='undecided')}];
  });
  return {form,guide:data.guide,original:initialValues(form,{}),steps};
}

function SetupReceipt({changed,guide}) {
  const remaining=guide?.steps.filter(pending) || [];
  return <div className="vc-setup-receipt">
    <strong>{changed?'Saved':'Unchanged'}{guide && ' · '+progress(guide)}</strong>
    {remaining.length>0 && <small>Pending · {remaining.map(step=>step.title).join(', ')}</small>}
  </div>;
}

export function SetupChoices({account,base,review,autoOpen,onComplete,answerRef}) {
  const locale=useInterfaceLanguage();
  const language=findChatLanguage(review.language)?.code || findChatLanguage(locale)?.code ||
    findChatLanguage(locale.split('-')[0])?.code || 'en';
  const [open,setOpen]=useState(Boolean(review.inline));
  const [snapshot,setSnapshot]=useState(null);
  const [guidance,setGuidance]=useState(null);
  const [retry,setRetry]=useState(0);
  const [values,setValues]=useState({});
  const [index,setIndex]=useState(0);
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const [reload,setReload]=useState(0);
  const panel=useRef(null);
  const request=useRef(null);
  const writing=useRef(false);
  const step=snapshot?.steps[index];
  const revision=snapshot?.form.fixed.revision;
  const currentStep=step && guidance?.step===step && guidance.language===language ? guidance : null;

  useEffect(()=>{if(autoOpen)setOpen(true);},[autoOpen]);
  useEffect(()=>{
    if (!open) return;
    const controller=new AbortController();
    request.current=controller;
    setError('');setSnapshot(null);setIndex(0);
    readSetup(account,review,controller.signal).then(data=>{
      if (controller.signal.aborted) return;
      const fresh=prepare(data,review.inline);
      setSnapshot(fresh);setValues(fresh.original);
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[account,review,open,reload]);

  useEffect(()=>{
    if (!open || !step) return;
    const controller=new AbortController();
    const {signal}=controller;
    setGuidance(null);
    guidanceFor(account,review,base,language,step.id,revision,signal).then(answer=>{
      if (!signal.aborted) setGuidance({step,language,answer});
    }).catch(err=>{
      if (signal.aborted) return;
      if (err.code==='CHAT_CONTEXT_CHANGED') {
        setSnapshot(null);setError(err.message);
      } else setGuidance({step,language,error:err.message});
    });
    return ()=>controller.abort();
  },[account,base,review,open,step,language,revision,retry]);

  useLayoutEffect(()=>{
    if (open && (snapshot || error)) panel.current?.scrollIntoView({block:'nearest',behavior:'instant'});
  },[open,index,snapshot,error,currentStep]);

  function choose(key) {
    setValues({...values,[step.field.name]:key});
    setIndex(index+1);
  }
  // Accept only the displayed option number, exact label or option key.
  // Unrelated messages still go to chat. Typed answers never authorize a save.
  useImperativeHandle(answerRef,()=>text=>{
    if (!open || !currentStep?.answer || saving || !matches(account,review)) return false;
    const reply=normalized(text);
    const option=step.options.find((key,i)=>reply===String(i+1) || reply===normalized(key));
    if (!option) return false;
    choose(option);
    return true;
  });

  async function save() {
    if (writing.current || !canSave) return;
    const {signal}=request.current;
    const {form,guide}=snapshot;
    writing.current=true;setSaving(true);setError('');
    let result,updated;
    try {
      const fresh=await readSetup(account,review,signal);
      if (signal.aborted) return;
      if (fresh.company.revision!==form.fixed.revision || guide.steps.some((s,i)=>
        s.id!==fresh.guide.steps[i]?.id || s.state!==fresh.guide.steps[i]?.state)) {
        throw new Error('Setup changed. Reload and review the latest choices before saving.');
      }
      const payload={...form.transform(values),reason:reason.trim(),...form.fixed};
      result=await account.api(form.path,form.method,payload);
      account.invalidate();
      if (signal.aborted) return;
      updated=await readSetup(account,review,signal);
      if (signal.aborted) return;
      const summary=await guidanceFor(account,review,base,language,'summary',updated.company.revision,signal);
      if (!signal.aborted && matches(account,review))
        onComplete(<SetupReceipt changed={result.changed} guide={updated.guide}/>,guideReply(updated).actions,summary);
    } catch(err) {
      if (signal.aborted || !matches(account,review)) return;
      if (!result) {setSnapshot(null);setError(err.message);return;}
      // Once the PUT succeeded, a missing summary must never offer to save again.
      if (err.code==='CHAT_CONTEXT_CHANGED') updated=await readSetup(account,review,signal).catch(()=>null);
      if (!signal.aborted && matches(account,review))
        onComplete(<SetupReceipt changed={result.changed} guide={updated?.guide}/>,updated?guideReply(updated).actions:[]);
    } finally {
      writing.current=false;
      if (!signal.aborted) setSaving(false);
    }
  }

  if (!matches(account,review)) return null;
  if (!open) return <Button size="sm" radius="full" className="vc-primary vc-review" onPress={()=>setOpen(true)}
    startContent={<ClipboardCheck size={16}/>}>{reviewLabel(review)}</Button>;
  const {guide,steps=[],original}=snapshot || {};
  const changed=steps.filter(({field})=>values[field.name]!==original[field.name]);
  const reason=values.reason || '';
  const reasonError=reason.trim().length<10 ? 'Enter at least 10 characters.' :
    /[<>]/.test(reason) ? 'Use plain text.' : '';
  const canSave=Boolean(snapshot && !step && changed.length && !reasonError && !saving);
  return <section className="vc-setup-inline" ref={panel} aria-label="Setup choices"
    data-step={currentStep?.answer ? step.id : snapshot && !step ? 'review' : 'loading'}>
    <div className="vc-setup-heading">
      <strong>Setup choices</strong>
      {guide && <small>{progress(guide)}</small>}
      <Button size="sm" isIconOnly variant="light" aria-label="Close setup choices" isDisabled={saving}
        onPress={()=>{setOpen(false);setSnapshot(null);}}><X size={16}/></Button>
    </div>
    {error ? <>
      <span role="alert">{error}</span>
      <Button className="vc-link" size="sm" onPress={()=>setReload(n=>n+1)}>Reload choices</Button>
    </> : currentStep?.error ? <>
      <span role="alert">{currentStep.error}</span>
      <Button className="vc-link" size="sm" onPress={()=>setRetry(n=>n+1)}>Retry</Button>
    </> : !snapshot || (step && !currentStep) ? <Spinner size="sm" aria-label="Loading setup choices"/> : <>
      {step ? <>
        <p className="vc-setup-question" aria-live="polite" lang={language} dir="auto">{currentStep.answer}</p>
        <strong>{step.field.label}</strong>
        <div key={step.id} className="vc-setup-options" role="group" aria-label={step.field.label}>
          {step.options.map((key,i)=><Button key={key} size="sm" data-choice={key}
            aria-pressed={values[step.field.name]===key} onPress={()=>choose(key)}>
            <span>{i+1}</span>{choiceLabel(key)}{values[step.field.name]===key && <Check size={15}/>}
          </Button>)}
        </div>
        {answerRef && <small>Choose an option or type its number in chat.</small>}
      </> : changed.length ? <>
        <strong>Review changes</strong>
        {changed.map(({field})=><div key={field.name} className="vc-setup-row">
          <span>{field.label}</span><strong>{choiceLabel(values[field.name])}</strong>
        </div>)}
        <Input name="reason" label="Reason for these choices" labelPlacement="outside"
          placeholder="Add a brief reason" size="sm" value={reason} isRequired isReadOnly={saving}
          maxLength={300} description="At least 10 characters for the review log."
          isInvalid={Boolean(reason && reasonError)} errorMessage={reason && reasonError}
          onValueChange={value=>setValues({...values,reason:value})}/>
      </> : <small>{steps.length?'No changes to save.':'No pending choices to collect here.'}</small>}
      <div className="vc-setup-actions">
        {index>0 && <Button size="sm" variant="light" isDisabled={saving} onPress={()=>setIndex(index-1)}>
          <ArrowLeft size={14}/>Back</Button>}
        {step ? <Button size="sm" className="vc-link" onPress={()=>setIndex(index+1)}>Skip</Button>
          : changed.length>0 && <Button size="sm" className="vc-primary vc-setup-save"
            isLoading={saving} isDisabled={!canSave} onPress={save}>Save choices</Button>}
      </div>
    </>}
  </section>;
}
