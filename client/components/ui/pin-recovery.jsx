'use client';

import {useEffect, useRef, useState} from 'react';
import {Button, Form, Input, Link} from '@heroui/react';
import {CallingCodePicker} from './calling-code-picker.jsx';
import {useVerificationTiming, VerificationWait} from './verification-timing.jsx';

const fieldSlots = {base:'pin-code-field',label:'pin-code-label',inputWrapper:'solar-input-wrap',input:'solar-input'};

export function PinRecovery({session, signInPath}) {
  const [pending,setPending] = useState(null);
  const [request,setRequest] = useState(null);
  const [editing,setEditing] = useState(false);
  const [error,setError] = useState('');
  const [needsFactor,setNeedsFactor] = useState(false);
  const busy = useRef(false);
  const codeField = useRef(null);
  const factorField = useRef(null);
  const {defer,sendWait,checkWait} = useVerificationTiming();
  const enteringCode = Boolean(request) && !editing;
  useEffect(() => { if (enteringCode) codeField.current?.focus(); },[request,enteringCode]);
  useEffect(() => { if (needsFactor) factorField.current?.focus(); },[needsFactor]);

  async function send(contact) {
    if (busy.current || sendWait) return;
    busy.current = true;
    setPending('send');
    setError('');
    try {
      const result = await window.Account.api('/auth/pin/reset/request','POST',contact);
      defer('send',result.resendAfter);
      setRequest({challenge:result.challenge,message:result.message,contact});
      setNeedsFactor(false);
      setEditing(false);
    } catch (failure) {
      if (failure.retryAfter) defer('send',failure.retryAfter);
      else setError(failure.message);
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!enteringCode) {
      return send({mobile:data.get('mobile'),countryCode:data.get('countryCode')});
    }
    if (busy.current || checkWait) return;
    busy.current = true;
    setPending('confirm');
    setError('');
    try {
      const payload = {challenge:request.challenge,otp:data.get('otp'),pin:data.get('pin')};
      if (needsFactor) payload.code = data.get('code');
      const result = await window.Account.api('/auth/pin/reset/confirm','POST',payload);
      await window.MobileAuth.finishPinChange(result.message,signInPath);
    } catch (failure) {
      if (failure.retryAfter) defer('check',failure.retryAfter);
      else setError(failure.message);
      if (failure.code === 'MFA_REQUIRED') setNeedsFactor(true);
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  return <div data-pin-recovery="" aria-busy={Boolean(pending)}>
    <h1 id="signin-title">Reset your PIN</h1>
    <p id="signin-intro" className="auth-signin-intro">{enteringCode
      ? 'Enter the verification code and choose a new six-digit PIN.'
      : session.pinEmailAvailable ? 'We’ll send a code to the verified email linked to your mobile number.' : 'Contact support for help recovering your PIN.'}</p>
    {session.pinEmailAvailable && <Form className="pin-form pin-verification-form" key={enteringCode?'confirm':'request'}
      onSubmit={submit} validationBehavior="native">
      {enteringCode ? <>
        <p className="pin-verify-hint" role="status">{request.message}</p>
        <Input key={request.challenge} ref={codeField} label="Verification code" labelPlacement="outside" name="otp" type="text" inputMode="numeric"
          minLength={6} maxLength={6} pattern="[0-9]{6}" isRequired autoComplete="one-time-code" classNames={fieldSlots}/>
        <Input label="New six-digit PIN" labelPlacement="outside" name="pin" type="password" inputMode="numeric"
          minLength={6} maxLength={6} pattern="[0-9]{6}" isRequired autoComplete="new-password" classNames={fieldSlots}/>
        {needsFactor && <Input ref={factorField} label="Authenticator or recovery code" labelPlacement="outside"
          name="code" maxLength={32} autoComplete="one-time-code" isRequired classNames={fieldSlots}/>}
        <Button type="submit" className="pin-verify-primary" isLoading={pending==='confirm'} isDisabled={Boolean(pending) || checkWait>0}>Reset PIN</Button>
        <div className="pin-verification-actions">
          <Button type="button" variant="light" isLoading={pending==='send'} isDisabled={Boolean(pending) || sendWait>0}
            onPress={() => send(request.contact)}>Resend code</Button>
          <Button type="button" variant="light" isDisabled={Boolean(pending)} onPress={() => {
            setEditing(true);setError('');
          }}>{window.CustomerLocale.text('Change delivery details')}</Button>
        </div>
        <VerificationWait seconds={checkWait} checking/>
      </> : <>
        <div className="customer-credential">
          <label htmlFor="pin-recovery-mobile">Registered mobile number</label>
          <div className="customer-phone-row">
            <CallingCodePicker defaultValue={request?.contact.countryCode}/>
            <Input id="pin-recovery-mobile" aria-label="Registered mobile number" name="mobile" type="tel" inputMode="tel"
              defaultValue={request?.contact.mobile} autoComplete="tel-national" placeholder="Enter number" maxLength={18} isRequired classNames={fieldSlots}/>
          </div>
        </div>
        <Button type="submit" className="pin-verify-primary" isLoading={pending==='send'}
          isDisabled={Boolean(pending) || sendWait>0}>Send email code</Button>
        {request && <Button type="button" variant="light" isDisabled={Boolean(pending)} onPress={() => {
          setEditing(false);setError('');
        }}>Back to code</Button>}
      </>}
      <VerificationWait seconds={sendWait}/>
      {error && <p role="alert" className="pin-verify-alert">{error}</p>}
    </Form>}
    <div className="account-links">
      <Link href={'#'+signInPath}>Back to sign in</Link>
      <Link href="/support">Contact support</Link>
    </div>
  </div>;
}
