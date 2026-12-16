/* Signup stays in the current workspace. Existing register bookmarks open it over Home. */
window.BusinessOnboarding=(()=>{
 const routeLocation=globalThis.SolarNavigation || globalThis.location;
 let autoHash='';
 function open(focus){if(Account.user){Account.navigate(Account.home);return;}Onboarding.open('distributor',focus);}
 function signup(params,trigger){
  Onboarding.open(params.get('journey')==='distributor'?'distributor':'customer',trigger,params.get('ref'));
 }
 function mount(registerParams){
  if(Account.session.loading||Account.session.error||Account.user||Onboarding.isOpen())return;
  if(registerParams){signup(registerParams);return;}
  if(routeLocation.hash.split('?')[0]==='#/distributor/onboarding'&&autoHash!==routeLocation.hash){
   autoHash=routeLocation.hash;
   open();
  }
 }
 // Catch HeroUI links before native fragment navigation or the Next router runs.
 // The Get Started drawer handles its own choices and focus restoration.
 document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const trigger=event.target.closest?.('a[href^="#/register"]:not([data-onboarding])');
  if(!trigger||trigger.hash.split('?')[0]!=='#/register'||!document.getElementById('onboarding-dialog'))return;
  event.preventDefault();
  signup(new URLSearchParams(trigger.hash.split('?')[1]),trigger);
 },{capture:true});
 window.addEventListener('hashchange',()=>{autoHash='';});
 return {open,mount,close:()=>{},sessionChanged:()=>{},isOpen:()=>false};
})();
