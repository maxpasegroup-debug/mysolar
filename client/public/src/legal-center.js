/* Public legal centre; all private reads/writes use the current server session. */
window.LegalConsent=(()=>{
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const relevant=(docs,type)=>docs.filter(d=>['terms','privacy','refunds',...(type==='business'?['distributor']:[])].includes(d.key));
 function fields(type){const docs=relevant(window.Account?.session?.legal?.documents||[],type);if(!docs.length||docs.some(d=>d.status!=='reviewed'))return '<p class="fine-print">Policies are drafts pending professional review. <a href="/legal" target="_blank" rel="noopener">Read policies and privacy information</a>. No approved agreement is recorded from this draft notice.</p>';return '<label class="checkbox-label"><input name="legalAgree" type="checkbox" required>I agree to '+docs.map(d=>'<a target="_blank" rel="noopener" href="'+escape(d.path)+'?digest='+escape(d.digest)+'">'+escape(d.title)+'</a>').join(', ')+'.</label><p class="fine-print">Marketing email is optional and managed separately in the Legal & privacy centre.</p>';}
 function payload(data,type){const docs=relevant(window.Account?.session?.legal?.documents||[],type);if(!docs.length||docs.some(d=>d.status!=='reviewed'))return undefined;if(!data.legalAgree)throw new Error('Review and agree to the current policies before creating your account.');return docs.map(({key,digest})=>({key,digest}));}
 return {fields,payload,relevant,documents:type=>relevant(window.Account?.session?.legal?.documents||[],type)};
})();
