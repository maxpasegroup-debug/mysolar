import {useEffect, useRef, useState} from 'react';
import {Button, Card, Checkbox, Form, Link} from '@heroui/react';
import {AccountPanel, AccountPolicies, signupLabel} from './signup-shell.jsx';
import {CompanyRegistration,RegistrationProgress} from './company-registration.jsx';
import {EmailCodeInput} from './email-code-input.jsx';
import {AuthInput} from './auth-input.jsx';
import {GoogleButton} from './google-access.jsx';

function Policies({policies,agreed,onAgree,pending}){
  if(!policies){
    return <p className="signup-note">Our policies are under review. <Link href="/legal" target="_blank" rel="noopener">Read the draft policies</Link></p>;
  }
  return <div className="signup-policies">
    <Checkbox name="legalAgree" isRequired size="sm" isSelected={agreed} onValueChange={onAgree}
      isReadOnly={pending}>I agree to the following policies</Checkbox>
    <div>{policies.map((doc,index)=><span key={doc.key}>{index>0?' · ':''}
      <Link href={doc.path+'?digest='+encodeURIComponent(doc.digest)} target="_blank" rel="noopener">{doc.title}</Link>
    </span>)}</div>
  </div>;
}

export function Signup({role,invited,register,referral,close,back,signIn,navigate,setBusy,saved}){
  const business=role==='business';
  const owner=business&&!invited;
  const [company,setCompany]=useState(Boolean(saved));
  const [identity,setIdentity]=useState(null);
  const [verification,setVerification]=useState(null);
  const [agreed,setAgreed]=useState(false);
  const documents=verification?window.LegalConsent.documents(role):[];
  const policies=documents.length && documents.every(item=>item.status==='reviewed')?documents:null;
  const [values,setValues]=useState({name:'',email:'',companyName:'',referralCode:referral});
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const locked=useRef(false);
  const heading=useRef(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const bind=key=>({value:values[key],onValueChange:value=>setValues(previous=>({...previous,[key]:value}))});
  const focusTitle=()=>requestAnimationFrame(()=>heading.current?.focus());
  function busy(value){
    locked.current=value;setBusy(value);setPending(value);
  }
  function reset(){
    setError('');setIdentity(null);setVerification(null);setAgreed(false);focusTitle();
  }
  async function submit(event){
    event.preventDefault();
    if(locked.current)return;
    const data=Object.fromEntries(new FormData(event.currentTarget));
    busy(true);setError('');
    try{
      const result=await register({...data,challenge:verification?.challenge,ticket:identity?.ticket});
      if(result.pending){
        setVerification(result);
      }else if(owner&&result.created&&result.signedIn&&!window.Account.session.privateDemo){
        setVerification(null);setIdentity(null);setCompany(true);
      }else navigate(result.next);
    }catch(err){setError(err.message);}
    finally{busy(false);}
  }
  if(company)return <CompanyRegistration saved={saved} navigate={navigate} setBusy={setBusy}/>;
  return <Card shadow="none" className="signup-card account-scene" data-business-registration={owner||undefined}>
    <AccountPanel close={close} pending={pending}>
      <div className="signup-heading">
        <h1 id="ob-title" ref={heading} tabIndex={-1}>{verification?'Check your email':identity?'Finish your profile':'Create account'}</h1>
        {!owner&&<span>{signupLabel(role,invited)}</span>}
        {verification&&<p>Type or paste the six digits sent to <strong>{verification.email}</strong>. Your code expires in 15 minutes and verifies automatically.</p>}
        {invited&&!verification&&<p>Use the email address on your invitation.</p>}
      </div>
      {owner&&<RegistrationProgress index={verification?1:0} title={verification?undefined:signupLabel(role,invited)}/>}
      <Form key={verification?'verify':identity?'google':'email'} data-onboarding-form="" className="business-signin-form signup-fields"
        validationBehavior="native" onSubmit={submit}>
        {verification?
          <EmailCodeInput name="otp" pending={pending} onEdit={()=>setError('')}
            ready={!policies||agreed} onComplete={(_,field)=>field.form.requestSubmit()}/>:
          <>
            <AuthInput compact label="Full name" name="name" {...bind('name')} isRequired autoComplete="name" maxLength={100}
              validate={text=>text.trim()?true:'Enter your name.'}/>
            {business&&!invited&&<AuthInput label="Company name" compact name="companyName" {...bind('companyName')} isRequired
              autoComplete="organization" maxLength={100} validate={text=>text.trim()?true:'Enter your company name.'}/>}
            <AuthInput compact label="Email address" type="email" name="email" {...bind('email')} isRequired isReadOnly={Boolean(identity)}
              autoComplete="email" maxLength={254} errorMessage="Enter a valid email address."/>
            {!identity&&<AuthInput compact label="Password" name="password" type="password" isRequired autoComplete="new-password"/>}
            {!business&&!invited&&<AuthInput compact label="Referral code (optional)" name="referralCode" {...bind('referralCode')}
              maxLength={20} autoComplete="off"/>}
          </>}
        {verification&&<Policies policies={policies} agreed={agreed} onAgree={setAgreed} pending={pending}/>}
        {error&&<p role="alert" className="signup-error">{error}</p>}
        {(!verification||error)&&<Button type="submit" radius="md" fullWidth className="business-signin-submit" isLoading={pending}>
          {verification?'Retry verification':identity?'Send email code':'Continue with email'}
        </Button>}
      </Form>
      {!verification&&!identity&&<GoogleButton role={role} action="register" disabled={pending} onBusy={busy}
        onVerified={account=>{
          setError('');setIdentity(account);
          setValues(old=>({...old,name:account.name||old.name,email:account.email}));
          focusTitle();
        }}/>}
      {!verification&&<AccountPolicies/>}
      <div className="signup-actions">
        {(verification||identity)?<Button variant="light" size="sm" isDisabled={pending} onPress={reset}>
          {verification?'Edit details or request a new code':'Use a different account'}
        </Button>:<>
          {!invited&&<Button type="button" variant="light" radius="md" className="signup-switch" aria-haspopup="dialog"
            isDisabled={pending} onPress={back}>Change account type</Button>}
          <Button type="button" variant="light" radius="md" className="signup-signin"
            isDisabled={pending} onPress={signIn}>Sign in</Button>
        </>}
      </div>
    </AccountPanel>
  </Card>;
}
