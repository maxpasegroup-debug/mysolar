import {SiteLogo} from '../site-logo.jsx';
import {Button, Skeleton} from '@heroui/react';
import {X} from 'lucide-react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';

export function SignupBanner({close,pending=false}){
  return <div className="signup-banner">
    <SiteLogo/>
    <Button type="button" variant="flat" radius="full" size="sm" isIconOnly aria-label="Close" isDisabled={pending} onPress={close}>
      <X size={19} aria-hidden="true"/>
    </Button>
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
    <div className="signup-loading" data-business-registration={owner||undefined}>
      <SignupBanner close={close}/>
      <div className="signup-body">
        {owner&&<Skeleton aria-hidden="true" className="signup-preview progress-preview"/>}
        <div className="signup-heading">
          <span>{signupLabel(role,invited)}</span>
          <h1 id="ob-title">{saved?'Company registration':'Create your account'}</h1>
        </div>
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
      </div>
    </div>
  ));
  return ()=>root.unmount();
}
