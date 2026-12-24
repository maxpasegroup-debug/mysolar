/* Phase 5. All records and transitions use authenticated, scoped APIs. */
window.Purchase=(()=>{
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
 const e=value=>escapeHTML(value??''),A=()=>Account,params=()=>new URLSearchParams(routeLocation.hash.split('?')[1]||''),path=()=>routeLocation.hash.slice(1).split('?')[0];
 const tenant=()=>path().startsWith('/distributor/'),base=()=>tenant()?'/companies/current':'/customer',screen=()=>tenant()?'/distributor':'/customer';
 const units=['unit','panel','set','metre','kW','kWh','visit','project'];
 let translatedEnquiryFilters, quotationFilterDraft;
 let preview=null,selected=new Map(),lineCounter=0,discoveryView='list';const catalogueChoices=new Map();
 const field=(label,name,value='',extra='',type='text')=>A().field(label,name,type,value,extra);
 const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${e(value)}">`;
 const select=(label,name,choices,value='')=>`<label>${label}<select name="${name}">${choices.map(([key,title])=>`<option value="${e(key)}" ${key===value?'selected':''}>${e(title)}</option>`).join('')}</select></label>`;
 const area=(label,name,value='',required=false)=>`<label>${label}<textarea name="${name}" rows="3" maxlength="500" ${required?'required':''}>${e(value)}</textarea></label>`;
 const form=(id,content,label,extra='')=>`<form class="purchase-form" id="${id}" ${extra} data-company="${tenant()?e(A().activeCompany?.id):''}" data-user="${e(A().user?.id)}">${content}<p class="purchase-feedback" role="status" aria-live="polite"></p>${label?`<button type="submit" class="btn primary">${label}</button>`:''}</form>`;
 const badge=value=>status(e(String(value||'').replaceAll('_',' ')),'neutral');
 const date=value=>value?e(new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})):'Not supplied';
 const empty=(title,body)=>`<section class="panel purchase-empty"><span class="round-icon">${icon('file')}</span><h2>${e(title)}</h2><p class="muted">${e(body)}</p></section>`;
 const requestStatus=value=>({submitted:'Saved privately',sent:'Sent to distributors',discussion:'Conversation started',quotation_received:'Quotation received',preferred:'Preferred quotation selected Â· not an order',closed:'Closed',cancelled:'Cancelled'}[value]||String(value||'Status unavailable').replaceAll('_',' '));
 const quoteStatus=q=>({sent:'Received',viewed:'Viewed',preferred:'Preferred Â· not an order',clarification_requested:'Question sent',revision_requested:'Changes requested',expired:'Expired',withdrawn:'Withdrawn',superseded:'Replaced by a newer quote',draft:'Draft'}[q.effective_status||q.status]||(q.effective_status||q.status||'Status unavailable').replaceAll('_',' '));
 const messageAuthor=m=>m.author_side==='customer'?'You':`${m.author_name||'Distributor'} Â· distributor`;
 function quoteProgress(q,orders,messages){const status=q.effective_status||q.status,latest=messages.at(-1),parts=[];if(status==='preferred')parts.push('<p><strong>Your preferred quotation.</strong> This records your choice only; it is not an order or acceptance.</p>');else if(status==='viewed')parts.push('<p>You opened this quotation. You can ask a question or wait for the distributorâ€™s next update.</p>');else if(status==='sent')parts.push('<p>This quotation was received from the distributor. Review the terms, ask a question, or wait.</p>');else if(['clarification_requested','revision_requested'].includes(status)){if(latest?.author_side==='customer')parts.push(`<p>You sent a ${status==='revision_requested'?'revision request':'question'}${latest.created_at?' on '+e(date(latest.created_at)):''}. Waiting for ${e(q.issuer_snapshot.name||'the distributor')} to reply. No response time is promised.</p>`);else if(latest?.author_side==='distributor')parts.push(`<p>${e(q.issuer_snapshot.name||'The distributor')} replied. Read the message below.</p>`);else parts.push('<p>Your request is recorded. Check the conversation below for a reply; no response time is promised.</p>');}if(orders.length)parts.push(`<div><strong>Related order</strong>${orders.map(order=>{const confirmed=['confirmed','processing','partially_fulfilled','fulfilled'].includes(order.status),label=order.status==='awaiting_confirmation'?(order.customer_confirmed_at?'You confirmed; waiting for distributor confirmation':'Needs your review and confirmation'):order.status==='cancelled'?'Cancelled':order.status==='confirmed'?(order.acceptance_mode==='in_app'?'Accepted · confirmed by both sides':'Agreement recorded; order confirmed by distributor'):confirmed?'Accepted · '+order.status.replaceAll('_',' '):'Order status: '+order.status.replaceAll('_',' ');return `<p>${e(order.reference)} Â· ${e(label)} ${link('/customer/business-record?kind=orders&id='+order.id,'Open order '+icon('arrow'),'text-link')}</p>`;}).join('')}</div>`);return `<section class="purchase-callout purchase-quote-progress"><strong>Quote status: ${e(quoteStatus(q))}</strong>${parts.join('')||'<p>Check this quotationâ€™s status and validity before deciding.</p>'}</section>`;}
 const canRead=permission=>!tenant()||A().session.permissions.includes(permission);
 function routeTabs(){
  const tabs=[
   {route:tenant()?'/leads':'/enquiries',symbol:'file',title:'Enquiries',allowed:canRead('leads.read')},
   {route:'/quotations',symbol:'file',title:'Quotations',allowed:canRead('quotations.read')},
   {route:'/notifications',symbol:'bell',title:'Notifications',allowed:canRead('leads.read')||path()===screen()+'/notifications'}
  ].filter(tab=>tab.allowed).map(tab=>link(screen()+tab.route,icon(tab.symbol)+e(t(tab.title)),'btn secondary'));
  return tabs.length?'<div data-purchase-route-tabs>'+tabs.join('')+'</div>':'';
 }
 function nav(){
  const action=tenant()?(canRead('crm.read')?link('/distributor/crm','Lead pipeline','btn secondary'):''):link('/customer/enquiry/new',icon('plus')+'New enquiry','btn primary');
  return `<nav class="purchase-nav" aria-label="Enquiry and quotation navigation">${routeTabs()}${action}</nav>${A().feedback()}`;
 }
 function customerInboxHeader(title,description){
  return `<div data-customer-enquiry-heading><header class="enquiry-inbox-heading">
   <div class="enquiry-heading-bar"><div><h1>${e(t(title))}</h1>
   <p>${e(t(description))}</p></div>
   ${link('/customer/enquiry/new',icon('plus')+e(t('New enquiry')),'btn primary enquiry-create')}</div>
   <nav aria-label="${e(t(title))}">${routeTabs()}</nav>
  </header></div>${A().feedback()}`;
 }
 const customerStatus=status=>status==='preferred'?'Preferred quotation selected':requestStatus(status);
 function customerEnquiryRows(items){
  const dates=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
  return `<div class="purchase-list enquiry-inbox-list">${items.map(item=>{
   const created=new Date(item.created_at);
   const place=[item.district,item.state,item.pin].filter(Boolean).join(' · ');
   const statusLabel=e(t(customerStatus(item.status)));
   const showItem=item.requested_item && item.requested_item!==item.title;
   return link('/customer/enquiry?id='+encodeURIComponent(item.id),`
    <div class="enquiry-row-copy"><h3>${e(item.title)}</h3>${showItem?`<p>${e(item.requested_item)}</p>`:''}
    <div class="enquiry-row-meta">${Number.isNaN(created.getTime())?'':`<time datetime="${e(created.toISOString())}">${dates.format(created)}</time>`}
    ${place?`<span>${icon('pin')}${e(place)}</span>`:''}</div></div>
    <span class="enquiry-row-status" data-status="${e(item.status)}">${statusLabel}</span>
    <span class="enquiry-row-open" aria-hidden="true">${icon('arrow')}</span>`,'purchase-record-link enquiry-row');
  }).join('')}</div>`;
 }
 function money(value){return I18n.money(value);}
 const amountInput=value=>{const n=BigInt(value||'0');return (n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');};
 function pager(data){const q=params();return `<div class="purchase-pagination"><span>${data.total} record${data.total===1?'':'s'} Â· Page ${data.page}</span>${data.page>1?pageLink(data.page-1,'Previous'):''}${data.page*data.pageSize<data.total?pageLink(data.page+1,'Next'):''}</div>`;function pageLink(page,label){const next=new URLSearchParams(q);next.set('page',page);return link(path()+'?'+next,label,'btn secondary');}}
 function action(label,operation,id='',revision=1,extra=''){return `<button type="button" class="btn secondary" data-purchase-action="${operation}" data-id="${e(id)}" data-revision="${revision}" ${extra}>${label}</button>`;}
 function filters(data,quotes=false){
  const inbox=!quotes&&!tenant();
  const q=params();
  const draft=inbox && translatedEnquiryFilters?.route===routeLocation.hash && translatedEnquiryFilters.owner===A().user?.id ? translatedEnquiryFilters : null;
  if(inbox)translatedEnquiryFilters=null;
  const value=name=>(draft?.values||q).get(name)||'';
  const title=key=>e(inbox?t(key):key);
  const statuses=quotes
   ? [...(tenant()?['review_pending']:[]),'draft','sent','viewed','clarification_requested','revision_requested','preferred','expired','withdrawn','superseded']
   : ['submitted','sent','discussion','quotation_received','preferred','closed','cancelled',...(tenant()?['unread']:[])];
  const fields=[
   quotes&&tenant()&&value('view')==='active'?hidden('view','active'):'',
   field(title(quotes?'Quotation reference':'Search enquiries'),'search',value('search')),
   select(title('Status'),'status',[['',inbox?t('All statuses'):'All statuses'],...statuses.map(s=>[s,inbox?t(customerStatus(s)):s.replaceAll('_',' ')])],value('status'))
  ];
  if(!quotes)fields.push(
   select(title('Category'),'category',[['',inbox?t('All categories'):'All categories'],...(data.categories||[]).map(c=>[c.id,inbox?(c.localized_names?.[locale]||t(c.name)):c.name])],value('category')),
   field(title('Service area or PIN'),'area',value('area')),
   field(title('From date · optional'),'from',value('from'),'','date'),
   field(title('To date · optional'),'to',value('to'),'','date')
  );
  const activeCount=['status','category','area','from','to'].filter(name=>q.get(name)).length;
  const marker=inbox?` data-customer-enquiry-filters data-filter-count="${activeCount}" data-filters-open="${draft?.open ?? activeCount>0}"`:'';
  return form('purchase-filter',fields.join(''),title('Apply filters'),quotes?'data-layout="filters"':'data-layout="filters" data-enquiry-filters'+marker);
 }
 function updateEnquiryLanguage(){
  const form=document.querySelector('[data-customer-enquiry-filters]');
  if(form)translatedEnquiryFilters={route:routeLocation.hash,owner:A().user?.id,values:new URLSearchParams(new FormData(form)),
   open:form.querySelector('[data-enquiry-filter-toggle]')?.getAttribute('aria-expanded')==='true'};
  render();
 }
 function enquiryCards(data){return `<div class="purchase-list">${data.items.map(x=>link(screen()+'/enquiry?id='+x.id,`<article class="panel purchase-record"><div><p class="eyebrow">${date(x.created_at)}</p><h2>${e(x.title)}</h2><p>${e(x.requested_item)}</p><p class="muted">${e(x.district)} Â· ${e(x.state)} Â· ${e(x.pin)}</p></div><div>${badge(requestStatus(x.status))}${tenant()&&!x.viewed_at?status('Unread','gold'):''}<span class="text-link">Open enquiry ${icon('arrow')}</span></div></article>`,'purchase-record-link')).join('')}</div>${data.items.length?'':empty('No enquiries found.','Your actual enquiry records will appear here.')}${pager(data)}`;}
 function customerInboxPage(page,route=path()){
  const query=params();
  if(page===1)query.delete('page');else query.set('page',String(page));
  return route+(query.size?'?'+query:'');
 }
 function hasEnquiryFilters(){return ['search','status','category','area','from','to'].some(key=>params().get(key));}
 function customerEnquiryResults(data){
  let content;
  if(data.items.length){
   const total=new Intl.NumberFormat(document.documentElement.lang||'en').format(data.total);
   content=`<h2 class="customer-enquiry-count">${e(t('Enquiries'))} <strong>${e(total)}</strong></h2>${customerEnquiryRows(data.items)}`;
   if(data.total>data.pageSize){
    content+=`<div class="customer-enquiry-pagination" data-customer-enquiry-pages data-page="${e(data.page)}" data-page-size="${e(data.pageSize)}" data-total="${e(data.total)}">${pager(data)}</div>`;
   }
  }else{
   const filtered=hasEnquiryFilters(),missingPage=data.total>0;
   const title=missingPage?'This page has no enquiries.':filtered?'No matching enquiries':'No enquiries yet';
   const help=missingPage?'':filtered?'Try another search or clear your filters.':'Create an enquiry to see its progress here.';
   const target=missingPage?customerInboxPage(1):filtered?'/customer/enquiries':'/customer/enquiry/new';
   const action=missingPage?'Back to enquiries':filtered?'Clear filters':'New enquiry';
   content=`<div class="customer-enquiry-empty"><h2>${e(t(title))}</h2>${help?`<p>${e(t(help))}</p>`:''}${link(target,e(t(action)),'btn secondary')}</div>`;
  }
  return `<section class="customer-enquiry-results" data-customer-enquiry-results aria-label="${e(t('Enquiries'))}">${content}</section>`;
 }
 function enquiries(p){
  const endpoint=base()+'/enquiries?'+params();
  if(tenant())return heading('YOUR COMPANY OPPORTUNITIES','Incoming enquiries','Requests, private conversations and the next step in one place.')+nav()+A().resource(p,endpoint,data=>filters(data)+enquiryCards(data));
  return customerInboxHeader('My enquiries','Read replies, track progress and follow up on your solar requests.')+A().resource(p,endpoint,data=>filters(data)+customerEnquiryResults(data),{
   error:message=>`<section class="customer-enquiry-results customer-enquiry-error" data-customer-enquiry-results role="alert"><h2>${e(t('We couldn’t open this view.'))}</h2><p>${e(message)}</p><button type="button" class="btn primary" data-account-action="refresh">${e(t('Try again'))}</button> ${hasEnquiryFilters()?link('/customer/enquiries',e(t('Clear filters')),'btn secondary'):''}</section>`
  });
 }
 function quotationCards(data){return `<div class="purchase-list">${data.items.map(q=>`<article class="panel purchase-record"><div><p class="eyebrow">${e(q.issuer_snapshot.name||'Private company draft')} Â· Version ${q.version}</p><h2>${e(q.reference)}</h2><p>${e(q.title||'')}</p><p class="muted">Valid through ${e(q.valid_until)} Â· ${money(q.total_paise)}${q.estimated?' Â· Estimate':''}${q.tax_mode==='unknown'?' Â· Tax unconfirmed; total is not final':''}</p></div><div>${badge(quoteStatus(q))}${tenant()&&q.review_status?badge('Review: '+q.review_status):''}${link(screen()+'/quotation?id='+q.id,'Open quotation '+icon('arrow'),'btn secondary')}${!tenant()||A().session.permissions.includes('leads.read')?link(q.manual_contact_id?'/distributor/record?kind=leads&id='+q.source_lead_id:screen()+'/enquiry?id='+q.enquiry_id,'Enquiry history','text-link'):''}</div></article>`).join('')}</div>${data.items.length?'':empty('No quotations found.','Only real quotations belonging to this account or company appear here.')}${pager(data)}`;}
 const receivedQuoteLabels={
  sent:'Received',viewed:'Viewed',preferred:'Preferred quotation',clarification_requested:'Question sent',
  revision_requested:'Changes requested',expired:'Expired',withdrawn:'Withdrawn',superseded:'Superseded'
 };
 function customerQuotationFilters(){
  const draft=quotationFilterDraft;
  quotationFilterDraft=null;
  const values=draft?.route===routeLocation.hash&&draft.owner===A().user?.id?draft.values:params();
  const query=params();
  const statuses=[['',t('All statuses')],...Object.entries(receivedQuoteLabels).map(([key,label])=>[key,t(label)])];
  const fields=field(e(t('Quotation reference')),'search',values.get('search')||'',`maxlength="100" placeholder="${e(t('Search'))}"`,'search')
   +select(e(t('Status')),'status',statuses,values.get('status')||'')
   +`<a data-clear-quotation-filters href="#/customer/quotations">${e(t('Clear filters'))}</a>`;
  const active=Boolean(query.get('search')||query.get('status'));
  return form('purchase-filter',fields,e(t('Apply filters')),`data-customer-quotation-filters data-filters-active="${active}"`);
 }
 function rememberQuotationFilters(){
  const form=document.querySelector('[data-customer-quotation-filters]');
  quotationFilterDraft=form&&form.dataset.user===A().user?.id
   ?{route:routeLocation.hash,owner:form.dataset.user,values:new URLSearchParams(new FormData(form))}:null;
 }
 function customerQuotationCards(items){
  const dates=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'});
  const taxLabels={inclusive:'Tax included',exclusive:'Tax itemized',exempt:'Tax exempt',unknown:'Tax unconfirmed'};
  return `<div class="received-quote-grid">${items.map(q=>{
   const status=q.effective_status||q.status;
   const valid=q.valid_until?new Date(q.valid_until):null;
   const price=q.total_paise==null?e(t('Not supplied')):e(money(q.total_paise));
   const ref=e(q.reference);
   const projectId='received-quote-'+e(q.id);
   return `<article class="received-quote-card" aria-labelledby="${projectId}-title ${projectId}-version">
    <div class="received-quote-top"><span class="received-quote-issuer">${icon('file')}${e(q.issuer_snapshot?.name||t('Distributor'))}</span>
    <span class="received-quote-status" data-status="${e(status)}">${e(t(receivedQuoteLabels[status]||'Status unavailable'))}</span></div>
    <div class="received-quote-project"><h3 id="${projectId}-title">${e(q.title||q.reference)}</h3>
    <p id="${projectId}-version">${q.title?`<bdi>${ref}</bdi><span aria-hidden="true"> · </span>`:''}${e(t('Version'))} ${e(q.version)}</p></div>
    <dl class="received-quote-terms"><div><dt>${e(t(q.estimated?'Estimated total':'Quoted total'))}</dt>
    <dd class="received-quote-price"><bdi>${price}</bdi></dd>${taxLabels[q.tax_mode]?`<dd class="received-quote-tax">${e(t(taxLabels[q.tax_mode]))}</dd>`:''}</div>
    <div><dt>${e(t('Valid through'))}</dt><dd>${valid&&!Number.isNaN(valid.getTime())?`<time datetime="${e(valid.toISOString().slice(0,10))}">${e(dates.format(valid))}</time>`:e(t('Not supplied'))}</dd></div></dl>
    <div class="received-quote-actions">${link('/customer/quotation?id='+encodeURIComponent(q.id),e(t('Open quotation'))+icon('arrow'),'btn primary received-quote-open')}
    ${q.enquiry_id?link('/customer/enquiry?id='+encodeURIComponent(q.enquiry_id),e(t('Enquiry history')),'btn received-quote-history'):''}</div>
   </article>`;
  }).join('')}</div>`;
 }
 function customerQuotationResults(data){
  const filtered=Boolean(params().get('search')||params().get('status'));
  let body;
  if(data.items.length){
   const total=new Intl.NumberFormat(locale).format(data.total);
   body=`<h2 class="received-quote-count">${e(t('Quotations'))} <span>${e(total)}</span></h2>${customerQuotationCards(data.items)}`;
   if(data.total>data.pageSize)body+=`<div data-customer-quotation-pages data-page="${e(data.page)}" data-page-size="${e(data.pageSize)}" data-total="${e(data.total)}">${pager(data)}</div>`;
  }else{
   const missingPage=data.total>0;
   const title=missingPage?'This page has no quotations.':filtered?'No matching quotations':'No quotations yet';
   const help=filtered?'Try another search or clear your filters.':'Quotations from companies you contact will appear here.';
   const target=missingPage?customerInboxPage(1):filtered?'/customer/quotations':'/customer/enquiries';
   const action=missingPage?'First page':filtered?'Clear filters':'My enquiries';
   body=`<div class="received-quote-empty">${icon('file')}<h2>${e(t(title))}</h2>${missingPage?'':`<p>${e(t(help))}</p>`}${link(target,e(t(action)),'btn secondary')}</div>`;
  }
  return `<section class="received-quote-results" data-customer-quotation-results aria-label="${e(t('Quotations'))}">${body}</section>`;
 }
 function quotations(p){
  const q=new URLSearchParams(params());q.delete('enquiryId');
  const endpoint=base()+'/quotations?'+q;
  if(tenant())return heading('QUOTATIONS','Company quotations','Issued versions retain their supplied prices and terms. A quotation is not an order.')+nav()+A().resource(p,endpoint,data=>`${params().get('view')==='active'?'<p class="purchase-callout">Active quotation threads: latest valid draft or issued version, excluding closed, expired and converted work. '+link('/distributor/quotations','Show all quotations','text-link')+'</p>':''}${filters(data,true)}${quotationCards(data)}`);
  return customerInboxHeader('Quotations received','Review the prices and terms each company sent. A quotation is not an order.')
   +customerQuotationFilters()+A().resource(p,endpoint,customerQuotationResults,{
    error:message=>`<section class="received-quote-results" data-customer-quotation-results role="alert"><div class="received-quote-empty">${icon('file')}<h2>${e(t('We couldn’t open this view.'))}</h2><p>${e(message)}</p><button type="button" class="btn secondary" data-account-action="refresh">${e(t('Try again'))}</button></div></section>`
   });
 }
 function chooseSolar(){return heading('LETâ€™S START SIMPLY','What is solar for?','Choose one. You can describe your needs before sending a request.')+'<div class="customer-home-actions">'+[['home','home','For my home','Help with solar for your home.'],['business','box','For my business','Help with solar for a shop, office or business.'],['unsure','help','I am not sure','Ask a distributor to help you understand the options.']].map(([choice,symbol,title,description])=>{const q=new URLSearchParams(params());q.set('guided',choice);return link('/customer/enquiry/new?'+q,'<span class="customer-action-icon" aria-hidden="true">'+icon(symbol)+'</span><span><strong>'+title+'</strong><span>'+description+'</span></span><span class="customer-action-arrow" aria-hidden="true">'+icon('arrow')+'</span>','panel customer-home-action');}).join('')+'</div><p class="fine-print">Nothing is sent by choosing an option. A distributor must assess your needs before recommending equipment or system size.</p>'+link('/customer/home',t('Home'),'text-link');}
 function newEnquiry(p){if(params().get('guided')==='1')return chooseSolar();const query=new URLSearchParams();for(const key of ['productId','companyId','offerId'])if(params().get(key))query.set(key,params().get(key));return A().resource(p,'/customer/enquiry-options?'+query,data=>{
  const product=data.product,vendor=data.vendor,guidance={home:{title:'Help choosing solar for my home',type:'rooftop_home'},business:{title:'Help choosing solar for my business',type:'commercial'},unsure:{title:'Help understanding solar options',type:'advice'}},guided=Object.hasOwn(guidance,params().get('guided'))?guidance[params().get('guided')]:null;preview=null;selected.clear();
  return `${heading('ASK FOR WHAT YOU NEED','Request a quotation.','Tell us what you need and where. You do not need to know solar equipment or system size.')}${nav()}<section class="panel purchase-editor">${vendor?`<p class="purchase-callout">Requesting a quotation from <strong>${e(vendor.name)}</strong>. Enter the installation location below, then review whether this distributor serves it.</p>`:''}${form('purchase-enquiry',hidden('submissionKey',data.submissionKey)+hidden('productId',product?.id||'')+hidden('offerId',params().get('offerId')||'')+hidden('targetCompanyId',vendor?.id||'')+(guided?hidden('title',guided.title)+field('What would you like help with? *','requestedItem',guided.title,'required maxlength="200"')+hidden('categoryId','')+hidden('service','energy_consultation')+hidden('projectType',guided.type):field('What would you like help with? *','requestedItem',product?.name||'','required maxlength="200"')+select('Product category · if you know it','categoryId',[['','I am not sure'],...data.categories.map(c=>[c.id,c.name])],product?.subcategory_id||product?.category_id||'')+select('Service needed · optional','service',[['energy_consultation','Help me choose a solar solution'],['rooftop_installation','Rooftop installation'],['maintenance','Maintenance'],['solar_panels','Solar panels'],['inverters','Inverters'],['batteries','Batteries']])+select('What is this for? *','projectType',[['rooftop_home','My home'],['commercial','My business or organization'],['product_only','Buying a product'],['service','Repair or service'],['advice','Help me choose'],['other','Something else']]))+`<fieldset><legend>Where do you need help? *</legend><div class="purchase-grid">${CompanyLocation.enquiryFields({state:params().get('state'),district:params().get('district')})}${field('Six-digit PIN code *','pin',params().get('pin')||'','required pattern="[1-9][0-9]{5}" inputmode="numeric" maxlength="6"')}${CompanyLocation.localityField(params().get('locality')||'')}${field('Street address · optional','address','','maxlength="300" autocomplete="street-address"')}</div><p class="fine-print">We use the PIN and distributors’ recorded service areas to find eligible sellers. Exact distance and live availability are not inferred.</p></fieldset>`+select('How would you like to be contacted? *','contactMethod',[['in_app','Keep replies in MY SOLAR'],['email','Share my registered email with selected recipients'],...(data.profile?.phone?[['phone','Share my saved profile phone with selected recipients']]:[])])+select('Who should receive this request? *','mode',vendor?[['direct','This distributor only']]:[['multiple','I will choose from eligible distributors'],['matching','Show eligible distributors for my location']],guided?'matching':'')+`<details><summary>Add optional details</summary><div class="purchase-grid">${field('Quantity, if known','quantity','','inputmode="decimal"')}${select('Unit · leave blank if unknown','unit',[['','Unknown'],...units.map(u=>[u,u])])}${field('When do you need it?','timeframe','','maxlength="150"')}</div>${area('Anything else the seller should know?','requirements')}<p class="fine-print">You can leave these blank. File attachments are not available yet.</p></details><button type="submit" class="btn secondary" data-operation="match">${icon('search')} Find eligible distributors</button><div id="purchase-recipients" aria-live="polite"></div><p class="fine-print">Review the named recipients and information shared before submitting. Nothing is sent until you submit.</p><button type="submit" class="btn primary" data-operation="send" disabled>Send request ${icon('arrow')}</button>`,null,`data-customer-name="${e(A().user.name)}" data-customer-email="${e(A().user.email)}" data-profile-phone="${e(data.profile?.phone||'')}"`)}</section>${quotationLinks()}`;
 });}
 function productCard(product,current){
  const chosen=product.id===current?.id,image=product.image_urls?.[0],offers=Number(product.offer_count||0);
  const description=[product.brand,product.model].filter(Boolean).join(' · ')||product.category_name;
  return `<button type="button" class="quote-product-card ${chosen?'is-selected':''}" data-quote-product="${e(product.id)}" data-quote-category="${e(product.subcategory_id||product.category_id)}" data-quote-title="${e(product.name)}" data-quote-service="" data-quote-help="false" aria-pressed="${chosen}">
   <span class="quote-product-image">${image?`<img src="${e(image)}" alt="" class="quote-product-image-asset" loading="lazy" referrerpolicy="no-referrer">`:icon(product.kind==='service'?'tool':'sun')}</span>
   <span class="quote-product-copy"><strong>${e(product.name)}</strong>${description?`<small>${e(description)}</small>`:''}${product.offer_count!=null?`<small>${e(offers)} seller offer${offers===1?'':'s'}</small>`:''}</span>
   <span class="quote-choice-check" aria-hidden="true">${icon('check')}</span></button>`;
 }
 function productPicker(products,current,help){
  const choices=current?[products.find(product=>product.id===current.id)||current,...products.filter(product=>product.id!==current.id)]:products;
  const more=choices.slice(2);
  const helpCard=`<button type="button" class="quote-product-card quote-help-card ${current?'':'is-selected'}" data-quote-product="" data-quote-category="" data-quote-title="${e(help.title)}" data-quote-service="" data-quote-help="true" data-quote-project="${e(help.type)}" aria-pressed="${!current}">
   <span class="quote-product-image">${icon('sun')}</span><span class="quote-product-copy"><strong data-quote-copy>I am not sure yet</strong><small data-quote-copy>Get help choosing a solar solution.</small></span><span class="quote-choice-check" aria-hidden="true">${icon('check')}</span></button>`;
  return hidden('helpMeChoose',current?'false':'true')+`<div class="quote-product-grid">${helpCard}${choices.slice(0,2).map(item=>productCard(item,current)).join('')}</div>
   ${more.length?`<button type="button" class="quote-product-toggle" data-quote-toggle-products aria-expanded="false" aria-controls="quote-extra-products">More products</button><div class="quote-product-grid quote-extra-products" id="quote-extra-products" hidden>${more.map(item=>productCard(item,current)).join('')}</div>`:''}
   <p class="quote-product-choice" data-quote-choice-status role="status">Selected: ${e(current?.name||help.title)}</p>`;
 }
 const quoteCopy=key=>`<span data-quote-copy="${e(key)}">${e(window.CustomerLocale?.text(key)||key)}</span>`;
 function quotationHeader(){
  return `<header class="quote-header" aria-labelledby="quote-page-title">
   <div class="quote-header-copy">
    <p class="quote-kicker">${quoteCopy('Find Solar Companies')}</p>
    <h1 id="quote-page-title">${quoteCopy('Request a quotation')}</h1>
    <p class="quote-intro">${quoteCopy('Choose what you need and where it will be installed. Then pick the companies you’d like to hear from.')}</p>
   </div></header>`;
 }
 function quotationLinks(){
  return `<nav class="quote-shortcuts" aria-label="Enquiry and quotation navigation">
   ${link('/customer/enquiries',quoteCopy('My requests')+quoteCopy('Track progress and read replies from companies.'),'btn quote-history-link')}
   ${link('/customer/quotations',quoteCopy('My Quotes')+quoteCopy('Compare prices, equipment and installation terms.'),'btn quote-quotes-link')}
  </nav>`;
 }
 function productFirstEnquiry(p){const query=new URLSearchParams();for(const key of ['productId','companyId','offerId','ref'])if(params().get(key))query.set(key,params().get(key));return A().resource(p,'/customer/enquiry-options?'+query,data=>{
  const product=data.product||data.discoverableProducts.find(item=>item.id===params().get('productId'))||null,vendor=data.vendor,guidance={home:{title:'Help choosing solar for my home',type:'rooftop_home'},business:{title:'Help choosing solar for my business',type:'commercial'},unsure:{title:'Help understanding solar options',type:'advice'}},guided=Object.hasOwn(guidance,params().get('guided'))?guidance[params().get('guided')]:null,help=guided||{title:'Help me choose a solar solution',type:'advice'};preview=null;selected.clear();discoveryView='list';
  const requested=product?.name||help.title,category=product?.subcategory_id||product?.category_id||'',serviceChoices=['energy_consultation','rooftop_installation','maintenance','solar_panels','inverters','batteries'],projectChoices=['rooftop_home','commercial','product_only','service','advice','other'],service=serviceChoices.includes(params().get('service'))?params().get('service'):'',projectType=projectChoices.includes(params().get('projectType'))?params().get('projectType'):guided?.type||(product?'rooftop_home':'advice');
  const productFields=`<fieldset class="quote-step quote-product-picker"><legend class="quote-step-heading">1. Choose a product or service</legend>
   ${productPicker(data.discoverableProducts,product,help)}
   <div class="purchase-grid quote-fields"><div class="quote-field-wide">${field('What would you like help with? *','requestedItem',requested,'required maxlength="200"')}</div>
   ${select('What is this for? *','projectType',[['rooftop_home','My home'],['commercial','My business or organization'],['product_only','Buying a product'],['service','Repair or service'],['advice','Help me choose'],['other','Something else']],projectType)}
   ${select('Additional service needed · optional','service',[['','No additional service requirement'],['energy_consultation','Help me choose a solar solution'],['rooftop_installation','Rooftop installation'],['maintenance','Maintenance'],['solar_panels','Solar panels'],['inverters','Inverters'],['batteries','Batteries']],service)}</div>
   <details class="quote-optional"><summary>Add optional request details</summary><div class="purchase-grid quote-fields">
   ${field('Quantity, if known','quantity','','inputmode="decimal"')}${select('Unit · leave blank if unknown','unit',[['','Unknown'],...units.map(u=>[u,u])])}
   ${field('When do you need it?','timeframe','','maxlength="150"')}<div class="quote-field-wide">${area('Anything else the company should know?','requirements')}</div></div></details></fieldset>`;
  const locationFields=`<section class="quote-step quote-location-step"><fieldset><legend>2. Confirm the installation location *</legend>
   <div class="purchase-grid quote-fields">${CompanyLocation.enquiryFields({state:params().get('state'),district:params().get('district')})}
   <div class="quote-field-wide">${field('Installation locality · optional','locality',params().get('locality')||'','maxlength="100" autocomplete="address-level3" placeholder="Enter your locality"')}</div></div>
   <p class="quote-step-note">Only companies that have been approved to serve the entire selected district can receive this request. Your locality is shared as installation information and does not change eligibility.</p>
   <details class="quote-optional"><summary>Installation address (optional)</summary><div class="purchase-grid quote-fields">
   ${field('PIN code (optional)','pin',params().get('pin')||'','pattern="[1-9][0-9]{5}" inputmode="numeric" maxlength="6" autocomplete="postal-code"')}
   ${field('Street address · optional','address','','maxlength="300" autocomplete="street-address"')}</div></details></fieldset></section>`;
  const reviewFields=`<fieldset class="quote-step quote-review-step"><legend class="quote-step-heading">3. Choose your companies</legend>
   <div class="purchase-grid quote-fields">${select('How would you like to be contacted? *','contactMethod',[['in_app','Keep replies in MY SOLAR'],['email','Share my registered email with selected recipients'],...(data.profile?.phone?[['phone','Share my saved profile phone with selected recipients']]:[])])}
   ${select('Who should receive this request? *','mode',vendor?[['direct','This distributor only']]:[['multiple','I will choose from eligible companies']],vendor?'direct':'multiple')}</div>
   <div class="quote-match-actions"><button type="submit" class="btn primary" data-operation="match">${icon('search')} Find eligible companies</button><p data-quote-copy class="quote-step-note">Review who will receive your details before you send.</p></div>
   <div id="purchase-recipients" aria-live="polite" hidden><div data-quote-result-message></div>
    <section class="quote-results"><div class="quote-results-heading"><div data-quote-result-summary></div>
     <div class="quote-view-toggle" role="group" aria-label="Result view">
      <button type="button" data-quote-view="list" aria-pressed="true" aria-controls="quote-result-panel" class="is-active">List</button>
      <button type="button" data-quote-view="map" aria-pressed="false" aria-controls="quote-result-panel">Map</button>
     </div></div>
     <div id="quote-result-panel"></div><div data-quote-result-pagination></div><div id="purchase-selected" class="quote-selection-review"></div>
    </section></div>
   <div class="quote-send-actions"><button type="submit" class="btn primary" data-operation="send" disabled>Send quotation request ${icon('arrow')}</button></div></fieldset>`;
  const listingAssistant=data.sourceLink?.answers?.length?`<div data-listing-assistant="${e(JSON.stringify({vendor:vendor.name,answers:data.sourceLink.answers}))}"></div>`:'';
  const identifiers=hidden('growthLinkId',data.sourceLink?.id||'')+hidden('submissionKey',data.submissionKey)+hidden('productId',product?.id||'')+hidden('categoryId',category)+hidden('offerId',params().get('offerId')||'')+hidden('targetCompanyId',vendor?.id||'');
  return `${quotationHeader()}${A().feedback()}${listingAssistant}<section class="purchase-editor quote-marketplace">${vendor?`<p class="purchase-callout">Requesting a quotation from <strong>${e(vendor.name)}</strong>. We’ll check its coverage for your installation location.</p>`:''}
   ${form('purchase-enquiry',identifiers+productFields+locationFields+reviewFields,null,`data-product-first="true" data-customer-name="${e(A().user.name)}" data-customer-email="${e(A().user.email)}" data-profile-phone="${e(data.profile?.phone||'')}"`)}</section>${quotationLinks()}`;
 });}
 const eligibilityFields=['categoryId','productId','offerId','projectType','state','district','mode','service','helpMeChoose'];
 const eligibilityKey=(data,target='')=>JSON.stringify([target,...eligibilityFields.map(key=>String(data[key]??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase())]);
 const enquiryFields=['title','requestedItem','categoryId','productId','offerId','quantity','unit','projectType','state','district','pin','locality','address','requirements','contactMethod','timeframe','mode','service','helpMeChoose'];
 function quotationReview(data,q){if(!tenant()||!data.review)return '';const r=data.review,choices=[];if(q.status==='draft'&&data.permissions.includes('quotations.manage')&&q.review_status!=='pending')choices.push(['submit','Submit for internal review']);if(q.status==='draft'&&q.review_status==='pending'&&data.permissions.includes('quotations.approve')){if(q.created_by!==A().user?.id)choices.push(['approve','Approve this exact draft'],['reject','Reject with a reason']);if(A().activeCompany?.role==='owner')choices.push(['override','Owner override â€” explicitly approve with a reason']);}return `<section class="purchase-callout"><h3>Internal quotation review</h3><p>${e(q.review_status||'none')} Â· Maximum discount without approval: ${e(r.limitBps/100)}% per line.</p><p>${q.status!=='draft'?'These issued terms are preserved. Current policy does not retroactively change them.':r.required?'This draft requires approval before it can be sent.':'This policy permits sending without a separate review.'} Editing the draft or sales policy invalidates an approval.</p>${choices.length?form('purchase-review',hidden('id',q.id)+hidden('revision',q.revision)+select('Review action','action',choices)+area('Reason *','reason','',true)+'<p class="fine-print">An owner override is a recorded exception to independent review. Approval does not send the quotation or confirm an order.</p>','Record review decision'):''}<details><summary>Review history</summary>${(data.reviewHistory||[]).map(x=>`<p><strong>${e(x.action)}</strong> Â· Revision ${e(x.quote_revision)} Â· ${e(x.created_at)}</p><p>${e(x.reason)}</p>`).join('')||'<p>No reviews recorded.</p>'}</details></section>`;}
 function enquiryData(f){const data=Object.fromEntries(new FormData(f)),result=Object.fromEntries(enquiryFields.map(key=>[key,data[key]??'']));if(!result.title)result.title=result.requestedItem.slice(0,120);return result;}
 function marketplaceReason(result){if(result.mismatch?.code==='POSTAL_UNVERIFIED')return 'MY SOLAR is still verifying this installation location. Eligible companies cannot be shown until the State, District and PIN are independently reviewed.';if(result.mismatch?.code==='LOCALITY_UNVERIFIED')return 'Choose a reviewed locality for this installation PIN. MY SOLAR cannot safely match a company to a locality that has not been independently reviewed.';return result.mismatch?.message||'No company with verified coverage can receive this request.';}
 function storefrontForRequest(id,f){const data=enquiryData(f),q=new URLSearchParams();for(const key of ['productId','state','district','pin','locality','service','projectType'])if(data[key])q.set(key,data[key]);const guided=params().get('guided');if(['home','business','unsure'].includes(guided))q.set('guided',guided);const search=q.toString();return '/storefront/'+encodeURIComponent(id)+(search?'?'+search:'');}
 function marketplaceCompany(v,f){
  return `<article class="quote-company-card"><div class="quote-company-identity"><span class="quote-company-mark" aria-hidden="true">${icon('home')}</span><div>
   <h3>${e(v.name)}</h3>${v.city?`<p>${e(v.city)}</p>`:''}${v.service_areas?.length?`<small>Service areas · ${e(v.service_areas.join(', '))}</small>`:''}</div></div>
   <div class="quote-company-actions">${link(storefrontForRequest(v.id,f),'View profile & contact','btn secondary')}<label class="purchase-recipient"><input type="checkbox" name="recipient" value="${e(v.id)}" data-name="${e(v.name)}" ${selected.has(v.id)?'checked':''}><span>Select for request</span></label></div></article>`;
 }
 function marketplaceNearby(data,f){const nearby=data.nearby;if(!nearby)return '';return `<section class="quote-nearby"><h3>Other companies declaring coverage in this district</h3><p>There are no verified coordinates for these public profiles, so MY SOLAR cannot calculate the configured ${e(nearby.nearbyRadiusKm)} km nearby radius, show map pins, or show distances. These companies are not eligible for this request unless a new eligibility check confirms it.</p>${nearby.items.length?`<div class="quote-nearby-list">${nearby.items.map(v=>`<article><strong>${e(v.name)}</strong><small>${e(v.city||'Published city not supplied')} · ${e(v.service_areas?.join(', ')||'Published coverage details available on profile')}</small>${link(storefrontForRequest(v.id,f),'View profile & contact','text-link')}</article>`).join('')}</div>`:'<p class="muted">No other published companies have a declared service area in this district.</p>'}</section>`;}
 function setQuoteContent(host,html){
  if(host.dispatchEvent(new CustomEvent('quote-content',{detail:html,cancelable:true})))host.innerHTML=html;
 }
 function renderMarketplaceResults(f,switchView=false){
  const result=preview.result,target=f.elements.targetCompanyId.value;
  const visible=target?result.items.filter(v=>v.id===target):result.items;
  if(!visible.length)discoveryView='list';
  const host=f.querySelector('#purchase-recipients'),panel=host.querySelector('#quote-result-panel');
  let content;
  if(discoveryView==='map'){
   content=`<section class="quote-map-fallback" role="status"><span class="round-icon">${icon('pin')}</span><div><h3>Map view is unavailable</h3><p>${e(result.discovery?.reason||'Verified company coordinates are not available for map discovery.')}</p></div></section>`;
  }else{
   content=visible.length?`<div class="quote-company-list">${visible.map(v=>marketplaceCompany(v,f)).join('')}</div>`:`<section class="quote-no-match"><h3>${e(window.CustomerLocale.text('No eligible companies in {district}',{district:f.elements.district.value}))}</h3><p>${e(marketplaceReason(result))}</p></section>`;
  }
  setQuoteContent(panel,content);
  for(const button of host.querySelectorAll('[data-quote-view]')){
   const active=button.dataset.quoteView===discoveryView;
   button.setAttribute('aria-pressed',String(active));
   button.classList.toggle('is-active',active);
  }
  if(switchView){
   heroScreens?.animateQuoteResultView(panel.firstElementChild);
  }else{
   const previous=preview.page>1?action('Previous companies','match-page','',preview.page-1):'';
   const next=preview.page*result.pageSize<result.total?action('Next companies','match-page','',preview.page+1):'';
   host.querySelector('[data-quote-result-summary]').innerHTML=`<h2>${result.total} eligible compan${result.total===1?'y':'ies'}</h2>
    ${visible.length?`<p data-quote-copy>${target?'Review this company before sending.':'Select up to 10 companies to receive your request.'}</p>`:''}`;
   setQuoteContent(host.querySelector('[data-quote-result-pagination]'),previous||next?`<div class="purchase-nav">${previous}${next}</div>`:'');
   host.querySelector('[data-quote-result-message]').textContent='';
   host.querySelector('.quote-results').hidden=false;
   host.hidden=false;
  }
  window.CustomerDashboard?.translateForm();
 }
 function invalidateRecipients(f,message){
  const host=document.getElementById('purchase-recipients');
  if(f.dataset.productFirst!=='true'){host.textContent=message;return;}
  f.dispatchEvent(new CustomEvent('quote-review',{detail:null}));
  host.querySelector('.quote-results').hidden=true;
  for(const region of host.querySelectorAll('#quote-result-panel,[data-quote-result-pagination]'))setQuoteContent(region,'');
  for(const content of host.querySelectorAll('[data-quote-result-summary],#purchase-selected')){
   content.replaceChildren();
  }
  host.hidden=false;
  host.querySelector('[data-quote-result-message]').textContent=message;
 }
 async function marketplaceMatch(f,page=1){
  const data=enquiryData(f),target=f.elements.targetCompanyId.value;
  if(!data.productId&&!data.categoryId&&!data.service&&data.helpMeChoose!=='true')throw new Error('Choose a published product or service, or select “I am not sure yet”.');
  if(!f.reportValidity())return;
  const notify=detail=>f.dispatchEvent(new CustomEvent('quote-search',{detail}));
  f.querySelector('.purchase-feedback').textContent='';
  notify('pending');
  try{
   const result=await A().api('/customer/enquiry-matches','POST',{enquiry:data,page,...(target?{companyId:target}:{})});
   if(!f.isConnected)return;
   if(eligibilityKey(enquiryData(f),f.elements.targetCompanyId.value)!==eligibilityKey(data,target)){
    preview=null;selected.clear();f.querySelector('[data-operation="send"]').disabled=true;
    invalidateRecipients(f,'Your request changed during the eligibility check. Find eligible companies again.');
    notify('error');return;
   }
   preview={data:eligibilityKey(data,target),result,page,user:A().user?.id};
   const visible=target?result.items.filter(v=>v.id===target):result.items;
   if(target&&visible.length===1)selected.set(visible[0].id,visible[0].name);
   renderMarketplaceResults(f);
   if(target&&visible.length===1)f.querySelector('[name="recipient"]')?.setAttribute('checked','');
   updateSelection(f);
   notify('ready');
  }catch(error){
   if(f.isConnected)notify('error');
   throw error;
  }
 }
 async function match(f,page=1){if(f.dataset.productFirst==='true')return marketplaceMatch(f,page);const data=enquiryData(f),target=f.elements.targetCompanyId.value;const result=await A().api('/customer/enquiry-matches','POST',{enquiry:data,page,...(target?{companyId:target}:{})});if(!f.isConnected)return;if(eligibilityKey(enquiryData(f),f.elements.targetCompanyId.value)!==eligibilityKey(data,target)){preview=null;selected.clear();f.querySelector('[data-operation="send"]').disabled=true;document.getElementById('purchase-recipients').textContent='Location, service or product changed during the check. Select Find eligible distributors again.';return;}preview={data:eligibilityKey(data,target),result,page,user:A().user?.id};const visible=target?result.items.filter(v=>v.id===target):result.items;
 document.getElementById('purchase-recipients').innerHTML=`<fieldset><legend>Review recipients · ${result.total} match${result.total===1?'':'es'}</legend><p class="fine-print">Matches use published eligibility, declared service/category and recorded area coverage. There is no quality ranking. Choose up to ten.</p>${visible.map(v=>`<label class="purchase-recipient"><input type="checkbox" name="recipient" value="${e(v.id)}" data-name="${e(v.name)}" ${selected.has(v.id)?'checked':''}><span><strong>${e(v.name)}</strong><small>${e(v.city)} · ${e(v.service_areas.join(', '))}</small></span></label>`).join('')||`<p>${e(result.mismatch?.message||'No matching distributor was found. You can save this enquiry privately; it will not be sent.')}</p>`}<div class="purchase-nav">${page>1?action('Previous matches','match-page','',page-1):''}${page*result.pageSize<result.total?action('Next matches','match-page','',page+1):''}</div><p id="purchase-selected"></p></fieldset>`;
 if(target&&visible.length===1){selected.set(visible[0].id,visible[0].name);f.querySelector('[name="recipient"]').checked=true;}
 updateSelection(f);if(result.total===0&&data.mode==='direct')document.getElementById('purchase-selected').textContent=(result.mismatch?.message||'The selected distributor is not eligible for this request.')+' Saving privately will not send it. Return to Find Solar Companies to choose another distributor.';
 }
 function updateSelection(f){const target=document.getElementById('purchase-selected'),d=enquiryData(f),place=[d.address,d.locality,d.district,d.state,d.pin].filter(Boolean).join(', '),contact=d.contactMethod==='email'?'registered email: '+(f.dataset.customerEmail||'your account email'):d.contactMethod==='phone'?'saved profile mobile: '+(f.dataset.profilePhone||'your saved phone number'):'private messages in MY SOLAR',optional=[d.quantity?`quantity ${d.quantity} ${d.unit}`:'',d.timeframe?`timeframe ${d.timeframe}`:'',d.requirements?`notes: ${d.requirements}`:''].filter(Boolean).join('; ');
  const privateSave=preview?.result.total===0;
  if(target&&privateSave&&f.dataset.productFirst==='true'){
   target.textContent=window.CustomerLocale.text('Save this request for later. No details will be sent to a company.');
  }else if(target)target.innerHTML=`<strong>Review before sending</strong><p><b>Recipients:</b> ${selected.size?[...selected.values()].map(e).join(', '):(privateSave?'None. You can save this request privately.':'Choose a company from the list.')}</p>${selected.size?`<p><b>Information shared:</b> ${e(f.dataset.customerName||'your account name')}, ${e(d.requestedItem)}, ${e(d.projectType.replaceAll('_',' '))}, project location ${e(place||'not entered')}${optional?`, and ${e(optional)}`:''}. Contact method: ${e(contact)}.</p>`:'<p>No request details or contact information will be shared with a distributor unless you select one.</p>'}<p class="quote-review-hint">You can change the recipients or contact method before sending.</p>`;const button=f.querySelector('[data-operation="send"]');if(button){
   button.disabled=!preview||(!selected.size&&!privateSave);
   if(f.dataset.productFirst==='true'){
    f.dispatchEvent(new CustomEvent('quote-review',{detail:{names:[...selected.values()],privateSave}}));
    const label=privateSave?'Save privately':'Send quotation request';
    button.textContent=window.CustomerLocale?.text(label)||label;
   }else{
    button.textContent=selected.size?`Send request to ${selected.size} selected distributor${selected.size===1?'':'s'}`:(privateSave?'Save privately':'Send request');
   }
  }}
 function timeline(data){return `<section class="panel purchase-section"><h2>Activity history</h2><ol class="purchase-timeline">${data.history.items.map(x=>`<li><strong>${e(x.action.replaceAll('_',' '))}</strong><small>${date(x.created_at)}</small></li>`).join('')||'<li>No activity yet.</li>'}</ol>${pager(data.history)}</section>`;}
 function messageSection(data){const eRecord=data.enquiry,closed=['closed','cancelled'].includes(eRecord.status);return `<section class="panel purchase-section"><h2>Request conversation</h2><p class="muted">Messages stay with this request. Any quotation question is also linked to that quote.</p><div class="purchase-messages">${data.messages.items.map(m=>`<article><p class="eyebrow"><strong>${e(messageAuthor(m))}</strong> Â· ${e(m.kind.replaceAll('_',' '))} Â· ${date(m.created_at)}</p><p>${e(m.body)}</p>${m.version_id?link(screen()+'/quotation?id='+m.version_id,'About quotation '+icon('arrow'),'text-link'):''}${!tenant()?`<small>With ${e(data.recipients.find(r=>r.company_id===m.company_id)?.vendor_snapshot.name||'Recipient distributor')}</small>`:''}</article>`).join('')||'<p class="muted">No messages yet. Ask a question when you need more information.</p>'}</div>${pager(data.messages)}${closed?'<p>This enquiry is closed.</p>':data.recipients.length&&(!tenant()||data.permissions.includes('enquiries.manage'))?form('purchase-message',hidden('id',eRecord.id)+(tenant()?select('Message type','kind',[['clarification','Ask the customer a question'],['response','Respond to the customer']]):select('Send only to','companyId',data.recipients.map(r=>[r.company_id,r.vendor_snapshot.name])))+area('Message *','body','',true),'Send private message'):''}</section>`;}
 function enquiryDetail(p){const id=params().get('id')||'',page=params().get('page')||1;return A().resource(p,base()+'/enquiries/'+encodeURIComponent(id)+'?page='+page,data=>{const x=data.enquiry,closed=['closed','cancelled'].includes(x.status);return `${heading('PRIVATE ENQUIRY',e(x.title),'Only the customer and authorized recipient companies can access this request.')}${nav()}${!tenant()?link('/customer/journey?id='+x.id,'Track this request '+icon('arrow'),'btn secondary'):''}${tenant()&&data.permissions.includes('crm.manage')?link('/distributor/new?kind=leads&enquiryId='+x.id,'Create a linked lead '+icon('users'),'btn primary'):''}<div class="purchase-detail-grid"><div><section class="panel purchase-section">${badge(requestStatus(x.status))}<h2>${e(x.requested_item)}</h2><dl class="purchase-facts"><dt>Requested service</dt><dd>${e((x.requested_service||'Not specified').replaceAll('_',' '))}</dd><dt>Project type</dt><dd>${e(x.project_type.replaceAll('_',' '))}</dd><dt>Quantity</dt><dd>${x.quantity?e(x.quantity)+' '+e(x.unit):'Not supplied Â· please clarify'}</dd><dt>Project location</dt><dd>${e([x.address,x.locality,x.district,x.state,x.pin].filter(Boolean).join(', '))}</dd><dt>Requested timeframe</dt><dd>${e(x.timeframe)||'Not supplied'}</dd><dt>Requirements</dt><dd>${e(x.requirements)||'Not supplied'}</dd></dl>${tenant()?`<h3>Permitted customer contact</h3><p>${e(x.contact_snapshot.name)} Â· ${e(x.contact_method.replaceAll('_',' '))}</p><p>${e(x.contact_snapshot.email||x.contact_snapshot.phone||'Use this enquiryâ€™s private messages.')}</p>`:''}<h3>Named recipients</h3><ul>${data.recipients.map(r=>`<li>${e(r.vendor_snapshot.name)} Â· ${r.viewed_at?'Viewed':'Not yet viewed'}</li>`).join('')||'<li>No matching distributor. Enquiry saved privately.</li>'}</ul><div class="purchase-nav">${tenant()?data.recipients[0]?.viewed_at?'':action('Mark enquiry as read','view-enquiry',x.id):closed?'':action('Close enquiry','close',x.id,x.revision)+action('Cancel enquiry','cancel',x.id,x.revision)+(x.preferred_version_id?action('Clear preferred quotation','clear_preference',x.id,x.revision):'')}${!tenant()?link('/customer/compare?enquiryId='+x.id,icon('compare')+'Compare latest issued quotations','btn secondary'):!closed&&!x.has_preference&&data.permissions.includes('quotations.manage')?link('/distributor/quotation/new?enquiryId='+x.id,'Prepare a quotation '+icon('file'),'btn primary'):''}</div><p class="fine-print">A preferred quotation records a customer decision only. The distributor can prepare an order from an agreed, current quotation. Both parties must explicitly confirm; no payment is initiated.</p></section>${messageSection(data)}</div><div><section class="panel purchase-section"><h2>Quotation versions</h2>${quotationCards(data.quotations)}</section>${tenant()?`<section class="panel purchase-section"><h2>Company notes Â· private</h2>${data.notes.items.map(n=>`<article class="purchase-note"><p>${e(n.body)}</p><small>${date(n.created_at)}</small></article>`).join('')||'<p class="muted">No internal notes.</p>'}${pager(data.notes)}${data.permissions.includes('enquiries.manage')?form('purchase-note',hidden('id',x.id)+area('Internal note *','body','',true),'Save private note'):''}</section>`:''}${timeline(data)}</div></div>`;});}
 function quoteFacts(q){return `<dl class="purchase-facts"><dt>Record tools</dt><dd><a class="btn secondary" ${tenant()?'data-private-download data-private-print':''} href="/api/${tenant()?'companies/current/records/quotations/'+q.id+'/print':'customer/experience/exports/quotations/'+q.id+'?format=html'}" target="_blank" rel="noopener">Printable summary</a>${tenant()&&A().session.permissions.includes('quotations.manage')?'<form class="save-quote-template" data-quote="'+e(q.id)+'"><label>Template name<input name="name" maxlength="100" required></label><button class="btn secondary" type="submit">Save as template</button><p role="status"></p></form>':''}</dd><dt>Status / validity</dt><dd>${badge(quoteStatus(q))} Â· Through ${e(q.valid_until)} (India time)</dd><dt>Quote date</dt><dd>${e(q.quote_date)}</dd><dt>Total Â· INR</dt><dd><strong>${money(q.total_paise)}</strong>${q.estimated?' Â· Estimate':''}${q.tax_mode==='unknown'?' Â· Tax unconfirmed':''}</dd><dt>Tax treatment</dt><dd>${e(q.tax_mode)} Â· Tax amount ${money(q.totals.tax)}${q.tax_mode==='unknown'?' is unconfirmed, not zero tax':''}</dd><dt>Delivery / service charges</dt><dd>${money(q.delivery_paise)}</dd><dt>Installation charge</dt><dd>${money(q.installation_paise)}<small>A zero charge does not confirm that installation is included. Check the supplied scope below.</small></dd>${[['installation_scope','Installation scope'],['included','Included work'],['excluded','Excluded work'],['warranty','Warranty terms'],['timeframe','Delivery / installation timeframe'],['payment_terms','Payment terms'],['assumptions','Assumptions and additional notes']].map(([key,label])=>`<dt>${label}</dt><dd>${q[key]?e(q[key]):'<span class="purchase-missing">Missing Â· ask the distributor</span>'}</dd>`).join('')}</dl>`;}
 function lineView(items){return `<div class="purchase-lines">${items.map((x,i)=>`<article><h3>${i+1}. ${e(x.description)}</h3><p>${e([x.brand,x.model,x.specifications].filter(Boolean).join(' Â· '))||'Brand, model or specifications not supplied.'}</p><p>${e(x.quantity)} ${e(x.unit)} Ã— ${money(x.unit_price_paise)} Â· Discount ${money(x.discount_paise)}</p><p>Line total ${money(x.amounts.total)} Â· ${x.tax_rate!==null&&x.tax_rate!==undefined&&x.tax_rate!==''?e(x.tax_rate)+'% tax':'Tax rate not supplied / not applicable'}</p></article>`).join('')}</div>`;}
 function assistanceView(a,id){return `<section class="purchase-assistance"><h3>${icon('help')} Questions to ask before deciding</h3><ul>${a.questions.map(q=>`<li>${e(q)}</li>`).join('')||'<li>No missing fields identified by these rules. Confirm that the supplied terms suit your needs.</li>'}</ul>${a.notices.map(n=>`<p class="fine-print">${e(n)}</p>`).join('')}${link('/customer/quotation?id='+id,'Open quotation and ask a question','text-link')}</section>`;}
 function quotationMessages(messages){return `<section class="purchase-section purchase-quote-messages"><h3>Question and replies about this quotation</h3>${messages.length?messages.map(m=>`<article class="purchase-note"><p class="eyebrow"><strong>${e(messageAuthor(m))}</strong> Â· ${e(m.kind.replaceAll('_',' '))} Â· ${date(m.created_at)}</p><p>${e(m.body)}</p></article>`).join(''):'<p class="muted">No questions or replies yet.</p>'}</section>`;}
 function quotationDetail(p){
  const id=params().get('id')||'';
  return A().resource(p,base()+'/quotations/'+encodeURIComponent(id),data=>{
   const q=data.quote,draft=q.status==='draft',orders=data.relatedOrders||[],messages=data.messages||[];
   const orderLinks=tenant()?orders.map(order=>link('/distributor/record?kind=orders&id='+order.id,'Order '+e(order.reference)+' · '+e(order.status.replaceAll('_',' ')),'btn secondary')).join(''):'';
   return `${heading(draft?'PRIVATE DRAFT':'ISSUED QUOTATION',e(q.reference)+' · Version '+q.version,'Quotation contents are supplied by the distributor. No independent technical or warranty verification is implied.')}${nav()}${orderLinks}${!tenant()?link('/customer/journey?id='+q.enquiry_id,'Track this request '+icon('arrow'),'btn secondary'):''}${tenant()&&q.status==='sent'&&q.effective_status!=='expired'&&!q.estimated&&q.tax_mode!=='unknown'&&!orders.some(order=>order.status!=='cancelled')&&data.permissions.includes('orders.manage')?link('/distributor/new?kind=orders&quotationId='+q.id,'Prepare an order draft '+icon('file'),'btn primary'):''}${!tenant()||data.permissions.includes('leads.read')?link(q.manual_contact_id?'/distributor/record?kind=leads&id='+q.source_lead_id:screen()+'/enquiry?id='+q.enquiry_id,'Enquiry, conversations and full version history '+icon('arrow'),'btn secondary'):''}<div class="purchase-detail-grid"><section class="panel purchase-section">${draft?'<p class="purchase-callout">This draft is private to your company.</p>':''}<h2>${e(q.issuer_snapshot.name||A().activeCompany?.name||'Issuing distributor')}</h2><p>${e([q.issuer_snapshot.public_email,q.issuer_snapshot.public_phone].filter(Boolean).join(' · '))}</p><p>${e(q.customer_snapshot.name||'')} · ${e(q.customer_snapshot.title||'')}</p>${quoteFacts(q)}${lineView(data.items)}${tenant()?sourceSummary(data.items,q):''}<p class="fine-print">${e(q.totals.rounding)}. A quotation is not an accepted order. Payment terms do not authorize collection.</p></section><div><section class="panel purchase-section"><h2>${tenant()?'Next action':'What happens next'}</h2>${!tenant()?quoteProgress(q,orders,messages):''}${quotationReview(data,q)}${tenant()?`${draft&&data.permissions.includes('quotations.manage')?builder(data):''}<div class="purchase-nav">${draft&&data.permissions.includes('quotations.send')&&(!data.review?.required||q.review_status==='approved'&&q.approval_revision===q.revision&&q.reviewed_policy_revision===data.review.policyRevision)?action('Send quotation to customer','send',q.id,q.revision):''}${q.status==='sent'&&data.permissions.includes('quotations.send')?action('Withdraw issued quotation','withdraw',q.id,q.revision):''}${!draft&&data.permissions.includes('quotations.manage')&&q.enquiry_status!=='closed'&&q.enquiry_status!=='cancelled'&&!q.has_preference?link('/distributor/quotation/new?'+(q.manual_contact_id?'leadId='+q.source_lead_id:'enquiryId='+q.enquiry_id)+'&previous='+q.id,'Prepare a new revision','btn primary'):''}</div>`:`${quotationMessages(messages)}<div class="purchase-nav">${!q.viewed_at?action('Mark quotation as viewed','view',q.id,q.revision):''}${q.status==='sent'&&q.effective_status!=='expired'&&!['closed','cancelled'].includes(q.enquiry_status)?action('Mark as my preferred quotation','prefer',q.id,q.revision,`data-enquiry-revision="${q.enquiry_revision}"`):''}</div>${q.status==='sent'&&q.effective_status!=='expired'&&!q.preferred_version_id&&!['closed','cancelled'].includes(q.enquiry_status)?form('purchase-request',hidden('id',q.id)+hidden('revision',q.revision)+hidden('enquiryRevision',q.enquiry_revision)+select('What do you need?','action',[['clarification','Ask a question'],['revision','Ask for a changed quotation']])+area('Your question *','body','',true)+'<p class="fine-print">This message is attached to this quotation and its request. The distributor can reply here. No response time is guaranteed.</p>','Send question'):''}${q.preferred_version_id?link('/customer/enquiry?id='+q.enquiry_id,'Ask the distributor about your preferred quote','btn secondary'):''}<p class="purchase-callout">Preferred means you selected this quote. It is not acceptance, an order or a payment authorization. A confirmed order appears separately after both sides record agreement.</p>${link('/customer/compare?enquiryId='+q.enquiry_id,'Compare quotations','btn secondary')}`}</section>${!tenant()?`<section class="panel purchase-section">${assistanceView(data.assistance,q.id)}</section>`:''}</div></div>`;
  });
 }
 const ownOfferChoices=new Map();
 function sourceSummary(items,q){const notes=items.filter(i=>i.product_snapshot?.id||i.offer_snapshot?.id).map(i=>'<article class="purchase-note"><strong>'+e(i.product_snapshot?.name||i.description)+'</strong><p>'+(i.offer_snapshot?.id?'Seller offer revision '+e(i.offer_snapshot.revision)+' - recorded '+e(i.offer_snapshot.capturedAt)+'. Availability: '+e(i.offer_snapshot.availability)+'.':'Catalogue revision '+e(i.product_snapshot?.revision)+'.')+'</p><small>Historical source details. Agreed quotation amounts may differ; this is not live stock or a reservation.</small></article>').join('');return (q.source_lead_id&&A().session.permissions.includes('crm.read')?link('/distributor/record?kind=leads&id='+q.source_lead_id,'Linked sales lead','btn secondary'):'')+(notes?'<section class="purchase-source-summary"><h3>Saved product and seller sources</h3>'+notes+'</section>':'');}
 function ownOfferAction(button){const row=button.closest('.purchase-line'),f=button.closest('form'),picker=row.querySelector('.purchase-catalogue-picker');if(!tenant()||!f.matches('#purchase-builder'))return;
  if(button.dataset.ownOfferPick){const selected=ownOfferChoices.get(button.dataset.ownOfferPick);if(!selected)return;const {offer,product}=selected;const values={productId:product.id,offerId:offer.id,offerRevision:String(offer.revision),description:product.name,brand:product.brand,model:product.model,unit:offer.unit,unitPrice:offer.pricePaise===null?'':amountInput(offer.pricePaise),taxRate:offer.taxRate||'',specifications:Object.entries(product.attributes||{}).map(([key,value])=>(product.attribute_schema?.[key]?.label||key)+': '+value+' '+(product.attribute_schema?.[key]?.unit||'')).join('; ').slice(0,300)};for(const [key,value]of Object.entries(values))row.querySelector('[name="'+key+'"]').value=value||'';row.querySelector('[data-offer-note]').textContent='Selected seller offer revision '+offer.revision+'. Confirm tax treatment and agreed quotation price. Availability is recorded, not live stock.';picker.textContent=offer.pricePaise===null?'This offer has no fixed price. Enter the agreed quotation price before saving.':'Recorded seller price copied. Review the quotation scope, price and tax treatment before saving.';previewTotal(f);return;}
  if(button.hasAttribute('data-own-offer-open'))picker.innerHTML='<label>Find an eligible offer from your company<input type="search" class="purchase-offer-search" maxlength="100"></label><button type="button" class="btn secondary" data-own-offer-search="1">Search my offers</button><div class="purchase-offer-results" aria-live="polite"></div>';
  const page=Number(button.dataset.ownOfferSearch||1),search=picker.querySelector('.purchase-offer-search').value;perform(async()=>{const data=await A().api('/companies/current/quotation-sources?'+new URLSearchParams({search,page}));if(!picker.isConnected)return;for(const item of data.items)ownOfferChoices.set(item.offer.id,item);picker.querySelector('.purchase-offer-results').innerHTML='<p class="fine-print">'+e(data.notice)+'</p>'+data.items.map(item=>'<article class="purchase-note"><strong>'+e(item.product.name)+'</strong><p>'+(item.offer.pricePaise===null?'Price on request':money(item.offer.pricePaise)+' / '+e(item.offer.unit))+' - '+e(item.offer.availability)+'</p><button type="button" class="btn secondary" data-own-offer-pick="'+e(item.offer.id)+'">Use this seller offer</button></article>').join('')+(data.items.length?'':'<p>No eligible published offers match. You can still choose a catalogue item or enter agreed details manually.</p>')+'<div class="purchase-nav">'+(page>1?'<button type="button" class="btn secondary" data-own-offer-search="'+(page-1)+'">Previous</button>':'')+(page*data.pageSize<data.total?'<button type="button" class="btn secondary" data-own-offer-search="'+(page+1)+'">Next</button>':'')+'</div>';},f);
 }
 function lineEditor(item={}){const key=++lineCounter;return `<fieldset class="purchase-line"><legend>Line item</legend>${hidden('productId',item.product_id||'')}${hidden('offerId',item.offer_id||'')}${hidden('offerRevision',item.offer_revision||'')}<div class="purchase-nav"><button type="button" class="btn secondary" data-own-offer-open>Choose my seller offer</button><button type="button" class="btn secondary" data-catalogue-open>Choose a catalogue item</button><button type="button" class="btn secondary" data-catalogue-clear>Clear catalogue link</button></div><p class="fine-print">A catalogue link is optional. Supplied descriptions and terms stay in this quotation even if the listing changes.</p><p class="fine-print" data-offer-note>${item.offer_id?'Saved seller offer revision '+e(item.offer_revision)+'. Original source details are retained.':'No seller offer linked. Manual quotation amounts are distributor supplied.'}</p><div class="purchase-catalogue-picker"></div>${field('Description *','description',item.description||'','required maxlength="300"')}${field('Brand Â· optional','brand',item.brand||'','maxlength="100"')}${field('Model Â· optional','model',item.model||'','maxlength="100"')}${field('Capacity / specifications Â· optional','specifications',item.specifications||'','maxlength="300"')}<div class="purchase-grid">${field('Quantity *','quantity',item.quantity||'1','required inputmode="decimal"')}${select('Unit *','unit',units.map(u=>[u,u]),item.unit||'unit')}${field('Unit price Â· INR *','unitPrice',item.unit_price_paise===undefined?'':amountInput(item.unit_price_paise),'required inputmode="decimal"')}${field('Line discount Â· INR *','discount',amountInput(item.discount_paise),'required inputmode="decimal"')}${field('Tax rate % Â· required for inclusive / exclusive','taxRate',item.tax_rate||'','inputmode="decimal"')}</div><button type="button" class="btn secondary" data-remove-line="${key}">Remove this line</button></fieldset>`;}
 function builder({quote:q={},items=[],enquiry=null}){const editing=q.status==='draft',today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());return form('purchase-builder',hidden('id',editing?q.id:'')+hidden('enquiryId',q.enquiry_id||enquiry?.id||'')+hidden('leadId',q.source_lead_id||params().get('leadId')||'')+hidden('revision',q.revision||1)+field('Quotation reference *','reference',q.reference||'','required maxlength="80"')+field('Valid through * Â· India time','validUntil',q.valid_until>=today?q.valid_until:today,'required','date')+select('Tax treatment *','taxMode',[['unknown','Unknown Â· total is not final'],['exclusive','Tax is added to prices'],['inclusive','Tax is included in prices'],['exempt','Reported as exempt by issuer']],q.tax_mode||'unknown')+`<p class="fine-print">Enter confirmed rates yourself. No tax rate or compliance claim is supplied by MY SOLAR. Inclusive/exclusive requires a rate, including an explicit 0% for charges if applicable.</p><div id="purchase-line-editor">${(items.length?items:[{product_id:enquiry?.product_id||'',description:enquiry?.requested_item||'',quantity:enquiry?.quantity||'1',unit:enquiry?.unit||'unit'}]).map(lineEditor).join('')}</div><button type="button" class="btn secondary" data-add-line>${icon('plus')} Add line item</button><div class="purchase-grid">`+field('Delivery / service charges Â· INR *','delivery',amountInput(q.delivery_paise),'required inputmode="decimal"')+field('Installation charge Â· INR *','installation',amountInput(q.installation_paise),'required inputmode="decimal"')+field('Tax rate on charges %','chargesTaxRate',q.charges_tax_rate||'','inputmode="decimal"')+`</div><label class="checkbox-label"><input type="checkbox" name="estimated" ${q.estimated?'checked':''}>Amounts are estimates</label>`+area('Installation scope Â· explain whether included','installationScope',q.installation_scope)+area('Included work and equipment','included',q.included)+area('Excluded items and work','excluded',q.excluded)+area('Confirmed warranty terms Â· optional','warranty',q.warranty)+area('Confirmed delivery / installation timeframe Â· optional','timeframe',q.timeframe)+area('Proposed payment terms Â· non-binding','paymentTerms',q.payment_terms)+area('Assumptions and additional notes','assumptions',q.assumptions)+`<output id="purchase-total" class="purchase-callout" aria-live="polite">Enter line prices to preview the total. The server calculates final saved totals.</output>`,'Save private draft');}
 document.addEventListener('change',event=>{if(!event.target.matches('[data-template-picker]')||!event.target.value)return;const selector=event.target,form=document.getElementById('purchase-quote'),company=A().activeCompany?.id;void A().run(async()=>{const data=await A().api('/companies/current/quotations/templates/'+encodeURIComponent(selector.value));if(!selector.isConnected||A().activeCompany?.id!==company)return;const enquiryId=params().get('enquiryId');document.querySelector('.purchase-editor').innerHTML='<p class="info-callout">'+e(data.notice)+'</p>'+builder({quote:{...data.quote,enquiry_id:enquiryId,source_lead_id:params().get('leadId')},items:data.items});});});
 function newQuote(p){if(!params().get('previous')&&!params().get('leadId')&&!params().get('enquiryId'))return `<section class="panel settings-panel"><h1>Choose a customer requirement</h1><p>Start from a qualified lead or a received enquiry. The quotation will retain its customer and source records.</p><div class="account-actions">${A().navAllowed('/distributor/crm')?link('/distributor/crm','Choose a customer lead','btn primary'):''}${A().navAllowed('/distributor/leads')?link('/distributor/leads','Choose a received enquiry','btn secondary'):''}${link('/distributor/quotations','Existing quotations','btn secondary')}</div></section>`;const previous=params().get('previous'),lead=params().get('leadId'),id=params().get('enquiryId')||'';return A().resource(p,previous?'/companies/current/quotations/'+encodeURIComponent(previous):lead?'/companies/current/manual-leads/'+encodeURIComponent(lead):'/companies/current/enquiries/'+encodeURIComponent(id),data=>`${heading('PREPARE A QUOTATION',previous?'Create a new revision':'Create a private draft','Saving does not send anything to the customer. Review the saved draft before issuing it.')}${nav()}<section class="panel purchase-editor">${!previous&&A().navAllowed('/distributor/templates')?ReleaseTools.templatePicker():''}${builder(previous?data:lead?{quote:{source_lead_id:lead}}:{enquiry:data.enquiry})}</section>`);}
 function compare(p){const id=params().get('enquiryId');if(!id)return `${heading('COMPARE QUOTATIONS','Choose an enquiry.','Compare quotations for the same requirement and location.')}${nav()}${link('/customer/enquiries','Open my enquiries and select Compare quotations','btn primary')}`;return A().resource(p,'/customer/comparison?enquiryId='+encodeURIComponent(id),data=>`${heading('COMPARE THE SUPPLIED DETAILS',e(data.enquiry.title),'Latest issued version from each recipient. Expired and withdrawn quotations remain labelled for reference; no ranking is applied.')}${nav()}<p class="purchase-callout">Compare the same quantities, equipment, tax, delivery, installation scope and warranty. A lower total may exclude work you need. Missing terms must be confirmed with each distributor.</p>${link('/customer/journey?id='+data.enquiry.id,'Track this request','btn secondary')}${link('/customer/enquiry?id='+data.enquiry.id,'Enquiry and complete revision history','btn secondary')}<div class="purchase-comparison">${data.quotations.map(({quote:q,items,assistance:a})=>`<article class="panel purchase-section"><p class="eyebrow">DISTRIBUTOR-PROVIDED Â· NOT INDEPENDENTLY VERIFIED</p><h2>${e(q.issuer_snapshot.name)}</h2><p>${e(q.reference)} Â· Version ${q.version}</p>${quoteFacts(q)}${lineView(items)}${assistanceView(a,q.id)}</article>`).join('')}</div>${data.quotations.length?'':empty('No issued quotations to compare.','Drafts are private to the distributor. Issued quotations for this enquiry will appear here.')}`);}
 function notifications(p){const query=new URLSearchParams();query.set('page',params().get('page')||1);return heading('IN-APP UPDATES','Notifications','These are stored in MY SOLAR; email, SMS and WhatsApp delivery is not provided here.')+nav()+A().resource(p,base()+'/notifications?'+query,data=>`<p class="muted">${e(data.unread)} unread update${data.unread===1?'':'s'}.</p><div class="purchase-list">${data.items.map(n=>`<article class="panel purchase-record"><div>${n.read_at?'':status('Unread','gold')}<h2>${e(n.message)}</h2><small>${date(n.created_at)}</small></div><div>${n.enquiry_id?link(screen()+'/enquiry?id='+n.enquiry_id,'Open enquiry','btn secondary'):''}${n.version_id?link(screen()+'/quotation?id='+n.version_id,'Open quotation','text-link'):''}${n.read_at?'':action('Mark as read','read-notification',n.id)}</div></article>`).join('')}</div>${data.items.length?'':empty('No notifications yet.','Real enquiry and quotation events will appear here.')}${pager(data)}`);}
 function page(p){if(['/customer/enquiries','/distributor/leads'].includes(p))return enquiries(p);if(p==='/customer/enquiry/new')return productFirstEnquiry(p);if(['/customer/enquiry','/distributor/enquiry'].includes(p))return enquiryDetail(p);if(['/customer/quotations','/distributor/quotations'].includes(p))return quotations(p);if(['/customer/quotation','/distributor/quotation'].includes(p))return quotationDetail(p);if(p==='/distributor/quotation/new')return newQuote(p);if(p==='/customer/compare')return compare(p);if(['/customer/notifications','/distributor/notifications'].includes(p))return notifications(p);return null;}
 async function changed(result,target){await A().refresh();A().setMessage(result.message||'Saved.');A().navigate(target||routeLocation.hash.slice(1));}
 function perform(fn,f){const user=A().user?.id,company=tenant()?A().activeCompany?.id:null;void A().run(async()=>{try{if(f?.dataset.user&&f.dataset.user!==user||f?.dataset.company&&f.dataset.company!==company)throw new Error('Your account or company changed. Refresh before saving.');await fn();}catch(error){const node=f?.querySelector('.purchase-feedback')||document.querySelector('.purchase-feedback');if(node)node.textContent=error.message;else{A().setMessage(error.message);render();}throw error;}finally{document.querySelectorAll('[data-purchase-action]:disabled').forEach(button=>button.disabled=false);}},f);}
 function builderData(f){const data=Object.fromEntries(new FormData(f));return {revision:Number(data.revision),reference:data.reference,validUntil:data.validUntil,taxMode:data.taxMode,delivery:data.delivery,installation:data.installation,chargesTaxRate:data.chargesTaxRate,included:data.included,excluded:data.excluded,warranty:data.warranty,timeframe:data.timeframe,paymentTerms:data.paymentTerms,assumptions:data.assumptions,installationScope:data.installationScope,estimated:f.elements.estimated.checked,items:[...f.querySelectorAll('.purchase-line')].map(row=>{const item=Object.fromEntries([...row.querySelectorAll('input[name],select[name]')].map(input=>[input.name,input.value]));item.offerRevision=item.offerRevision?Number(item.offerRevision):null;return item;})};}
 // BigInt preview mirrors documented rounding; the server independently validates and calculates.
 function previewTotal(f){try{const d=builderData(f),scaled=(s,n)=>{if(!new RegExp(`^\\d+(?:\\.\\d{1,${n}})?$`).test(s))throw new Error('Enter valid amounts and quantities.');const [whole,part='']=s.split('.');return BigInt(whole)*10n**BigInt(n)+BigInt(part.padEnd(n,'0'));},round=(a,b)=>(a+b/2n)/b,taxed=(amount,rate)=>{if(['unknown','exempt'].includes(d.taxMode)){if(rate)throw new Error('Clear tax rates for unknown or exempt treatment.');return amount;}const r=scaled(rate,2);if(r>10000n)throw new Error('Tax rate must be at most 100%.');return d.taxMode==='inclusive'?amount:amount+round(amount*r,10000n);};let total=0n;for(const x of d.items){const gross=round(scaled(x.quantity,3)*scaled(x.unitPrice,2),1000n),discount=scaled(x.discount,2);if(discount>gross)throw new Error('Discount exceeds line amount.');total+=taxed(gross-discount,x.taxRate);}total+=taxed(scaled(d.delivery,2)+scaled(d.installation,2),d.chargesTaxRate);f.querySelector('#purchase-total').textContent='Preview total: '+money(total)+(d.taxMode==='unknown'?' Â· Tax unconfirmed; this is not a final payable amount.':' Â· '+d.taxMode+' tax treatment.');}catch(error){f.querySelector('#purchase-total').textContent=error.message;}}
 function catalogueAction(button){const row=button.closest('.purchase-line'),f=button.closest('form'),picker=row.querySelector('.purchase-catalogue-picker');
  if(button.hasAttribute('data-catalogue-clear')){row.querySelector('[name="offerId"]').value='';row.querySelector('[name="offerRevision"]').value='';row.querySelector('[data-offer-note]').textContent='Seller source cleared. Supplied line details are retained.';row.querySelector('[name="productId"]').value='';picker.textContent='Catalogue link cleared. The supplied line details are retained.';return;}
  if(button.dataset.cataloguePick){const product=catalogueChoices.get(button.dataset.cataloguePick);if(!product)return;row.querySelector('[name="offerId"]').value='';row.querySelector('[name="offerRevision"]').value='';row.querySelector('[data-offer-note]').textContent='Catalogue definition selected; no seller offer linked.';const values={productId:product.id,description:product.name,brand:product.brand,model:product.model,unit:product.unit,specifications:Object.entries(product.attributes||{}).map(([key,value])=>`${product.attribute_schema?.[key]?.label||key}: ${value} ${product.attribute_schema?.[key]?.unit||''}`).join('; ').slice(0,300)};for(const [key,value] of Object.entries(values))row.querySelector(`[name="${key}"]`).value=value||'';picker.textContent='Catalogue information copied. Enter your own quotation price and confirm the scope and terms.';previewTotal(f);return;}
  if(button.hasAttribute('data-catalogue-open'))picker.innerHTML='<label>Find a published product or service<input type="search" class="purchase-catalogue-search" maxlength="100"></label><button type="button" class="btn secondary" data-catalogue-search="1">Search catalogue</button><div class="purchase-catalogue-results" aria-live="polite"></div>';
  const page=Number(button.dataset.catalogueSearch||1),search=picker.querySelector('.purchase-catalogue-search').value;perform(async()=>{const result=await A().api('/public/products?'+new URLSearchParams({search,page}));if(!picker.isConnected)return;for(const product of result.items)catalogueChoices.set(product.id,product);picker.querySelector('.purchase-catalogue-results').innerHTML=result.items.map(product=>`<div class="purchase-catalogue-choice"><p><strong>${e(product.name)}</strong><br>${e([product.brand,product.model].filter(Boolean).join(' Â· '))}</p><button type="button" class="btn secondary" data-catalogue-pick="${e(product.id)}">Use this item</button></div>`).join('')+(result.items.length?'':'<p>No published definitions match.</p>')+`<div class="purchase-nav">${page>1?`<button type="button" class="btn secondary" data-catalogue-search="${page-1}">Previous</button>`:''}${page*result.pageSize<result.total?`<button type="button" class="btn secondary" data-catalogue-search="${page+1}">Next</button>`:''}</div>`;},f);
 }
 function reviewChange(event){
  const f=event.target.closest('.purchase-form');
  if(!f)return;
  if(f.matches('#purchase-builder'))previewTotal(f);
  if(!f.matches('#purchase-enquiry')||event.target.name==='recipient'||!preview)return;
  // A HeroUI select can emit a change while React is replacing the form's children.
  const targetCompany=f.elements.targetCompanyId;
  const send=f.querySelector('[data-operation="send"]');
  if(!targetCompany||!send)return;
  if(preview.data!==eligibilityKey(enquiryData(f),targetCompany.value)){
   preview=null;selected.clear();send.disabled=true;
   invalidateRecipients(f,'Installation location, service, product or recipient mode changed. Select Find eligible distributors to review recipients again.');
  }else updateSelection(f);
 }
 document.addEventListener('input',reviewChange);
 document.addEventListener('change',reviewChange);
 document.addEventListener('change',event=>{const input=event.target;if(input.name!=='recipient'||!input.closest('#purchase-enquiry'))return;if(input.checked){if(selected.size>=10){input.checked=false;announce('Choose at most ten distributors.');return;}selected.set(input.value,input.dataset.name);}else selected.delete(input.value);updateSelection(input.form);});
 document.addEventListener('click',event=>{
  const toggle=event.target.closest('[data-quote-toggle-products]');
  if(toggle){
   const grid=document.getElementById(toggle.getAttribute('aria-controls')),expanded=toggle.getAttribute('aria-expanded')!=='true';
   grid.hidden=!expanded;
   toggle.setAttribute('aria-expanded',String(expanded));
   const label=expanded?'Fewer products':'More products';
   toggle.textContent=window.CustomerLocale?.text(label)||label;
   return;
  }
  const choice=event.target.closest('[data-quote-product]');if(choice){const f=choice.closest('#purchase-enquiry');if(!f)return;f.elements.productId.value=choice.dataset.quoteProduct||'';f.elements.categoryId.value=choice.dataset.quoteCategory||'';f.elements.offerId.value='';f.elements.service.value=choice.dataset.quoteService||'';f.elements.helpMeChoose.value=choice.dataset.quoteHelp||'false';f.elements.requestedItem.value=choice.dataset.quoteTitle||'';if(choice.dataset.quoteProject)f.elements.projectType.value=choice.dataset.quoteProject;f.querySelectorAll('[data-quote-product]').forEach(card=>{const active=card===choice;card.classList.toggle('is-selected',active);card.setAttribute('aria-pressed',String(active));});const statusNode=f.querySelector('[data-quote-choice-status]');if(statusNode)statusNode.textContent='Selected: '+(choice.dataset.quoteTitle||'solar solution');selected.clear();f.elements.productId.dispatchEvent(new Event('input',{bubbles:true}));return;}
  const view=event.target.closest('[data-quote-view]');
  if(view&&preview&&view.dataset.quoteView!==discoveryView){
   const f=view.closest('#purchase-enquiry');
   if(!f)return;
   discoveryView=view.dataset.quoteView;
   renderMarketplaceResults(f,true);
  }
 });
 document.addEventListener('submit',event=>{const f=event.target;if(!f.matches('.purchase-form'))return;event.preventDefault();const operation=event.submitter?.dataset.operation,d=Object.fromEntries(new FormData(f));perform(async()=>{
  if(f.matches('#purchase-filter')){const q=new URLSearchParams();for(const [key,value] of Object.entries(d))if(value)q.set(key,value);A().navigate(path()+'?'+q);return;}
  if(f.matches('#purchase-enquiry')){if(operation==='match'){selected.clear();await match(f);return;}const data=enquiryData(f);if(!preview||preview.user!==A().user?.id||preview.data!==eligibilityKey(data,f.elements.targetCompanyId.value))throw new Error('Review the eligible recipients before submitting.');const saved=await A().api('/customer/enquiries','POST',{...data,companyIds:[...selected.keys()],submissionKey:d.submissionKey,...(d.growthLinkId && selected.size===1 && {growthLinkId:d.growthLinkId})});await changed(saved,'/customer/enquiry?id='+encodeURIComponent(saved.id));}
  else if(f.matches('#purchase-message')){const id=d.id;delete d.id;await changed(await A().api(base()+'/enquiries/'+id+'/messages','POST',d));}
  else if(f.matches('#purchase-note'))await changed(await A().api(base()+'/enquiries/'+d.id+'/notes','POST',{body:d.body}));
  else if(f.matches('#purchase-request')){const id=d.id;delete d.id;d.revision=Number(d.revision);d.enquiryRevision=Number(d.enquiryRevision);await changed(await A().api('/customer/quotations/'+id+'/actions','POST',d));}
  else if(f.matches('#purchase-review')){const id=d.id;delete d.id;d.revision=Number(d.revision);await changed(await A().api('/companies/current/quotations/'+id+'/review','POST',d));}
    else if(f.matches('#purchase-builder')){const payload=builderData(f),endpoint=d.id?'/quotations/'+d.id:d.leadId&&!d.enquiryId?'/manual-leads/'+d.leadId+'/quotations':'/enquiries/'+d.enquiryId+'/quotations';const result=await A().api('/companies/current'+endpoint,d.id?'PUT':'POST',payload);await changed(result,'/distributor/quotation?id='+result.id);}
 },f);});
 document.addEventListener('click',event=>{const ownOffer=event.target.closest('[data-own-offer-open],[data-own-offer-search],[data-own-offer-pick]');if(ownOffer){ownOfferAction(ownOffer);return;}const catalogue=event.target.closest('[data-catalogue-open],[data-catalogue-search],[data-catalogue-pick],[data-catalogue-clear]');if(catalogue){catalogueAction(catalogue);return;}const add=event.target.closest('[data-add-line]'),remove=event.target.closest('[data-remove-line]');if(add){const f=add.form;if(f.querySelectorAll('.purchase-line').length>=20){announce('At most twenty line items.');return;}f.querySelector('#purchase-line-editor').insertAdjacentHTML('beforeend',lineEditor());return;}if(remove){const f=remove.form;if(f.querySelectorAll('.purchase-line').length===1){announce('Keep at least one line item.');return;}remove.closest('.purchase-line').remove();previewTotal(f);return;}
  const b=event.target.closest('[data-purchase-action]');if(!b)return;const operation=b.dataset.purchaseAction,id=b.dataset.id,revision=Number(b.dataset.revision);perform(async()=>{b.disabled=true;if(operation==='match-page'){await match(b.closest('form'),revision);return;}if(operation==='view-enquiry'){await changed(await A().api(base()+'/enquiries/'+id+'/view','POST',{}));return;}if(operation==='read-notification'){await changed(await A().api(base()+'/notifications/'+id+'/read','POST',{}));return;}if(['close','cancel','clear_preference'].includes(operation)){await changed(await A().api('/customer/enquiries/'+id+'/actions','POST',{revision,action:operation}));return;}if(tenant())await changed(await A().api(base()+'/quotations/'+id+'/actions','POST',{revision,action:operation}));else await changed(await A().api('/customer/quotations/'+id+'/actions','POST',{revision,enquiryRevision:Number(b.dataset.enquiryRevision||1),action:operation,body:''}));},b.closest('form'));});
 window.addEventListener('hashchange',()=>{preview=null;selected.clear();});
 return {page,routeTabs,customerEnquiryPage:page=>customerInboxPage(page,'/customer/enquiries'),customerInboxPage,updateEnquiryLanguage,rememberQuotationFilters};
})();
