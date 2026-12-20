/* Secrets are displayed once in this authenticated page; never saved to browser storage. */
window.AccountSecurity=(()=>{
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
 let verification='';const e=v=>escapeHTML(v??'');
 function capture(){
  if(!routeLocation.hash.startsWith('#/account-security')){verification='';return;}
  const query=new URLSearchParams(routeLocation.hash.split('?')[1]);
  if(query.has('verification'))verification=query.get('verification');
  if(query.has('verification'))history.replaceState(history.state,'',location.pathname+'#/account-security');
 }
 capture();window.addEventListener('hashchange',capture);
 const field=(label,name,type='password',required=true)=>Account.field(label,name,type,'',(required?'required ':'')+'autocomplete="off" maxlength="128"');
 const credential=(_d,name)=>field('Current password',name);
 const form=(action,body,label)=>`<form class="security-form" data-security="${action}">${body}<p role="status" class="org-feedback"></p><button class="btn primary" type="submit">${label}</button></form>`;
 // Preserve the original forms if the enhanced workspace bundle cannot load.
 function page(){
  return Account.resource('/account-security','/auth/security',data=>{
   const view={...data,confirmEmail:Boolean(verification)};
   return `<div data-account-security="${e(JSON.stringify(view))}">${fallback(data)}</div>`;
  });
 }
 function fallback(d){return `${heading('YOUR ACCOUNT','Account security','Keep your sign-in details and recovery codes private.',d.emailVerified?link('/account/preview','Dashboard preview','btn secondary'):'')}${Account.feedback()}<section class="panel settings-panel"><h2>Email verification</h2><p>${e(d.email)} · ${d.emailVerified?'Verified':'Not verified'}</p>${d.emailVerified?'':verification?form('verification/confirm','<p>Confirm the verification link for this signed-in account.</p>','Confirm email'):d.mailAvailable?form('verification/request','','Send verification email'):'<p>Email verification delivery is not configured.</p>'}</section><section class="panel settings-panel"><h2>Two-step verification</h2><p>${d.mfaEnabled?'Enabled · '+d.recoveryCodesRemaining+' recovery codes remaining':'Not enabled. Use an authenticator app.'}</p><div id="security-sensitive" aria-live="polite"></div>${d.mfaEnabled?form('mfa/step-up',field('Authenticator or recovery code','code','text'),'Confirm fresh code')+form('mfa/disable',credential(d,'password')+field('Authenticator or recovery code','code','text'),'Disable and sign out'):!d.mfaAvailable?'<p>Two-step verification encryption is not configured.</p>':form('mfa/setup',credential(d,'password'),'Prepare authenticator')+form('mfa/confirm',field('Authenticator code after setup','code','text'),'Enable two-step verification')}</section><section class="panel settings-panel"><h2>Change password</h2>${form('password/change',credential(d,'currentPassword')+Account.field('New password','password','password','','required autocomplete="new-password" minlength="6" maxlength="100"')+field('Authenticator or recovery code · if enabled','code','text',false),'Change password and sign out')}</section>`;}
 async function submit(action,body){
  if(action==='verification/confirm')body.token=verification;
  const result=await Account.api('/auth/'+action,'POST',body);
  if(result.recoveryCodes)Account.invalidate();
  if(result.secret||result.recoveryCodes)return result;
  if(action==='verification/confirm')verification='';
  const signOut=action==='password/change'||action==='mfa/disable';
  const login=Account.businessAccount?'/distributor/login':'/customer/login';
  Account.setMessage(action==='verification/request'?'Verification requested. Check your inbox for a link.':result.message);
  await Account.refresh({deferRender:signOut});
  if(signOut)Account.navigate(login);
  return result;
 }
 document.addEventListener('submit',event=>{
  const f=event.target;
  if(!f.matches('.security-form'))return;
  event.preventDefault();
  void Account.run(async()=>{
   try{
    const result=await submit(f.dataset.security,Object.fromEntries(new FormData(f)));
    f.reset();
    if(!f.isConnected || !(result.secret||result.recoveryCodes))return;
    const target=document.getElementById('security-sensitive');
    target.innerHTML=`<p>${e(result.message)}</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${e(result.secret||result.recoveryCodes.join('\n'))}</pre><p>Store privately. Leaving this page removes this display.</p>`;
   }catch(error){f.querySelector('[role=status]').textContent=error.message;throw error;}
  },f);
 });
 return {page,submit};
})();
