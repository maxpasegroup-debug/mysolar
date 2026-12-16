import {useEffect, useRef, useState} from 'react';
import {Button, Card, Checkbox, Form, Link} from '@heroui/react';
import {ArrowLeftRight, ArrowRight, LogIn} from 'lucide-react';
import {SignupBanner, signupLabel} from './signup-shell.jsx';
import {CompanyRegistration,RegistrationProgress} from './company-registration.jsx';
import {AuthInput} from './auth-input.jsx';
import {GoogleButton} from './google-access.jsx';

function Policies({role}){
  const policies=window.LegalConsent.documents(role);
  if(!policies.length||policies.some(item=>item.status!=='reviewed')){
    return <p className="signup-note">Our policies are under review. <Link href="/legal" target="_blank" rel="noopener">Read the draft policies</Link></p>;
  }
  return <div className="signup-policies">
    <Checkbox name="legalAgree" isRequired size="sm">I agree to the following policies</Checkbox>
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
    setError('');setIdentity(null);setVerification(null);focusTitle();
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
        focusTitle();
      }else if(owner&&result.created&&result.signedIn&&!window.Account.session.privateDemo){
        setVerification(null);setIdentity(null);setCompany(true);
      }else navigate(result.next);
    }catch(err){setError(err.message);}
    finally{busy(false);}
  }
  if(company)return <CompanyRegistration saved={saved} navigate={navigate} setBusy={setBusy}/>;
  return <Card shadow="none" className="signup-card" data-business-registration={owner||undefined}>
    <SignupBanner close={close} pending={pending}/>
    <div className="signup-body">
      {owner&&<RegistrationProgress index={verification?1:0}/>}
      <div className="signup-heading">
        <span>{signupLabel(role,invited)}</span>
        <h1 id="ob-title" ref={heading} tabIndex={-1}>{verification?'Check your email':identity?'Finish your profile':'Create your account'}</h1>
        {verification&&<p>Enter the code sent to <strong>{verification.email}</strong>. It expires in 15 minutes. Check your spam folder too.</p>}
        {invited&&!verification&&<p>Use the email address on your invitation.</p>}
      </div>
      {!verification&&!identity&&<GoogleButton role={role} action="register" disabled={pending} onBusy={busy}
        onVerified={account=>{
          setError('');setIdentity(account);
          setValues(old=>({...old,name:account.name||old.name,email:account.email}));
          focusTitle();
        }}/>}
      <Form key={verification?'verify':identity?'google':'email'} data-onboarding-form="" className="business-signin-form signup-fields"
        validationBehavior="native" onSubmit={submit}>
        {verification?
          <AuthInput label="Email verification code" name="otp" isRequired autoComplete="one-time-code" inputMode="numeric"
            minLength={6} maxLength={6} pattern="[0-9]{6}" placeholder="6 digits" errorMessage="Enter the six digits from your email."/>:
          <>
            <AuthInput label="Full name" name="name" {...bind('name')} isRequired autoComplete="name" maxLength={100}
              placeholder="Your full name" validate={text=>text.trim()?true:'Enter your name.'}/>
            {business&&!invited&&<AuthInput label="Company name" name="companyName" {...bind('companyName')} isRequired
              autoComplete="organization" maxLength={100} placeholder="Your business name" validate={text=>text.trim()?true:'Enter your company name.'}/>}
            <AuthInput label="Email address" type="email" name="email" {...bind('email')} isRequired isReadOnly={Boolean(identity)}
              autoComplete="email" maxLength={254} placeholder="you@example.com" errorMessage="Enter a valid email address."/>
            {!identity&&<AuthInput label="Password" name="password" type="password" isRequired
              autoComplete="new-password" placeholder="Create a password"/>}
            {!business&&!invited&&<AuthInput label="Referral code (optional)" name="referralCode" {...bind('referralCode')}
              maxLength={20} autoComplete="off" placeholder="Enter a code if you have one"/>}
          </>}
        {verification&&<Policies role={role}/>}
        {error&&<p role="alert" className="signup-error">{error}</p>}
        <Button type="submit" radius="md" fullWidth className="business-signin-submit" isLoading={pending}
          endContent={!pending&&<ArrowRight size={18} aria-hidden="true"/>}>
          {verification?(owner?'Verify and continue':'Verify and create account'):identity?'Send email code':'Continue with email'}
        </Button>
      </Form>
      <div className="signup-actions">
        {(verification||identity)?<Button variant="light" size="sm" isDisabled={pending} onPress={reset}>
          {verification?'Edit details or request a new code':'Use a different account'}
        </Button>:<>
          {!invited&&<Button type="button" variant="flat" radius="md" className="signup-switch"
            startContent={<ArrowLeftRight size={17} aria-hidden="true"/>} aria-haspopup="dialog"
            isDisabled={pending} onPress={back}>Change account type</Button>}
          <Button type="button" variant="flat" radius="md" className="signup-signin"
            startContent={<LogIn size={17} aria-hidden="true"/>}
            isDisabled={pending} onPress={signIn}>Sign in</Button>
        </>}
      </div>
    </div>
  </Card>;
}
