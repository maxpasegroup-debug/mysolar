// Shared entry for the public journey drawer, invitations and direct register links.
const Onboarding=(()=>{
 const markup=()=>'<dialog id="onboarding-dialog" class="solar-signup" aria-labelledby="ob-title"></dialog>';
 let dialog,unmount,focusTarget,chooseAudience,busy=false,revision=0;
 function close(after){
  if(busy)return;
  revision++;
  dialog?.close();
  unmount?.();unmount=null;
  document.body.classList.remove('ob-modal-open');
  if(after)after();
  else focusTarget?.focus?.({preventScroll:true});
 }
 function cleanup(){
  busy=false;focusTarget=null;close();dialog=null;
 }
 function mount(options={}){
  cleanup();
  dialog=document.getElementById('onboarding-dialog');
  chooseAudience=options.chooseAudience;
  if(dialog)dialog.oncancel=event=>{
   event.preventDefault();
   const save=dialog.querySelector('[data-company-close]');
   if(save)save.click();else close();
  };
 }
 async function open(mode,trigger,referral,saved){
  if(!dialog||busy||dialog.open)return;
  if(Account.user&&!saved){Account.navigate(Account.home);return;}
  const current=++revision;
  focusTarget=trigger||document.activeElement;
  const host=dialog;
  let styles,dispose;
  unmount=()=>{
   dispose?.();
   styles?.remove();
   host.removeAttribute('aria-busy');
   host.replaceChildren();
  };
  try{
   const invited=Organization.hasInvitation();
   const role=invited?Organization.registrationAccountType():mode==='distributor'?'business':'customer';
   const props={role,invited,saved,close:()=>close()};
   let screens=heroStyles?.media==='all'&&heroScreens;
   if(!screens){
    host.setAttribute('aria-busy','true');
    if(window.mountSolarSignupLoading)dispose=window.mountSolarSignupLoading(host,props);
    else host.innerHTML=Account.loading('panel',1,'Preparing the registration form…');
   }
   host.showModal();
   document.body.classList.add('ob-modal-open');
   if(!screens){
    styles=document.createElement('link');
    styles.rel='stylesheet';styles.href='/dist/ui/screens.css';
    const ready=new Promise((resolve,reject)=>{styles.onload=resolve;styles.onerror=reject;});
    document.head.append(styles);
    [screens]=await Promise.all([loadWorkspaceScreens(),ready]);
    if(current!==revision)return;
    dispose?.();dispose=null;
    host.removeAttribute('aria-busy');
   }
   const query=new URLSearchParams((globalThis.SolarNavigation||location).hash.split('?')[1]||location.search);
   dispose=screens.mountSignup(host,{
    ...props,referral:referral||query.get('ref')||'',
    register:role==='business'?Account.registerDistributor:Account.registerCustomer,
    setBusy:value=>{busy=value;},
    back:()=>close(chooseAudience),
    signIn:()=>{
     const login=document.querySelector('#signin-dialog[open] .auth-login[data-audience]');
     if(login?.dataset.audience===role){
      close(()=>login.querySelector('[name=email]')?.focus({preventScroll:true}));
     }else close(()=>Account.navigate(role==='business'?'/distributor/login':'/customer/login'));
    },
    navigate:path=>{busy=false;close(()=>Account.navigate(path));}
   });
   host.scrollTop=0;
  }catch{
   if(current!==revision)return;
   close();
   alert('Unable to load the account form. Check your connection and try again.');
  }
 }
 function sessionChanged(previous,next){
  if(dialog?.open&&!busy&&previous.user?.id!==next.user?.id)cleanup();
 }
 return {markup,mount,open,resume:data=>open('distributor',null,null,data),cleanup,sessionChanged,isOpen:()=>Boolean(dialog?.open)};
})();
