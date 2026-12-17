/* Shared visual guide. No microphone, speech, model call or external artwork. */
window.SiaOrb=(()=>{
 const states=new Set(['idle','guiding','working','success','error']);
 const escape=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function markup({size='',state='guiding',label='Ummukulsu setup guide'}={}){return '<span class="sia-orb '+(['small','large'].includes(size)?'sia-orb-'+size:'')+'" data-sia-orb data-state="'+(states.has(state)?state:'idle')+'" role="img" aria-label="'+escape(label)+'"><span class="sia-orb-halo" aria-hidden="true"></span><span class="sia-orb-core" aria-hidden="true"></span></span>';}
 function setState(host,state){host?.querySelectorAll('[data-sia-orb]').forEach(orb=>{orb.dataset.state=states.has(state)?state:'idle';});}
 let paused = false;
 const listeners = new Set();
 const nativeButton = 'button[data-sia-native]';
 const isPaused = () => paused;
 const motionLabel = () => paused ? 'Resume Ummukulsu animation' : 'Pause Ummukulsu animation';
 function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 }
 function control() {
  return '<button type="button" class="sia-motion-button btn small secondary" data-sia-motion data-sia-native aria-pressed="' + paused + '">' + motionLabel() + '</button>';
 }
 function toggle() {
  paused = !paused;
  document.documentElement.dataset.siaMotion = paused ? 'paused' : 'on';
  for (const button of document.querySelectorAll(nativeButton)) {
   button.setAttribute('aria-pressed', String(paused));
   button.textContent = motionLabel();
  }
  for (const listener of listeners) listener();
 }
 document.addEventListener('click', event => {
  if (event.target.closest(nativeButton)) toggle();
 });
 return {markup, setState, control, isPaused, motionLabel, subscribe, toggle};
})();
