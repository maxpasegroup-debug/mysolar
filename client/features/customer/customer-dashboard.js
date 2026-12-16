/* Customer presentation only; all records and actions retain their existing API guards. */
window.CustomerDashboard=(()=>{
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
 const e=v=>escapeHTML(v??''),copy=(key,values)=>CustomerLocale.text(key,values),s=(key,values)=>e(copy(key,values)),L=(url,key,cls='')=>link(url,s(key)+(key==='View all'?icon('arrow'):''),cls);
 const primary=[['/customer/home','home','Home'],['/vendors','users','Find Solar Companies'],['/search','box','Solar Products'],['/customer/enquiry/new?guided=1','file','Get a quote'],['/customer/enquiries','file','My requests'],['/customer/orders','box','Orders & installation'],['/support','headset','Help']];
 let summary=null,identity=null,catalogue=null,unread=null;
 function svg(name){const shapes={globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 7h14M5 17h14"/>',headset:'<path d="M4 14v-3a8 8 0 0 1 16 0v3M5 12H3v7h4v-7ZM19 12h2v7h-4v-7ZM18 19c0 3-3 3-6 3"/>'};return shapes[name]?`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`:icon(name);}
 const allowed=url=>!url.startsWith('/customer/')||Account.navAllowed(url.split('?')[0]);
 function syncIdentity(){
  if(identity===Account.user?.id)return;
  identity=Account.user?.id;summary=null;catalogue=null;unread=null;
 }
 function sync(data){
  syncIdentity();
  // A cached home response can be rendered again after a newer inbox read.
  if(summary!==data){catalogue=null;summary=data;unread=data.unreadCount;}
  updateBadges();
 }
 const number=value=>new Intl.NumberFormat(locale+'-IN').format(value);
 function money(paise){
  const value=BigInt(paise),absolute=value<0n?-value:value;
  const decimal=(value<0n?'-':'')+(absolute/100n)+'.'+String(absolute%100n).padStart(2,'0');
  return new Intl.NumberFormat(locale+'-IN',{style:'currency',currency:'INR'}).format(decimal);
 }
 function unreadCount(){
  return Number.isSafeInteger(unread)&&unread>0?number(unread):'';
 }
 function badge(){
  const count=unreadCount();
  return count?`<span class="cd-unread">${count}</span>`:'';
 }
 function notificationLabel(){
  const count=unreadCount();
  return count?copy('Notifications')+' · '+copy('{count} unread',{count}):copy('Notifications');
 }
 function updateBadges(){
  document.querySelectorAll('[data-cd-unread]').forEach(n=>{
   if(n.matches('.cd-notification-count'))n.textContent=unreadCount();
   else n.innerHTML=badge();
  });
  document.querySelector('.cd-bell')?.setAttribute('aria-label',notificationLabel());
 }
 function language(){
  const options=CustomerLocale.languages.map(([code,native,name])=>`<option value="${code}" lang="${code}" ${locale===code?'selected':''}>${e(native)}${native!==name?' · '+e(name):''}</option>`).join('');
  const note=!CustomerLocale.complete(locale)?copy('English fallback'):'';
  return `<label class="cd-language">${svg('globe')}<span class="sr-only">${s('Interface language')}</span><select id="customer-language" aria-label="${s('Interface language')}" aria-describedby="customer-language-status">${options}</select><span id="customer-language-status" class="sr-only">${e(note)}</span></label>`;
 }
 function activeTab(){
  if(window.Experience?.isCompanyDiscovery(currentPath))return '/vendors';
  if(currentPath==='/customer/quotations')return '/customer/enquiries';
  return currentPath;
 }
 function menu(items){
  const activePath=activeTab();
  return items.filter(([url])=>allowed(url)).map(([url,i,title])=>{
   const external=!url.startsWith('/customer/')&&url.startsWith('/')&&!['/search','/vendors'].includes(url);
   if(url==='/support')return `<a class="nav-item dashboard-rail-help" href="/support">${svg(i)}<span>${s(title)}</span><span class="dashboard-help-action">${s('Contact Us')}${icon('arrow')}</span></a>`;
   const body=svg(i)+`<span>${s(title)}</span>`+(title==='Notifications'?'<span data-cd-unread>'+badge()+'</span>':'');
   const cls='nav-item'+(activePath===url.split('?')[0]?' active':'');
   return external?`<a class="${cls}" href="${url}">${body}</a>`:link(url,body,cls);
  }).join('');
 }
 function customerBrand(){
  return link('/customer/home',PublicHeader.logo(),'brand cd-brand-link');
 }
 function shell(content){
  syncIdentity();
  const name=Account.user?.name||'',initials=name.trim().split(/\s+/).slice(0,2).map(x=>Array.from(x)[0]||'').join('').toUpperCase();
  const productSearch=window.Experience?.isCompanyDiscovery(currentPath)?'':new URLSearchParams(routeLocation.hash.split('?')[1]||'').get('search')||'';
  const profileLink=name&&allowed('/customer/settings')?link('/customer/settings',
   `<span class="person" aria-hidden="true">${e(initials)}</span><span><strong>${e(name)}</strong><small>${s('My Profile')}</small></span>${icon('chevron')}`,
   'workspace-person dashboard-profile-link'+(currentPath==='/customer/settings'?' active':'')):'';
  return `<div class="customer-desktop-shell" dir="${locale==='ur'?'rtl':'ltr'}"><header class="cd-header"><div class="cd-brand">${customerBrand()}</div><button class="icon-button mobile-toggle" data-action="menu" aria-label="${s('Open navigation')}" data-open-label="${s('Open navigation')}" data-close-label="${s('Close navigation')}" aria-expanded="${mobileOpen}">${icon('menu')}</button>${currentPath==='/search'?'<span class="cd-search-spacer" aria-hidden="true"></span>':`<form id="customer-dashboard-search" class="cd-search" role="search">${icon('search')}<label class="sr-only" for="customer-search">${s('Search solar products and brands')}</label><input id="customer-search" name="search" type="search" maxlength="100" placeholder="${s('Search solar products and brands')}" value="${e(productSearch)}"><button class="sr-only" type="submit">${s('Explore Products')}</button></form>`}${language()}${allowed('/customer/notifications')?`<a class="cd-bell" href="#/customer/notifications" aria-label="${e(notificationLabel())}">${icon('bell')}<span data-cd-unread>${badge()}</span></a>`:'<span></span>'}<details class="cd-profile" aria-label="${s('Account menu')}"><summary><span class="cd-avatar">${e(initials)}</span><span class="cd-user-name">${e(name)}</span>${icon('chevron')}</summary><div>${L('/customer/settings','My Profile')}${L('/account-security','Account security')}${L('/customer/referrals','Refer a friend')}<button data-account-action="logout">${s('Sign out')}</button></div></details></header>${mobileOpen?`<button class="sidebar-scrim" aria-label="${s('Close navigation')}" data-action="menu"></button>`: ''}<aside class="sidebar cd-sidebar ${mobileOpen?'open':''}"><div class="cd-drawer-heading">${customerBrand()}<button class="sidebar-close icon-button" data-action="menu" aria-label="${s('Close navigation')}">${icon('close')}</button></div><nav aria-label="${s('Workspace navigation')}">${menu(primary)}</nav>${profileLink}</aside><div class="workspace cd-workspace"><main id="main" class="workspace-main cd-main" tabindex="-1">${locale!=='en'?`<p class="cd-translation-note">${s('Some content remains in English. Financial and legal text is shown as supplied.')}</p>`:''}${currentPath==='/customer/home'?homeGreeting():''}${content}</main></div></div>`;
 }
 function updateContent(content){
  const template=document.createElement('template');
  template.innerHTML=shell(content)+Experience.mobileNavigation('customer');
  const workspace=document.querySelector('.customer-desktop-shell');
  workspace.dir=template.content.querySelector('.customer-desktop-shell').dir;
  workspace.querySelector('.cd-main').replaceChildren(...template.content.querySelector('.cd-main').childNodes);
  return template.content;
 }
 function loadProducts(page=1){
  const request={page,data:catalogue?.data};
  catalogue=request;
  Account.api('/public/products?kind=product&pageSize=8&page='+page).then(data=>{
   request.data=data;
  }).catch(()=>{request.error=true;}).finally(()=>{
   if(catalogue!==request||currentPath!=='/customer/home')return;
   render();
  });
 }
 function productList(data){
  if(!data?.items?.length)return '';
  const rows=data.items.map(product=>link('/product?id='+encodeURIComponent(product.id),e(product.name),'cd-catalogue-item')).join('');
  return `<div class="cd-catalogue-list"><h3>${s('Solar Products')} <small>${number(data.total)}</small></h3><div class="cd-catalogue-rows">${rows}</div></div>`;
 }
 function products(){
  if(!catalogue)loadProducts();
  if(catalogue.error)return `<div class="cd-catalogue-empty" role="alert">${icon('box')}<div><p>${s('Products could not be loaded.')}</p><button type="button" class="text-link" data-cd-retry>${s('Try again')}</button></div></div>`;
  if(!catalogue.data)return Account.loading('product',8,copy('Loading published products…'));
  const data=catalogue.data;
  if(!data.total)return `<div class="cd-catalogue-empty">${icon('box')}<div><p>${s('No published products are available yet.')}</p>${L('/categories','Browse categories or ask for help choosing solar.','text-link')}</div></div>`;
  const categories=(data.categories||[]).filter(c=>c.has_products!==false&&!c.parent_id&&c.kind!=='service'&&(!('discovery_key' in c)||c.discovery_key));
  return '<div class="cd-products">'+categories.map((c,i)=>link('/search?category='+encodeURIComponent(c.id),`<span class="cd-product-picture">${productArt(c.slug,i)}</span><strong>${e(c.localized_names?.[locale]||copy(c.name))}</strong>`,'cd-product')).join('')+'</div>';

 }
 function productArt(slug,i){
  if(slug==='complete-solar-systems')return '<img src="/assets/dashboard-solar-home.webp" alt="" loading="lazy">';
  if(slug==='solar-pumps')return '<img src="/assets/solar-lighting-pumps.svg" alt="" loading="lazy">';
  const kind=/panel/.test(slug)?0:/inverter/.test(slug)?1:/batter/.test(slug)?2:/heat/.test(slug)?3:/mount/.test(slug)?4:/accessor|cables/.test(slug)?5:i%6;return '<svg viewBox="'+(kind*362)+' 105 362 490" aria-hidden="true"><defs><clipPath id="cd-product-clip-'+kind+'"><rect x="'+(kind*362)+'" y="105" width="362" height="490"/></clipPath></defs><image href="/assets/dashboard-category-illustrations.webp" width="2172" height="724" clip-path="url(#cd-product-clip-'+kind+')"/></svg>';}
 function recordUrl(kind,id){
  if(kind==='enquiries')return '/customer/journey?id='+encodeURIComponent(id);
  if(kind==='review'||kind==='preferred'||kind==='quotations')return '/customer/quotation?id='+encodeURIComponent(id);
  return '/customer/business-record?kind='+encodeURIComponent(kind)+'&id='+encodeURIComponent(id);
 }
 function date(value){if(!value)return '';const d=new Date(value);return Number.isNaN(d.valueOf())?'':new Intl.DateTimeFormat(locale+'-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(d);}
 function first(section){return section?.items?.[0]||null;}
 function nextStep(data){
  const sections=data.sections||[],find=key=>sections.find(section=>section.key===key),item=key=>first(find(key));
  let r,url,label,title,description,count;
  if((r=item('confirmation'))){title='Review your order';description=r.customer_confirmed_at?'Your confirmation is recorded. The distributor still needs to agree.':r.acceptance_mode==='in_app'?'Review the recorded order terms before deciding whether to confirm.':'Contact your distributor to review the recorded agreement.';url=recordUrl('orders',r.id);label='Open order';}
  else if((r=item('review'))){title='Review your quotations';description='Compare the supplied price, equipment, installation details and validity before choosing.';url=recordUrl('review',r.id);label='Review quotation';}
  else if((r=item('service'))){title='Check your service request';description='Open the latest recorded update or add a message to your request.';url=recordUrl('service',r.id);label='Open service request';}
  else if((r=find('projects')?.items?.find(project=>!['completed','cancelled'].includes(project.status)))){title='Check installation progress';description='See the latest progress your solar company has recorded.';url=recordUrl('projects',r.id);label='View installation';}
  else if((r=item('orders'))){title='Track your order';description='See the order status and any recorded fulfilment or installation updates.';url=recordUrl('orders',r.id);label='View order';}
  else if((r=find('invoices')?.items?.find(invoice=>Number(invoice.outstanding)>0))){title='Review your invoice';description='Check the amount and due date recorded by your solar company. MY SOLAR does not take payment here.';url=recordUrl('invoices',r.id);label='View invoice';}
  else if(data.home?.enquiry&&!['closed','cancelled'].includes(data.home.enquiry.status)){r=data.home.enquiry;title='Track your request';count=Number(r.quotation_count)||0;description=count===1?'One quotation is recorded. Review its details before choosing.':count?'{count} quotations are recorded. Review their details before choosing.':'Your request is saved. Check its latest recorded messages and seller responses.';url=count?'/customer/compare?enquiryId='+encodeURIComponent(r.id):'/customer/journey?id='+encodeURIComponent(r.id);label=count?'Compare quotations':'View request';}
  else if((r=item('preferred'))){title='Open your preferred quotation';description='Your preference is saved, but it is not an order. Review the terms and contact the seller about next steps.';url=recordUrl('preferred',r.id);label='View quotation';}
  else{title='Start with what you need';description='Tell us a little about your project. You do not need to know the system size to get started.';url='/customer/enquiry/new?guided=1';label='Continue';}
  return {title,description,url,label,count:count?number(count):undefined};
 }
 function recordMarkup(key,record){
  const type=key==='review'||key==='preferred'?'Quotation':key==='confirmation'||key==='orders'?'Order':key==='projects'?'Installation':key==='invoices'?'Invoice':key==='service'?'Service request':'Request';
  const linkKind=key==='review'||key==='preferred'?'quotations':key==='confirmation'?'orders':key;
  const href=recordUrl(linkKind,record.id),label=record.label||record.company||copy(type);
  const details=[record.company,record.status&&copy(record.status.replaceAll('_',' '))].filter(Boolean);
  if(record.scheduled_date)details.push(copy('Scheduled {date}',{date:date(record.scheduled_date)}));
  if(record.milestone_count)details.push(copy('{complete} of {total} milestones recorded',{
   complete:number(record.recorded_complete),total:number(record.milestone_count)
  }));
  if(record.total_paise!=null){
   details.push(money(record.total_paise));
   if(record.estimated)details.push(copy('Estimate'));
   if(record.tax_mode==='unknown')details.push(copy('Tax unconfirmed'));
  }
  if(record.outstanding!=null)details.push(copy('Recorded balance {amount}',{amount:money(record.outstanding)}));
  return `<article class="cd-record-card" data-record-id="${e(record.id)}">${link(href,`<div><span class="cd-record-kind">${s(type)}</span><h3>${e(label)}</h3><p>${e(details.join(' · '))}</p></div><span class="cd-record-open" aria-hidden="true">${icon('chevron')}</span>`,'cd-record-link')}</article>`;
 }
 function groupMarkup(data){
  const groups=[
   {title:'My requests',keys:['enquiries','review','preferred'],href:'/customer/enquiries'},
   {title:'Orders & installation',keys:['confirmation','orders','projects'],href:'/customer/orders'},
   {title:'Invoices',keys:['invoices'],href:'/customer/invoices'},
   {title:'Service',keys:['service'],href:'/customer/service'}
  ];
  const sections=data.sections||[];
  return groups.map(group=>{
   const lists=group.keys.map(key=>{
    const section=sections.find(item=>item.key===key);
    if(!section?.items?.length)return '';
    const cards=section.items.map(record=>recordMarkup(key,record)).join('');
    const more=section.total>section.items.length
     ? `<div data-cd-more-records="${key}"></div>` : '';
    return `<div class="cd-record-list">${cards}${more}</div>`;
   }).join('');
   if(!lists)return '';
   return `<section class="cd-home-group"><div class="cd-group-heading"><strong>${s(group.title)}</strong>${L(group.href,'View all','text-link')}</div>${lists}</section>`;
  }).join('');
 }
 function homeGreeting(){
  const name=Account.user?.name||'';
  return `<div class="cd-home-heading"><h1>${s('Hello')}${name?`, <bdi>${e(name)}</bdi>`:''}</h1><p>${s('Your requests, orders and next steps in one place.')}</p></div>`;
 }
 function overviewMetrics(data){
  if(!Array.isArray(data.sections)||!Array.isArray(data.permissions))return '';
  const totals=new Map(data.sections.map(section=>[section.key,section.total]));
  const metrics=[
   ['customer.enquiries.own','Active requests','/customer/enquiries',totals.get('enquiries')??0],
   ['customer.quotations.own','Quotes to review','/customer/quotations',totals.get('review')??0],
   ['customer.orders.own','Confirmed orders','/customer/orders',totals.get('orders')??0],
   ['customer.installation.own','Installations','/customer/installation',totals.get('projects')??0],
   ['customer.orders.own','Open service requests','/customer/service',totals.get('service')??0],
   ['customer.profile','Unread updates','/customer/notifications',unread]
  ];
  const tiles=metrics.filter(([permission,,,value])=>data.permissions.includes(permission)&&Number.isSafeInteger(value)).map(([,title,url,value])=>
   link(url,`<span>${s(title)}</span><div><strong>${number(value)}</strong>${icon('arrow')}</div>`,'cd-metric'+(url==='/customer/notifications'?' cd-metric-accent':''))
  ).join('');
  return tiles?`<div class="cd-metrics">${tiles}</div>`:'';
 }
 function page(data){
  sync(data);
  const next=nextStep(data);
  const emptyRecords=`<section class="cd-empty-state">${icon('file')}<div><h3>${s('Nothing needs your attention yet.')}</h3><p>${s('Your saved requests, orders, installation updates and service requests will appear here.')}</p></div></section>`;
  return `<div class="cd-dashboard-v2">${overviewMetrics(data)}
    <section class="cd-catalogue cd-catalogue-v2"><div class="cd-v2-section-title"><h2>${s('Explore by category')}</h2>${L('/search','View all products','cd-all-products')}</div>${products()}</section>
    <div class="cd-home-overview">
      <section class="cd-next-step" aria-labelledby="cd-next-title">
        <div><p class="cd-next-eyebrow">${icon('spark')}${s('NEXT STEP')}</p><h2 id="cd-next-title">${s(next.title)}</h2><p>${s(next.description,{count:next.count})}</p></div>
        ${link(next.url,s(next.label)+icon('arrow'),'cd-next-action')}
      </section>
      <section class="cd-active-records panel" aria-labelledby="cd-records-title">
        <div class="cd-active-heading"><h2 id="cd-records-title">${s('Your active records')}</h2></div>
        <div class="cd-home-groups">${groupMarkup(data)||emptyRecords}</div>
      </section>
    </div>
    ${catalogue?.error?'':productList(catalogue?.data)}
  </div>`;
 }
 function decorate(){
  if(!document.querySelector('.customer-desktop-shell'))return;
  syncIdentity();
  const userId=identity;
  const inbox=currentPath==='/customer/notifications'&&document.querySelector('[data-customer-reminder-actions]');
  if(inbox&&userId&&inbox.dataset.user===userId){
   const raw=inbox.dataset.unreadCount;
   if(/^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw)))unread=Number(raw);
  }
  updateBadges();translateForm();
  document.querySelectorAll('.cd-sidebar .nav-item.active').forEach(a=>a.setAttribute('aria-current','page'));
  if(userId&&!summary&&unread===null&&currentPath!=='/customer/home'){
   void Account.api('/customer/experience/overview').then(data=>{
    if(identity===userId&&Account.user?.id===userId&&!summary&&unread===null)sync(data);
   }).catch(()=>{});
  }
 }
 function translateForm(){
  const host=document.querySelector('.customer-desktop-shell');if(!host)return;
  for(const element of host.querySelectorAll('main label,main button,main summary,main legend,main th,main [data-quote-copy],main [data-customer-copy]')){
   for(const node of element.childNodes){
    if(node.nodeType!==Node.TEXT_NODE||!node.textContent.trim())continue;
    const key=element.dataset.customerCopy||element.dataset.quoteCopy||node.customerCopyKey||CustomerLocale.keyFor(node.textContent.trim());
    if(key){node.customerCopyKey=key;node.textContent=copy(key);}
   }
  }
 }
 function translateChrome(){
  const workspace=document.querySelector('.customer-desktop-shell');
  if(!workspace)return;
  const enhanced=Boolean(workspace.querySelector('.cd-language-trigger')&&heroScreens);
  const searchValue=workspace.querySelector('#customer-search')?.value;
  if(enhanced)heroScreens.cleanupNavigation();
  mobileOpen=false;
  workspace.dir=locale==='ur'?'rtl':'ltr';
  const template=document.createElement('template');
  template.innerHTML=shell('');
  for(const selector of ['.cd-header','.cd-sidebar']){
   const old=workspace.querySelector(selector),fresh=template.content.querySelector(selector);
   if(old&&fresh)old.replaceWith(fresh);
  }
  addPlatformNavigation('customer');
  const quickNav=document.querySelector('.mobile-work-nav');
  if(quickNav)quickNav.outerHTML=Experience.mobileNavigation('customer');
  if(enhanced)heroScreens.mountScreen(currentPath,()=>{mobileOpen=false;},{navigationOnly:true});
  const search=workspace.querySelector('#customer-search');
  if(search&&searchValue!==undefined)search.value=searchValue;
  decorate();
 }
 document.addEventListener('submit',event=>{if(event.target.id!=='customer-dashboard-search')return;event.preventDefault();const q=String(new FormData(event.target).get('search')||'').trim();Account.navigate('/search'+(q?'?search='+encodeURIComponent(q):''));});
 document.addEventListener('click',event=>{if(event.target.closest('[data-cd-retry]'))loadProducts(catalogue?.page||1);for(const el of document.querySelectorAll('.cd-profile[open]'))if(!el.contains(event.target))el.open=false;});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'){const open=document.querySelector('.cd-profile[open]');if(open){open.open=false;open.querySelector('summary').focus();}}});
 function catalogueData(){return catalogue?.data;}
 function rememberPage(data){catalogue={page:data.page,data};}
 return {shell,activeTab,updateContent,page,recordMarkup,decorate,sync,primary,translateChrome,translateForm,catalogueData,rememberPage};
})();
