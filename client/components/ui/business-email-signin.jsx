import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Button, Form, Select, SelectItem} from '@heroui/react';
import {ArrowRight} from 'lucide-react';
import {EmailCodeInput} from './email-code-input.jsx';
import {AuthInput, AccountField} from './auth-input.jsx';

import {GoogleLogin} from './google-access.jsx';

const fieldProps = {labelPlacement: 'outside-top', variant: 'flat', radius: 'md'};
export function BusinessEmailSignIn({source, pressEvents}) {
  const {email, password, accountType, purpose} = source.elements;
  const isAdmin = purpose?.value === 'platform';
  const [address, setAddress] = useState('');
  const [confirmedAddress, setConfirmedAddress] = useState(null);
  const correctionButton = useRef(null);
  const fields = useRef(null);
  const [verify, setVerify] = useState(false);
  const code = useRef(null);
  const passwordInput = useRef(null);
  const returning = useRef(false);
  const feedback = useRef(null);

  useEffect(() => {
    const form = fields.current.closest('form');
    const showVerification = () => setVerify(true);
    form.addEventListener('business-login-verification', showVerification);
    return () => form.removeEventListener('business-login-verification', showVerification);
  }, []);

  useLayoutEffect(() => {
    if (verify) code.current.focus();
    else if (returning.current) {
      returning.current = false;
      passwordInput.current.focus();
    }
  }, [verify]);

  function backToSignIn() {
    const input = passwordInput.current;
    input.setRangeText('', 0, input.value.length, 'start');
    input.dispatchEvent(new Event('input', {bubbles:true}));
    feedback.current.textContent = '';
    returning.current = true;
    setVerify(false);
  }

  const needsSpellingCheck = value => isAdmin && /^[^@\s]+@gamail\.com$/i.test(value) && value !== confirmedAddress;

  function checkEmail(event) {
    const value = event.currentTarget.elements.email.value;
    if (!needsSpellingCheck(value)) return;
    event.preventDefault();
    event.stopPropagation();
    setAddress(value);
    correctionButton.current?.focus();
  }

  return <>
    {!verify && <GoogleLogin role={accountType?.value||purpose.value}/>}
    <Form id={source.id} className="account-form business-signin-form"
    data-business-email-form="" validationBehavior="native" onSubmitCapture={isAdmin ? checkEmail : undefined}>
    <div ref={fields} className="business-signin-credentials" hidden={verify}>
      <AuthInput type="email" name={email.name} label={email.closest('label').textContent.trim()}
        autoComplete={email.autocomplete} maxLength={email.maxLength} isRequired={email.required}
        {...(isAdmin && {value: address, onValueChange: value => {
          setAddress(value);
          setConfirmedAddress(null);
        }})}
        errorMessage={({validationDetails}) =>
          validationDetails.valueMissing ? 'Enter your email address.' : 'Enter a valid email address.'}/>
      {needsSpellingCheck(address) && <div>
        <p className="auth-field-hint" role="status">Did you mean gmail.com?</p>
        <Button ref={correctionButton} type="button" size="sm" variant="flat" onPress={() => {
          setAddress(address.replace(/@gamail\.com$/i, '@gmail.com'));
          passwordInput.current?.focus();
        }}>Use gmail.com</Button>
        <Button type="button" size="sm" variant="light" onPress={() => {
          setConfirmedAddress(address);
          passwordInput.current?.focus();
        }}>Keep gamail.com</Button>
      </div>}
      <AuthInput ref={passwordInput} type="password" name={password.name}
        label={password.closest('label').textContent.trim()} autoComplete={password.autocomplete}
        maxLength={password.maxLength} isRequired={password.required}
        errorMessage="Enter your password."/>
      <input type="hidden" name={(accountType||purpose).name} value={(accountType||purpose).value}/>
    </div>
    {verify && <div className="business-signin-verification" data-login-verification="">
      <AuthInput ref={code} name="code" label="Authenticator or recovery code" autoComplete="one-time-code"
        isRequired maxLength={32} errorMessage="Enter your authenticator or recovery code."/>
      <Button type="button" size="sm" variant="light" className="business-signin-back" onPress={backToSignIn}>
        Back to sign in
      </Button>
    </div>}
    <p ref={feedback} id="account-feedback" className="account-feedback" role="status" aria-live="polite">
      {source.querySelector('#account-feedback').textContent}
    </p>
    <Button type="submit" {...pressEvents} radius="md" className="business-signin-submit"
      endContent={<ArrowRight aria-hidden="true" size={17}/>}>
      {verify ? 'Verify and sign in' : source.querySelector('[type=submit]').textContent.trim()}
    </Button>
  </Form></>;
}

export function PasswordResetForm({source,pressEvents}){
  const {accountType,otp}=source.elements;
  const [host,setHost]=useState(null);
  const [checking,setChecking]=useState(false);
  const [verified,setVerified]=useState(false);
  const [error,setError]=useState('');
  async function verify(code,field){
    setChecking(true);
    setError('');
    try{
      const result=await window.Account.verifyPasswordCode(code);
      if(!field.isConnected || field.value!==code)return;
      setVerified(result.verified===true);
      if(result.verified && document.activeElement===field)field.form.elements.password.focus();
    }catch(err){
      setError(err.message);
    }finally{
      setChecking(false);
    }
  }
  return <Form id={source.id} className="account-form business-signin-form" validationBehavior="native">
    <div ref={setHost} className="business-signin-credentials">
      {otp&&<EmailCodeInput name={otp.name} pending={checking} verified={verified}
        onEdit={()=>{setVerified(false);setError('');}} onComplete={verify}/>}
      {error&&<p role="alert" className="business-signin-error">{error}</p>}
      {Array.from(source.querySelectorAll('label input'),input=>
        input.name!=='otp'&&<AccountField key={input.name} source={input}/>)}
      {accountType?.type==='hidden'?<input type="hidden" name="accountType" value={accountType.value}/>:
        accountType&&<Select {...fieldProps} label="Account type" name="accountType" disallowEmptySelection
          defaultSelectedKeys={[accountType.value]} classNames={{label:'business-signin-label',trigger:'business-signin-control',value:'business-signin-value'}}
          popoverProps={{portalContainer:host?.closest('dialog')??undefined,classNames:{content:'business-signin-options'}}}>
          {Array.from(accountType.options,option=><SelectItem key={option.value}>{option.textContent}</SelectItem>)}
        </Select>}
    </div>
    <p id="account-feedback" className="account-feedback" role="status">{source.querySelector('#account-feedback').textContent}</p>
    <Button type="submit" isDisabled={Boolean(otp)&&!verified} className="business-signin-submit" {...pressEvents}>
      {source.querySelector('[type=submit]').textContent.trim()}
    </Button>
  </Form>;
}
