window.LoginDialog=(()=>{
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
 let signinDialog=null,signinController=null,signinFocus=null;
 function cleanupLogin(){
  const active=document.activeElement;
  signinFocus=signinDialog?.contains(active)?{route:signinDialog.dataset.route,name:active.name,index:[...signinDialog.querySelectorAll('input,button,a,select,textarea')].indexOf(active)}:null;
  signinController?.abort();signinController=null;
  if(signinDialog?.open)signinDialog.close();
  signinDialog?.remove();
  signinDialog=null;document.body.classList.remove('auth-modal-open');
 }
 function mountLogin(){
  const login=document.querySelector('#main > .auth-login');
  if(!login)return false;
  signinController=new AbortController();const {signal}=signinController;
  const dialog=document.createElement('dialog');signinDialog=dialog;dialog.dataset.route=routeLocation.hash;
  dialog.id='signin-dialog';dialog.className='auth-signin-dialog';dialog.setAttribute('aria-labelledby','signin-title');dialog.setAttribute('aria-describedby','signin-intro');
  login.before(dialog);dialog.append(login);
  if(!login.querySelector('[data-signin-close]'))login.insertAdjacentHTML('afterbegin',`<div class="auth-dialog-top"><span class="auth-dialog-brand">${PublicHeader.logo()}</span><button type="button" class="ob-close" data-signin-close aria-label="Close">${icon('close')}</button></div>`);
  function dismiss(){
   if([...dialog.querySelectorAll('button[type=submit]')].some(button=>button.disabled))return;
   Account.navigate('/');
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();},{signal});
  dialog.addEventListener('click',event=>{if(event.target.closest('[data-signin-close]'))dismiss();},{signal});
  document.body.classList.add('auth-modal-open','lp-active');document.getElementById('main')?.classList.add('lp-main');
  const saved=signinFocus?.route===routeLocation.hash?signinFocus:null;
  const controls=[...dialog.querySelectorAll('input,button,a,select,textarea')];
  const focus=(saved&&(controls.find(control=>saved.name&&control.name===saved.name)||controls[saved.index]))||dialog.querySelector('[name=email],[name=otp]');
  if(focus)focus.autofocus=true;
  dialog.showModal();
  focus?.focus({preventScroll:true});signinFocus=null;
  return true;
 }
 return {mountLogin,cleanupLogin};
})();
