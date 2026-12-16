import {useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState} from 'react';
import {Button, InputOtp, Spinner} from '@heroui/react';
import {CircleCheck, Delete, Mail} from 'lucide-react';

const length = 6;
const slots = {
  base:'email-code-base', wrapper:'email-code-wrapper', segmentWrapper:'email-code-digits',
  segment:'email-code-digit data-[active=true]:scale-100', caret:'email-code-caret', helperWrapper:'email-code-helper',
  errorMessage:'business-signin-error'
};

export function EmailCodeInput({name, pending=false, verified=false, ready=true, onEdit, onComplete}){
  const input=useRef(null);
  const id=useId();
  const [value,setValue]=useState('');
  useLayoutEffect(()=>{
    // HeroUI v2 applies label attributes to the container. Label the editable input too.
    input.current.id=id;
    input.current.setAttribute('aria-describedby',id+'-hint');
    input.current.focus({preventScroll:true});
  },[id]);

  // A controlled paste does not fire the native change event HeroUI uses to
  // refresh a previously displayed validation error.
  useLayoutEffect(()=>{
    const field=input.current;
    if(value.length===length && field.closest('[data-invalid]')){
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }
  },[value]);

  // Wait for the native form value and validation to catch up. A request
  // finishing or an error rendering must never submit the same code again.
  const complete=useEffectEvent(()=>{
    const field=input.current;
    if(!pending && !verified && field?.isConnected && field.value===value){
      onComplete(value,field);
    }
  });
  useEffect(()=>{
    if(ready && value.length===length)complete();
  },[value,ready]);

  function change(next){
    if(pending || next===value)return;
    setValue(next);
    onEdit?.();
  }
  function paste(event){
    // Handle formatted codes here so a full paste replaces a partially entered code.
    event.preventDefault();
    event.stopPropagation();
    if(pending)return;
    const digits=event.clipboardData.getData('text/plain').replace(/[\s-]/g,'');
    if(!/^\d{1,6}$/.test(digits))return;
    const {selectionStart:start,selectionEnd:end}=input.current;
    const next=digits.length===length?digits:value.slice(0,start)+digits+value.slice(end);
    if(next.length>length)return;
    change(next);
    const cursor=digits.length===length?length:start+digits.length;
    requestAnimationFrame(()=>input.current?.setSelectionRange(Math.min(cursor,length-1),cursor));
  }
  return <div className="email-code" onPasteCapture={paste}>
    <div className="email-code-top">
      <label className="business-signin-label" htmlFor={id}>
        <Mail size={17} strokeWidth={1.8} aria-hidden="true"/> Verification code
      </label>
      {value&&<Button type="button" size="sm" variant="light" radius="full"
        className="email-code-clear" aria-label="Clear verification code" isDisabled={pending}
        startContent={<Delete size={15} aria-hidden="true"/>}
        onPress={()=>{
          change('');
          input.current.focus();
          input.current.setSelectionRange(0,0);
        }}>Clear</Button>}
    </div>
    <span className="sr-only" id={id+'-hint'}>Type or paste the six digits from your email.</span>
    <InputOtp ref={input} name={name} length={length} value={value} onValueChange={change}
      aria-label="Email verification code" inputMode="numeric" autoComplete="one-time-code"
      isRequired isReadOnly={pending} fullWidth variant="flat" radius="md" classNames={slots}
      pushPasswordManagerStrategy="none" disableAnimation
      validate={code=>code.length===length || 'Enter all six digits from your email.'}
      errorMessage="Enter all six digits from your email."/>
    <div className="email-code-status" role="status">
      {pending?<><Spinner size="sm" color="current" aria-hidden="true"/>Verifying code…</>:
        verified?<><CircleCheck size={16} aria-hidden="true"/>Code verified</>:
        !ready && value.length===length?'Agree to the policies to finish verification.':null}
    </div>
  </div>;
}
