import {Button, Form} from '@heroui/react';
import {AuthInput} from './auth-input.jsx';
import {useEffect, useRef, useState} from 'react';

async function googleAccount(role,action,signal) {
  const popup=window.open('about:blank','_blank','popup,width=500,height=660');
  if(!popup)throw new Error('Allow pop-ups to continue with Google.');
  try {
    const {state,url}=await window.Account.api('/auth/google/start','POST',{role,action});
    signal.throwIfAborted();
    const code=await new Promise((resolve,reject)=>{
      const cancel=()=>{cleanup();reject(new Error('Google sign-in cancelled.'));};
      function receive(event){
        if(event.origin!==location.origin||event.source!==popup||event.data?.type!=='solar-google-return'||event.data.state!==state)return;
        cleanup();
        if(event.data.code)resolve(event.data.code);
        else cancel();
      }
      const check=setInterval(()=>{if(popup.closed)cancel();},500);
      const timer=setTimeout(cancel,300000);
      function cleanup(){
        clearInterval(check);clearTimeout(timer);
        window.removeEventListener('message',receive);
        signal.removeEventListener('abort',cancel);
      }
      window.addEventListener('message',receive);
      signal.addEventListener('abort',cancel);
      popup.location.replace(url);
    });
    return await window.Account.api('/auth/google/exchange','POST',{state,code});
  } finally {popup.close();}
}

export function GoogleButton({role,onVerified,disabled=false,onBusy,action='login'}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  if(!window.Account.session.googleAvailable)return null;
  async function connect(){
    if(pending.current)return;
    const request=new AbortController();
    pending.current=request;
    setError('');setBusy(true);onBusy?.(true);
    try{
      const identity=await googleAccount(role,action,request.signal);
      if(!request.signal.aborted)await onVerified(identity);
    }catch(err){if(!request.signal.aborted)setError(err.message);}
    finally{pending.current=null;setBusy(false);onBusy?.(false);}
  }
  return <div className="solar-google">
    {action==='login'&&<span className="solar-divider">or</span>}
    <Button type="button" fullWidth radius="md" variant="flat" isDisabled={disabled} isLoading={busy} onPress={connect}>
      <span aria-hidden="true" className="solar-google-mark">G</span>Continue with Google
    </Button>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

export function GoogleLogin({role}){
  const [ticket,setTicket]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function complete({ticket},code){
    try{
      await window.Account.api('/auth/google/complete','POST',{ticket,code});
      await window.Account.finishLogin(role);
    }catch(err){
      if(err.code!=='MFA_REQUIRED')throw err;
      setTicket(ticket);
    }
  }
  if(!ticket)return <GoogleButton role={role} onVerified={complete}/>;
  return <Form className="business-signin-form google-verification" aria-busy={busy} onSubmit={async event=>{
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    try{await complete({ticket},event.currentTarget.elements.code.value);}
    catch(err){setError(err.message);}
    finally{setBusy(false);}
  }}>
    <AuthInput name="code" label="Authenticator or recovery code" isRequired autoComplete="one-time-code" maxLength={32}/>
    {error&&<p role="alert">{error}</p>}
    <Button type="submit" isLoading={busy} className="business-signin-submit">Verify and sign in</Button>
    <Button type="button" variant="light" isDisabled={busy} onPress={()=>{setTicket('');setError('');}}>Cancel</Button>
  </Form>;
}
