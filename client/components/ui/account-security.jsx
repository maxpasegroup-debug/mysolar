'use client';

import {useState} from 'react';
import {Button, Card, Chip, Form, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader} from '@heroui/react';
import {ArrowRight, ArrowUpRight, Check, CircleAlert, CircleCheck, KeyRound, LayoutDashboard,
  LockKeyhole, Mail, ShieldCheck, ShieldOff, Smartphone, X} from 'lucide-react';
import {AuthInput} from './auth-input.jsx';

const actions = {
  'mfa/setup': {
    title:'Set up two-step verification', icon:Smartphone, submit:'Continue',
    detail:'Have an authenticator app ready. Enter your current password to get your setup key.'
  },
  'mfa/confirm': {
    title:'Connect your authenticator', icon:ShieldCheck, submit:'Enable two-step verification',
    detail:'Enter the six-digit code from your authenticator app.'
  },
  'mfa/step-up': {
    title:'Confirm your identity', icon:ShieldCheck, submit:'Confirm code',
    detail:'Use a fresh authenticator code or one of your recovery codes to confirm access for 15 minutes.'
  },
  'mfa/disable': {
    title:'Turn off two-step verification?', icon:ShieldOff, submit:'Turn off and sign out',
    detail:'This removes the extra sign-in step and signs you out on all devices.'
  },
  'password/change': {
    title:'Change password', icon:KeyRound, submit:'Change password and sign out',
    detail:'Changing your password signs you out on all devices.'
  },
  recovery: {
    title:'Save your recovery codes', icon:KeyRound, submit:'I’ve saved my codes',
    detail:'Two-step verification is on. Store these single-use codes privately. You can use one if you lose access to your authenticator.'
  }
};

function Status({active,children}) {
  return <Chip classNames={{base:'security-status',content:'security-status-text'}} data-active={active}
    startContent={active ? <Check size={14} strokeWidth={2.5} aria-hidden="true"/> : <span className="security-dot"/>}>
    {children}
  </Chip>;
}

function Illustration({phone=false}) {
  return <div className="security-art" data-phone={phone} aria-hidden="true">
    <div className="security-illustration">
      {phone ? <>
        <div className="security-phone"><LockKeyhole size={20} strokeWidth={2}/><span/></div>
        <div className="security-shield"><ShieldCheck size={55} strokeWidth={1.6}/></div>
      </> : <>
        <div className="security-lock"><i/><span/></div>
        <div className="security-pass"><KeyRound size={16} strokeWidth={2.2}/><span/></div>
      </>}
    </div>
  </div>;
}

function ErrorNotice({children}) {
  return children ? <p className="security-error" role="alert"><CircleAlert size={17} aria-hidden="true"/>{children}</p> : null;
}

function SecurityDialog({initial,enabled,onEnable,onClose}) {
  const [step,setStep] = useState(initial);
  const [secret,setSecret] = useState('');
  const [codes,setCodes] = useState([]);
  const [error,setError] = useState('');
  const [pending,setPending] = useState(false);
  const {title,icon:Icon,submit,detail} = actions[step];
  const password = step==='password/change';
  const recovery = step==='recovery';
  const canDismiss = !pending && !recovery;

  async function send(event) {
    event.preventDefault();
    if (pending || recovery) return;
    const form=event.currentTarget;
    setPending(true);
    setError('');
    try {
      const result=await window.AccountSecurity.submit(step,Object.fromEntries(new FormData(form)));
      if (!form.isConnected) return;
      if (result.secret) {
        setSecret(result.secret);
        setStep('mfa/confirm');
      } else if (result.recoveryCodes) {
        setSecret('');
        setCodes(result.recoveryCodes);
        onEnable(result.recoveryCodes.length);
        setStep('recovery');
      } else onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  return <Modal isOpen onClose={onClose} hideCloseButton placement="center" scrollBehavior="inside"
    isDismissable={canDismiss} isKeyboardDismissDisabled={!canDismiss}
    classNames={{base:'security-dialog',backdrop:'security-backdrop',wrapper:'security-overlay'}}>
    <ModalContent>
      <ModalHeader className="security-dialog-head">
        <span className="security-symbol"><Icon size={21} aria-hidden="true"/></span>
        <span>{title}</span>
        {!recovery && <Button isIconOnly radius="full" type="button" variant="light" aria-label="Close"
          isDisabled={pending} onPress={onClose} className="security-close"><X size={19} aria-hidden="true"/></Button>}
      </ModalHeader>
      <ModalBody className="security-dialog-body">
        <p>{detail}</p>
        {recovery ? <div className="security-codes" dir="ltr" aria-label="Single-use recovery codes">
          {codes.map((code,i)=><code key={i}>{code}</code>)}
        </div> : <Form key={step} id="security-action" data-security={step} validationBehavior="native"
          className="security-fields" onSubmit={send}>
          {step==='mfa/confirm' && secret && <div className="security-key">
            <p>Add this setup key to your authenticator app within 10 minutes.</p>
            <code dir="ltr">{secret}</code>
          </div>}
          {(step==='mfa/setup' || step==='mfa/disable' || password) &&
            <AuthInput label="Current password" type="password" name={password?'currentPassword':'password'}
              autoComplete="current-password" maxLength={128} isRequired autoFocus/>}
          {password && <AuthInput label="New password" type="password" name="password" autoComplete="new-password" isRequired/>}
          {step==='mfa/confirm' ? <AuthInput label="Authenticator code" name="code" autoComplete="one-time-code"
            inputMode="numeric" pattern="[0-9]{6}" maxLength={6} errorMessage="Enter a six-digit code." isRequired autoFocus/>
          : (step==='mfa/disable' || step==='mfa/step-up' || (password && enabled)) &&
            <AuthInput label="Authenticator or recovery code" name="code" autoComplete="one-time-code"
              maxLength={128} isRequired autoFocus={step==='mfa/step-up'}/>}
          {step==='mfa/setup' && <Button type="button" variant="light" className="security-switch"
            isDisabled={pending} onPress={()=>{setError('');setStep('mfa/confirm');}}>I already have a setup key</Button>}
          <ErrorNotice>{error}</ErrorNotice>
        </Form>}
      </ModalBody>
      <ModalFooter className="security-dialog-actions">
        {!recovery && <Button type="button" radius="full" className="security-button" isDisabled={pending} onPress={onClose}>Cancel</Button>}
        {recovery ? <Button type="button" radius="full" className="security-button security-primary" onPress={onClose}>{submit}</Button>
        : <Button type="submit" form="security-action" radius="full" className="security-button security-primary"
          isLoading={pending} data-danger={step==='mfa/disable'}>{submit}</Button>}
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

export function AccountSecurityScreen({status,message,pressEvents}) {
  const [dialog,setDialog] = useState(null);
  const [enabled,setEnabled] = useState(status.mfaEnabled);
  const [remaining,setRemaining] = useState(status.recoveryCodesRemaining);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');

  async function verifyEmail() {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await window.AccountSecurity.submit(status.confirmEmail?'verification/confirm':'verification/request',{});
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <div className="account-security">
    <header className="security-heading">
      <div><h1>Account security</h1><p>Manage how you sign in to MY SOLAR.</p></div>
      {status.emailVerified && <Button {...pressEvents} as="a" href="#/account/preview" radius="full" className="security-button security-preview"
        startContent={<LayoutDashboard size={16} aria-hidden="true"/>} endContent={<ArrowUpRight size={15} aria-hidden="true"/>}>
        Dashboard preview
      </Button>}
    </header>
    {message && <p role="status" className="security-message"><CircleCheck size={18} aria-hidden="true"/>{message}</p>}
    <Card as="section" className="security-card security-email" shadow="none" aria-labelledby="security-email-title">
      <span className="security-symbol"><Mail size={22} aria-hidden="true"/></span>
      <div className="security-address"><h2 id="security-email-title">Email address</h2><bdi>{status.email}</bdi></div>
      <Status active={status.emailVerified}>{status.emailVerified?'Verified':'Not verified'}</Status>
      {!status.emailVerified && (status.confirmEmail || status.mailAvailable ?
        <Button type="button" radius="full" className="security-button security-primary" isLoading={busy} onPress={verifyEmail}>
          {status.confirmEmail?'Confirm email':'Send verification email'}
        </Button> : <p>Email verification delivery is unavailable.</p>)}
      <ErrorNotice>{error}</ErrorNotice>
    </Card>
    <div className="security-options">
      <Card as="section" shadow="none" className="security-card security-option" aria-labelledby="security-mfa-title">
        <Illustration phone/>
        <div className="security-option-copy">
          <div className="security-title">
            <h2 id="security-mfa-title">Two-step verification</h2>
            <Status active={enabled}>{enabled?'On':'Off'}</Status>
          </div>
          <p>{enabled ? `Your authenticator is connected. You have ${remaining} recovery ${remaining===1?'code':'codes'} left.`
            : status.mfaAvailable ? 'Use a code from your authenticator app alongside your password when you sign in.'
            : 'Two-step verification is unavailable for this account.'}</p>
        </div>
        {(enabled || status.mfaAvailable) && <div className="security-actions">
          <Button type="button" radius="full" className="security-button security-primary" isDisabled={busy}
            onPress={()=>setDialog(enabled?'mfa/step-up':'mfa/setup')} endContent={<ArrowRight size={17} aria-hidden="true"/>}>
            {enabled?'Confirm code':'Set up authenticator'}
          </Button>
          {enabled && <Button type="button" radius="full" variant="light" className="security-button"
            isDisabled={busy} onPress={()=>setDialog('mfa/disable')}>Turn off</Button>}
        </div>}
      </Card>
      <Card as="section" shadow="none" className="security-card security-option" aria-labelledby="security-password-title">
        <Illustration/>
        <div className="security-option-copy">
          <h2 id="security-password-title">Password</h2>
          <p>Choose a new password for your account. You’ll sign out on all devices when you save it.</p>
        </div>
        <div className="security-actions">
          <Button type="button" radius="full" className="security-button security-primary" isDisabled={busy}
            onPress={()=>setDialog('password/change')} endContent={<ArrowRight size={17} aria-hidden="true"/>}>Change password</Button>
        </div>
      </Card>
    </div>
    {dialog && <SecurityDialog initial={dialog} enabled={enabled} onClose={()=>setDialog(null)}
      onEnable={count=>{setEnabled(true);setRemaining(count);}}/>}
  </div>;
}
