import {SiteLogo} from '../site-logo.jsx';
import {Button, Link, Skeleton} from '@heroui/react';
import {X} from 'lucide-react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

export function AccountPanel({close,closeLabel='Close',pending=false,login=false,children}){
  return <div className="account-panel">
    <div className="signup-banner">
      <span className="solar-photo-brand"><SiteLogo/></span>
      {close&&<Button type="button" variant="flat" radius="full" size="sm" isIconOnly aria-label={closeLabel}
        className="account-close" data-signin-close={login||undefined} isDisabled={pending} onPress={close}>
        <X size={18} aria-hidden="true"/>
      </Button>}
    </div>
    <div className={login?'solar-login-fields':'signup-body'}>{children}</div>
  </div>;
}

export function AccountPolicies(){
  return <div className="account-policy-links">
    <Link href="/terms" target="_blank" rel="noopener">Terms of Service</Link>
    <span aria-hidden="true">·</span>
    <Link href="/privacy" target="_blank" rel="noopener">Privacy Policy</Link>
  </div>;
}

export function signupLabel(role,invited){
  return invited?'Team invitation':role==='business'?'Business account':'Customer account';
}

// Available before the workspace bundle and its Tailwind utilities arrive.
export function mountSignupLoading(host,{role,invited,saved,close}){
  const owner=role==='business'&&!invited;
  const root=createRoot(host);
  flushSync(()=>root.render(
    <div className="signup-loading account-scene" data-business-registration={owner||undefined}>
      <AccountPanel close={close}>
        <div className="signup-heading">
          <h1 id="ob-title">{saved?'Company registration':'Create account'}</h1>
          <span>{signupLabel(role,invited)}</span>
        </div>
        {owner&&<Skeleton aria-hidden="true" className="signup-preview progress-preview"/>}
        <span className="sr-only" role="status">Preparing the registration form…</span>
        <div className="signup-preview-fields" aria-hidden="true">
          {Array.from({length:invited?3:4},(_,index)=>
            <div key={index}>
              <Skeleton className="signup-preview label-preview"/>
              <Skeleton className="signup-preview"/>
              {index===(owner?3:2)&&<Skeleton className="signup-preview hint-preview"/>}
            </div>
          )}
          <Skeleton className="signup-preview submit-preview"/>
          <div className="signup-preview-actions">
            {!invited&&<Skeleton className="signup-preview"/>}
            <Skeleton className="signup-preview"/>
          </div>
        </div>
      </AccountPanel>
    </div>
  ));
  return ()=>root.unmount();
}
