/* Phase 1: browser-only interface. No authentication, API calls or business writes. */
const workspaceRoute = globalThis.SolarNavigation || globalThis.location;
const icons = {
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  home:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-17a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 4v3"/>',
  file:'<path d="M5 3h9l5 5v13H5Z"/><path d="M14 3v6h5M8 13h8m-8 4h6"/>',
  box:'<path d="m3 7 9-4 9 4v10l-9 4-9-4Zm0 0 9 5 9-5m-9 5v9M7 5l10 5"/>',
  tool:'<path d="m14 6 4 4 4-4a7 7 0 0 1-9 9L6 22l-4-4 7-7a7 7 0 0 1 9-9Z"/>',
  wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8h18m-5 5h5v4h-5Z"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3h.01"/>',
  lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  settings:'<path d="m10 3-1 3-3 1-3-1-1 4 3 2v3l-2 2 3 3 3-1 3 1 1 2 4-1v-3l2-2 3-1-1-4-3-1-1-3h-3l-2-2Z"/><circle cx="12" cy="12" r="3"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>',
  search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  spark:'<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  logout:'<path d="M9 4H4v16h5m5-14 6 6-6 6m-6-6h12"/>',
  compare:'<path d="M8 3v18M16 3v18M4 7h8M12 17h8"/><circle cx="8" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
  leaf:'<path d="M20 3C7 2 1 10 6 17s15 1 14-14ZM5 21 16 9"/>',
  bell:'<path d="M5 17h14l-2-4V9A5 5 0 0 0 7 9v4Zm5 3h4"/>',
};
const icon = (name, cls='') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.grid}</svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const themeDefaults = {name:'Sunfield Energy', tagline:'Your neighbourhood solar partner', primary:'#601c2b', accent:'#d8ab55', logo:''};
let theme = {...themeDefaults};
let locale = window.CustomerLocale?CustomerLocale.load():'en';
let mobileOpen = false;
const t = value => I18n.text(value,locale);
const link = (path, label, cls='') => {
  const base=path.split('?')[0];
  const demo=Account.isDemo() && (base==='/sia'||routes[base]?.[0]==='customer'||routes[base]?.[0]==='distributor'||base==='/storefront/preview');
  return `<a class="${cls}" href="#${escapeHTML(path+(demo&&!path.includes('demo=')?(path.includes('?')?'&':'?')+'demo=1':''))}">${label}</a>`;
};
const button = (label, action, cls='btn secondary') => `<button class="${cls}" data-action="${action}" ${action==='menu'?`aria-label="${mobileOpen?'Close navigation':'Open navigation'}" aria-expanded="${mobileOpen}"`:action==='notifications'?'aria-label="Notifications preview"':''}>${label}</button>`;
const routes = {
  '/distributor/vceo':['distributor','Virtual CEO'],
 '/distributor/service-contracts':['distributor','Maintenance commitments'], '/customer/service-contracts':['customer','My maintenance'],
 '/distributor/equipment':['distributor','Equipment passports'], '/customer/equipment':['customer','My equipment'],
 '/platform/locations':['public','PIN mapping import'], '/platform/mail':['public','Mail queue'], '/platform/costs':['public','Recorded operating costs'], '/platform/white-label-requests':['public','Branded platform enquiries'], '/distributor/website':['distributor','Your branded page'], '/platform/operations':['public','Operations health'], '/distributor/import':['distributor','Import records'], '/distributor/templates':['distributor','Quotation templates'],
 '/account/reminders':['public','My reminder preferences'], '/account-security':['public','Account security'],
  '/distributor/partners':['distributor','B2B Partner Network'],
  '/platform/commercial':['public','Commercial controls'], '/platform/plans':['public','Subscription plans'], '/platform/plan':['public','Plan terms'], '/platform/subscriptions':['public','Company subscriptions'], '/platform/subscription':['public','Company commercial details'], '/platform/commercial-history':['public','Commercial history'], '/distributor/subscription':['distributor','Plan and access status'], '/customer/sia':['customer','Ummukulsu Purchase Assistant'], '/app-info':['public','MY SOLAR on mobile'], '/customer/documents':['customer','Documents and snapshots'], '/distributor/reports':['distributor','Management reports'], '/distributor/field':['distributor','My field work'], '/distributor/work-reports':['distributor','My work updates'],
  '/distributor/crm':['distributor','Lead pipeline'], '/distributor/customers':['distributor','Customers'], '/distributor/orders':['distributor','Orders'], '/distributor/procurement':['distributor','Procurement'], '/distributor/suppliers':['distributor','Suppliers'], '/distributor/payables':['distributor','Supplier bills'], '/distributor/tasks':['distributor','My tasks'], '/distributor/record':['distributor','Business record'], '/distributor/new':['distributor','Create business record'], '/customer/business-record':['customer','Business record'], '/customer/invoices':['customer','My invoices'], '/customer/service':['customer','Service requests'],
  '/customer/enquiry/new':['customer','Request a quotation'], '/customer/enquiry':['customer','Enquiry details'], '/customer/quotation':['customer','Quotation details'], '/customer/notifications':['customer','Notifications'],
  '/distributor/enquiry':['distributor','Enquiry details'], '/distributor/quotation/new':['distributor','Prepare quotation'], '/distributor/quotation':['distributor','Quotation details'], '/distributor/notifications':['distributor','Notifications'],
  '/categories':['public','Energy categories'], '/search':['public','Search products'], '/product':['public','Product details'], '/vendor':['public','Distributor profile'],
  '/distributor/catalogue':['distributor','Energy catalogue'], '/distributor/offers':['distributor','My offers'], '/distributor/offer':['distributor','Edit offer'], '/distributor/service-areas':['distributor','Service areas'],
  '/platform/catalogue':['public','Shared catalogue'], '/platform/product':['public','Product definition'], '/platform/categories':['public','Category management'], '/platform/offers':['public','Offer review queue'], '/platform/offer':['public','Review offer'],
  '/distributor/public-profile':['distributor','My Public Profile'], '/distributor/white-label':['distributor','Own the Automation'], '/distributor/setup':['distributor','Company setup'], '/distributor/branding':['distributor','Brand identity'], '/distributor/audit':['distributor','Company audit trail'], '/distributor/team':['distributor','Team Management'], '/distributor/employment':['distributor','My employment'],
  '/platform':['public','Platform administration'], '/platform/company':['public','Company review'], '/platform/settings':['public','Proposed commercial settings'], '/platform/referrals':['public','Customer referral programme'], '/platform/audit':['public','Platform activity'],
  '/invitation':['public','Accept company invitation'], '/storefront':['public','Company storefront'],
  '/customer/home':['customer','Home'], '/customer/login':['public','Customer sign in'], '/recover':['public','Password recovery'], '/reset-password':['public','Reset password'], '/companies':['public','Choose company'],
  '/': ['public','Home'], '/customer':['public','Customer entry'], '/distributor':['public','Distributor entry'],
  '/products/compare':['public','Compare solar products'], '/vendors':['public','Find Solar Companies'], '/products/rooftop-solar':['public','Product details'], '/vendors/sunfield':['public','Distributor details'],
 '/customer/reminders':['customer','Reminder preferences'], '/distributor/automation':['distributor','Reminders & automation'], '/customer/journey':['customer','Track my request'], '/customer/enquiries':['customer','My enquiries'], '/customer/quotations':['customer','My quotations'], '/customer/compare':['customer','Compare quotations'], '/customer/orders':['customer','My orders'], '/customer/installation':['customer','Installation progress'], '/customer/referrals':['customer','Refer a friend'], '/customer/settings':['customer','Profile & settings'],
  '/account/preview':['public','Dashboard preview'], '/admin/login':['public','Administrator Login'], '/distributor/marketplace-leads':['distributor','Leads'], '/distributor/activate':['distributor','Activate Solar OS'], '/platform/razorpay':['public','Razorpay plan mappings'], '/distributor/login':['public','Distributor login'], '/distributor/onboarding':['public','Set up your business'], '/distributor/sales-booster':['distributor','Sales Booster'], '/distributor/dashboard':['distributor','Today'], '/distributor/leads':['distributor','Leads & CRM'], '/distributor/quotations':['distributor','Quotations'], '/distributor/projects':['distributor','Projects & installations'], '/distributor/inventory':['distributor','Inventory'], '/distributor/funding':['distributor','Loans & subsidies'], '/distributor/accounts':['distributor','Accounts'], '/distributor/service':['distributor','Customer service'], '/distributor/settings':['distributor','Team & settings'], '/sia':['distributor','Virtual CEO'], '/storefront/preview':['public','Storefront preview'], '/states':['public','Interface states']
};
const distributorNav = [['/distributor/partners','users','B2B Partner Network'],['/distributor/subscription','file','Plan & access status'],['/distributor/dashboard','grid','Today'],['/distributor/field','tool','My field work'],['/distributor/crm','users','Lead pipeline'],['/distributor/customers','users','Customers'],['/distributor/orders','file','Orders'],['/distributor/procurement','box','Procurement'],['/distributor/tasks','check','My tasks'],['/distributor/leads','users','Leads & CRM'],['/distributor/quotations','file','Quotations'],['/distributor/projects','tool','Projects & installations'],['/distributor/inventory','box','Inventory'],['/distributor/accounts','wallet','Accounts'],['/distributor/service','help','Customer service']];
const customerNav = [['/customer/home','home','Home'],['/customer/service-contracts','tool','My maintenance'],['/customer/equipment','box','My equipment'],['/customer/sia','spark','Ummukulsu Purchase Assistant'],['/customer/enquiries','file','My enquiries'],['/customer/quotations','file','My quotations'],['/customer/compare','compare','Compare quotations'],['/customer/orders','box','My orders'],['/customer/invoices','file','My invoices'],['/customer/service','help','Service requests'],['/customer/installation','tool','Installation progress'],['/customer/referrals','gift','Refer a friend'],['/customer/settings','settings','Profile & settings']];
let currentPath = '/';
let renderedHash;
const customerQuoteTabs = new Set(['/customer/enquiry/new','/customer/enquiries','/customer/quotations']);
let customerFrameUser;
function brand(distributor=false) {
  if(!distributor||(!Account.activeCompany&&!Account.isDemo()))return PublicHeader.logo();
  const live=distributor&&!Account.isDemo()&&Account.activeCompany;
  const logoUrl=live?live.brand?.logo_url:Account.isDemo()?theme.logo:'';
  const name=live?live.name:Account.isDemo()?theme.name:'MY SOLAR';
  const fallback='<img class="tenant-default" src="/assets/app-mark.png" width="32" height="32" alt="">';
  return `<span class="brand-mark">${logoUrl?`<img class="tenant-logo" src="${escapeHTML(logoUrl)}" alt="" referrerpolicy="no-referrer"><span class="logo-fallback">${fallback}</span>`:fallback}</span><span class="brand-text">${escapeHTML(name)}<small>${distributor ? 'BUSINESS WORKSPACE' : 'A BRIGHTER EVERYDAY'}</small></span>`;
}
function avatar(size='') { return SIA.avatar(size); }
function status(label, tone='neutral') { return `<span class="status ${tone}">${label}</span>`; }
function heading(eyebrow,title,description,action='') { return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="muted">${description}</p></div>${action}</div>`; }
function demoNotice() { return `<div class="demo-notice">${icon('leaf')}<span><strong>A little look at what’s ahead.</strong> Phase 1 preview · All names and records are fictional. Business actions are inactive.</span>${link('/states','View UI states')}</div>`; }
function publicHeader() {
  if (!currentPath.startsWith('/platform') || !Account.session.platformPermissions?.length) return PublicHeader.markup();
  const name = Account.person().name;
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
  return `<header class="platform-header">
    <div class="platform-header-brand">
      <a class="platform-home" href="#/" aria-label="MY SOLAR home">${PublicHeader.logo()}</a>
      <span class="platform-header-title">${escapeHTML(t('Platform administration'))}</span>
    </div>
    <div class="platform-header-tools">
      <div class="platform-language">${languageSelect()}</div>
      <a class="btn platform-account" href="#/account-security" aria-label="${escapeHTML(t('Account security')+' · '+name)}">
        <span class="platform-avatar" aria-hidden="true">${escapeHTML(initials)}</span><span class="platform-account-name">${escapeHTML(name)}</span>
      </a>
    </div>
  </header>`;
}
function languageSelect() { const choices=window.CustomerLocale?CustomerLocale.languages:[['en','English','English'],['ml','മലയാളം','Malayalam'],['ta','தமிழ்','Tamil']];return `<label class="language"><span class="sr-only">${t('Interface language')}</span><select id="language" aria-label="${escapeHTML(t('Interface language'))}">${choices.map(([code,native,name])=>`<option value="${code}" ${locale===code?'selected':''}>${escapeHTML(native)}${native===name?'':' · '+escapeHTML(name)}</option>`).join('')}</select></label>`; }
function sidebarBrand(distributor=false) {
  if(distributor)return brand(true);
  return PublicHeader.logo();
}
function homeCompanyMenu() {
  const wantsCompany = new URLSearchParams(renderedHash.split('?')[1] || '').get('companies') === '1';
  return '<span data-home-company-menu' + (wantsCompany ? ' data-show-companies' : '') + '></span>';
}
function companyRailContext() {
  const current=Account.activeCompany;
  if(!current)return '';
  const label=icon('grid')+'<span>'+escapeHTML(current.name)+'</span>';
  return '<div class="dashboard-rail-context">'+label+'</div>';
}
function sidebar(channel) {
  if(channel==='distributor' && currentPath==='/distributor/vceo' && BossDashboard.vceoEligible()){
    return `<aside class="sidebar vceo-sidebar ${mobileOpen?'open':''}">
      <div class="sidebar-brand"><div data-vceo-brand></div>${button(icon('close'),'menu','icon-button sidebar-close')}</div>
      <div data-vceo-navigation></div>
    </aside>`;
  }
  if(channel==='distributor'&&!Account.isDemo()&&!Account.activeCompany&&Account.businessAccount){const person=Account.person();return `<aside class="sidebar precompany-sidebar ${mobileOpen?'open':''}"><div class="sidebar-brand">${link('/distributor/dashboard',brand(true),'brand')}${button(icon('close'),'menu','icon-button sidebar-close')}</div><p class="nav-caption">SOLAR BUSINESS OS</p><nav aria-label="Workspace navigation">${currentPath==='/distributor/dashboard'&&window.BossDashboard?.vceoEligible?.()?BossDashboard.launcher():''}${Workspace.navigationMarkup(currentPath)}</nav><div class="sidebar-bottom"><button class="nav-item account-logout" data-account-action="logout">${icon('logout')}<span>Sign out</span></button><div class="workspace-person"><span class="person">${escapeHTML(person.name.slice(0,2).toUpperCase())}</span><span><strong>${escapeHTML(person.name)}</strong><small>Business owner</small></span></div><div class="provider">Powered by <strong>AIRA Labs</strong></div></div></aside>`;}
  if(window.BossDashboard?.enabled()&&currentPath==='/distributor/dashboard')return `<aside class="sidebar boss-sidebar ${mobileOpen?'open':''}"><div class="sidebar-brand">${link('/',sidebarBrand(),'brand')}${button(icon('close'),'menu','icon-button sidebar-close')}</div>${companyRailContext()}<nav aria-label="Workspace navigation">${BossDashboard.navigation()}</nav><div class="sidebar-bottom"><button class="nav-item account-logout" data-account-action="logout">${icon('logout')}<span>Sign out</span></button><div class="workspace-person"><span class="person">${escapeHTML(Account.person().name.slice(0,2).toUpperCase())}</span><span><strong>${escapeHTML(Account.person().name)}</strong><small>${escapeHTML(Account.person().role)}</small></span></div></div></aside>`;
  const setupNav=!Account.isDemo()&&channel==='distributor'?[['/distributor/catalogue','sun','Energy catalogue'],['/distributor/offers','box','My offers'],['/distributor/service-areas','pin','Service areas'],['/distributor/setup','file','Company setup'],['/distributor/branding','sun','Brand identity'],['/distributor/team','users','Team']]:[];
  const nav=[...(channel==='customer'?customerNav:distributorNav),...setupNav,...(!Account.isDemo()?[['/'+channel+'/notifications','bell','Notifications']]:[])].filter(([path])=>Account.navAllowed(path));
  const person=Account.person();const demo=Account.isDemo();const sia=false; // Ummukulsu is listed once under More for business accounts.
  return `<aside class="sidebar ${mobileOpen?'open':''}"><div class="sidebar-brand">${link('/',sidebarBrand(channel==='distributor'),'brand')}${button(icon('close'),'menu','icon-button sidebar-close')}</div><p class="nav-caption">${channel==='customer'?'YOUR SOLAR JOURNEY':'MY SOLAR OS'}</p><nav aria-label="Workspace navigation">${channel==='distributor'?Workspace.navigationMarkup(currentPath):nav.map(([path,i,label])=>link(path,icon(i)+`<span>${t(label)}</span>`+(currentPath===path?'<span class="nav-dot"></span>':''),`nav-item ${currentPath===path?'active':''}`)).join('')}</nav>${sia?`<p class="nav-caption">YOUR GROWTH PARTNER</p>${link('/sia',icon('spark')+`<span>${t('Virtual CEO')}</span><span class="new-tag">Ummukulsu</span>`,`nav-item ${currentPath==='/sia'?'active':''}`)}<div class="sidebar-sia">${avatar()}<strong>A clearer day starts here.</strong><p>Your business, with a little more perspective.</p>${link('/sia','Meet Ummukulsu '+icon('arrow'))}</div>`:''}<div class="sidebar-bottom">${!demo?'<button class="nav-item account-logout" data-account-action="logout">'+icon('logout')+'<span>Sign out</span></button>':link('/distributor/login',icon('logout')+'<span>Exit demo · Sign in</span>','nav-item')}<div class="workspace-person"><span class="person">${escapeHTML(person.name.slice(0,2).toUpperCase())}</span><span><strong>${escapeHTML(person.name)}</strong><small>${escapeHTML(person.role)}</small></span></div><div class="provider">Powered by <strong>AIRA Labs</strong></div></div></aside>`;
}
function workspaceHeader(channel) {
  if(channel==='distributor' && currentPath==='/distributor/vceo' && BossDashboard.vceoEligible()){
    return `<header class="workspace-header vc-bar">
      <div class="vc-bar-menu">${button(icon('menu'),'menu','icon-button mobile-toggle')}</div>
      <div data-vceo-heading></div>
      <div class="vc-bar-tools">${languageSelect()}${Account.navAllowed('/distributor/notifications')?link('/distributor/notifications',icon('bell')+'<span class="sr-only">Notifications</span>','icon-button'):''}</div>
    </header>`;
  }
  if(channel==='distributor'&&!Account.isDemo()&&!Account.activeCompany&&Account.businessAccount)return `<header class="workspace-header precompany-header"><div class="breadcrumbs">${button(icon('menu'),'menu','icon-button mobile-toggle')}<span>Business workspace</span>${icon('chevron')}<strong>${t(routes[currentPath]?.[1]||'Home')}</strong></div><div class="header-actions"><span class="person small">${escapeHTML(Account.person().name.slice(0,2).toUpperCase())}</span><strong>${escapeHTML(Account.person().name)}</strong></div></header>`;if(window.BossDashboard?.enabled()&&currentPath==='/distributor/dashboard')return BossDashboard.header();return `<header class="workspace-header"><div class="breadcrumbs">${button(icon('menu'),'menu','icon-button mobile-toggle')}${channel==='distributor'&&currentPath==='/distributor/dashboard'&&Account.activeCompany?homeCompanyMenu():'<span>'+(channel==='customer'?'Customer workspace':'MY Solar OS')+'</span>'}${icon('chevron')}<strong>${t(routes[currentPath]?.[1] || 'Overview')}</strong></div><div class="header-actions">${status(Account.isDemo()?'FICTIONAL DEMO':'SIGNED IN','gold')}${languageSelect()}${Account.isDemo()?button(icon('bell'),'notifications','icon-button'):Account.navAllowed('/'+channel+'/notifications')?link('/'+channel+'/notifications',icon('bell')+'<span class="sr-only">Notifications</span>','icon-button'):''}<span class="person small">${escapeHTML(Account.person().name.slice(0,2).toUpperCase())}</span></div></header>`;}
function footer() {
  if (currentPath === '/') return Landing.footer();
  if (currentPath.startsWith('/platform') && Account.session.platformPermissions?.length) return '';
  return `<footer class="footer"><div>${link('/',brand(),'brand')}<p>Good energy. Better possibilities.</p></div><div>${link('/customer','For customers')}${link('/distributor','For distributors')}<a href="/support">Support</a><a href="/legal">Legal & privacy</a><a href="/privacy">Privacy notice</a><a href="/terms">Terms</a>${link('/app-info','Mobile access')}${link('/admin/login','Admin Login')}<small>Technology by AIRA Labs · Your energy journey, connected</small></div></footer>`; }
function solarArtwork() { return `<svg class="solar-art" viewBox="0 0 640 480" role="img" aria-label="Illustration of a home powered by rooftop solar"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#e8ebd9"/><stop offset="1" stop-color="#f4ecda"/></linearGradient><linearGradient id="panel" x2="0" y2="1"><stop stop-color="#283d45"/><stop offset="1" stop-color="#142d36"/></linearGradient><pattern id="cells" width="29" height="24" patternUnits="userSpaceOnUse"><rect width="29" height="24" fill="url(#panel)"/><path d="M0 0h29v24H0Z" fill="none" stroke="#86a7aa" stroke-width=".7"/></pattern></defs><rect width="640" height="480" rx="24" fill="url(#sky)"/><circle cx="486" cy="94" r="45" fill="#e7ba65"/><path d="M0 330Q120 250 280 330T640 300V480H0Z" fill="#bac3a6"/><path d="M0 385Q140 305 370 378T640 345V480H0Z" fill="#9dab88"/><path d="M144 266h344v140H144Z" fill="#f4f0e5"/><path d="m108 276 118-146h199l100 146Z" fill="#7a5945"/><path d="m151 257 85-106h178l73 106Z" fill="url(#cells)" stroke="#c6d3cd" stroke-width="4"/><path d="M341 284h94v122h-94Z" fill="#d0c1a4"/><path d="M354 302h67v104h-67Z" fill="#655645"/><rect x="184" y="297" width="105" height="65" rx="2" fill="#6f9293"/><path d="M236 298v64m-50-32h101" stroke="#f3eee1" stroke-width="5"/><path d="M124 406h386v12H124Z" fill="#ded6c6"/><path d="M327 419h126l40 61H287Z" fill="#d2c5a8"/><path d="M75 415v-93m492 100v-122" stroke="#677158" stroke-width="8"/><ellipse cx="75" cy="310" rx="30" ry="53" fill="#778869"/><ellipse cx="565" cy="283" rx="33" ry="63" fill="#647c5d"/><path d="M0 445q100-25 171 0m335-5q80-22 134 0" fill="none" stroke="#869873" stroke-width="25"/></svg>`; }
function home() { return Landing.page(); }
const categories = [['sun','Rooftop solar','A brighter roof. A smarter home.','Explore solutions','/products/rooftop-solar','solar'],['box','Battery storage','Keep good energy for later.','View category','/search?category=battery','battery'],['wallet','Inverters','The connection that powers it all.','View category','/search?category=inverter','inverter']];
function categoryCards() { return `<div class="category-grid">${categories.map(([i,title,desc,cta,path,cls])=>`<a href="#${path}" class="category-card ${cls}"><div class="category-illustration">${icon(i)}<span class="energy-line"></span></div><div class="category-info"><h3>${title}</h3><p>${desc}</p><span>${cta}${icon('arrow')}</span></div></a>`).join('')}</div>`; }
function entry(channel) {
  const d=channel==='distributor';
  return `<section class="entry-hero"><p class="eyebrow">${d?'THE DISTRIBUTOR BUSINESS WORKSPACE':'YOUR CUSTOMER WORKSPACE'}</p><h1>${d?'Your business.<br>A clearer way forward.':'Your solar journey.<br>All in one place.'}</h1><p class="muted">${d?'One calm place for your company, your people and your next opportunity.':'A personal space for your next step towards solar.'}</p><div class="hero-actions">${link(d?'/distributor/dashboard':'/customer/home','Open your workspace '+icon('arrow'),'btn primary')}${link(d?'/distributor/login':'/customer/login','Sign in','btn secondary')}</div>${link(d?'/distributor/dashboard?demo=1':'/customer/home?demo=1','Explore the fictional demo '+icon('arrow'),'text-link')}</section><section class="feature-grid section">${(d?[['users','Keep every opportunity close','Keep leads, customers and conversations in your company workspace.'],['tool','Give every project a clear path','Follow recorded installation milestones and assigned team tasks.'],['spark','Meet your Virtual CEO','Preview Ummukulsu’s dedicated space for summaries and approvals.']]:[['sun','Find your fit','Explore published energy products and distributor storefronts.'],['compare','See the whole picture','Compare your received quotations and ask for clarification.'],['tool','Know what comes next','Follow your confirmed orders and recorded installation progress.']]).map(([i,title,desc])=>`<article class="panel feature">${icon(i)}<h3>${title}</h3><p class="muted">${desc}</p></article>`).join('')}</section><div class="info-callout">${icon('help')}<p>Your workspace shows your authorized records. Business actions require a connection and your explicit confirmation. The separate demo contains clearly fictional examples.</p></div><div class="center-cta">${link(d?'/distributor/onboarding':'/register',d?'Register your company '+icon('arrow'):'Create your account '+icon('arrow'),'text-link')}</div>`;
}
function stats(items) { return `<div class="stats-grid">${items.map(([i,label,value,detail])=>`<article class="stat-card"><div class="stat-top"><span>${label}</span>${icon(i)}</div><strong>${value}</strong><small>${detail}</small></article>`).join('')}</div>`; }
const projects = [['DK','Devika Kumar','3 kW · Rooftop solar','Site survey','gold','Kochi'],['RN','Rahul Nair','5 kW · Rooftop solar','Installation','blue','Aluva'],['MS','Meera Suresh','3 kW · Rooftop solar','Documentation','neutral','Thrissur']];
function projectTable() { return `<div class="table-scroll"><table><caption class="sr-only">Fictional project examples</caption><thead><tr><th>Customer</th><th>Solution</th><th>Stage</th><th>Location</th><th><span class="sr-only">Details</span></th></tr></thead><tbody>${projects.map(([initial,name,solution,stage,tone,location])=>`<tr><td><span class="table-person"><span class="person">${initial}</span><strong>${name}<small>Fictional customer</small></strong></span></td><td>${solution}</td><td>${status(stage,tone)}</td><td>${location}</td><td>${link('/distributor/projects',icon('chevron'),'table-link')}</td></tr>`).join('')}</tbody></table></div>`; }
function distributorDashboard() { return `${heading('A LITTLE CLARITY FOR YOUR DAY','Good morning, Arjun <span class="greeting-sun">☀</span>','Here’s a look at your business. Let’s make today count.',link('/distributor/leads',icon('users')+'View leads','btn primary'))}${demoNotice()}${stats([['users','Open leads','12','Fictional pipeline'],['file','Quotations to follow up','08','Fictional quotations'],['tool','Active projects','06','Fictional projects'],['wallet','Payments pending','₹2.4L','Illustrative amount']])}<div class="dashboard-columns"><section class="panel today-panel"><div class="panel-heading"><div><h2>A little focus for today</h2><p class="muted">The next few steps, all in one place.</p></div>${status('3 EXAMPLES')}</div><div class="task-list">${[['pin','Site survey with Devika Kumar','Kochi · Sample appointment','/distributor/projects','View projects'],['file','Follow up on a quotation','Rahul Nair · 5 kW rooftop solar','/distributor/quotations','View quotations'],['box','Review inventory levels','Solar panels · Sample stock reminder','/distributor/inventory','View inventory']].map(([i,title,sub,path,label],n)=>`<a class="task" href="#${path}"><span class="task-icon tone-${n}">${icon(i)}</span><span><strong>${title}</strong><small>${sub}</small></span><span class="task-action">${label}${icon('chevron')}</span></a>`).join('')}</div></section><section class="sia-card"><div class="sia-card-top"><span class="eyebrow">YOUR VIRTUAL CEO</span>${status('PREVIEW','gold')}</div><div class="sia-intro">${avatar()}<div><h2>A little perspective.<br>A lot of possibility.</h2><p>Ummukulsu, by AIRA Labs</p></div></div><p>Your space to understand your business, spot opportunities and decide what comes next.</p>${link('/sia','Open Ummukulsu command centre '+icon('arrow'),'btn light')}</section></div><section class="panel"><div class="panel-heading"><div><h2>Projects moving forward</h2><p class="muted">A sample view of your installation pipeline.</p></div>${link('/distributor/projects','All projects '+icon('arrow'),'text-link')}</div>${projectTable()}</section><div class="bottom-note">${icon('leaf')} One step at a time. Build a business that grows with you.</div>`; }
function customerHomePreview() { return `${heading('YOUR ENERGY JOURNEY','Welcome, Devika.','A clearer view of your next step towards solar.',link('/search','Explore solutions '+icon('arrow'),'btn primary'))}${demoNotice()}${stats([['file','Enquiries','02','Fictional examples'],['compare','Quotations','03','Fictional examples'],['box','Orders','01','Fictional example'],['tool','Installation','Survey','Illustrative stage']])}<div class="dashboard-columns"><section class="panel"><div class="panel-heading"><h2>Your rooftop solar journey</h2>${status('DEMO','gold')}</div><div class="journey-preview"><span class="round-icon">${icon('sun')}</span><h2>A brighter home is taking shape.</h2><p class="muted">3 kW rooftop solar · Fictional project</p>${progressSteps(1)}${link('/customer/installation','View installation preview '+icon('arrow'),'btn primary')}</div></section><section class="panel next-step"><p class="eyebrow">YOUR NEXT STEP</p><h2>Clarity makes a<br>good decision easier.</h2><p class="muted">See what a side-by-side quotation comparison could look like.</p>${link('/customer/compare','Compare sample quotations '+icon('arrow'),'btn secondary')}</section></div>`; }
function progressSteps(active=1) { return `<ol class="progress-steps">${['Enquiry','Site survey','Installation','Handover'].map((label,i)=>`<li class="${i<=active?'complete':''}"><span>${i<active?icon('check'):i+1}</span>${label}${i===active?'<small>Example stage</small>':''}</li>`).join('')}</ol>`; }
const moduleData = {
 '/customer/enquiries': ['Your questions, in one place.','Track your interest in solar and energy solutions.',['Enquiry','Solution','Location','Status'],[['ENQ-001 · Fictional','3 kW rooftop solar','Kochi','Draft preview'],['ENQ-002 · Fictional','Battery storage','Kochi','Draft preview']],'New enquiry'],
 '/customer/quotations':['A clearer view of your options.','Quotations from distributors will appear here.',['Reference','Distributor','System','Total'],[['QT-001 · Fictional','Sunfield Energy · Demo','3 kW','₹1,85,000'],['QT-002 · Fictional','Daybreak Solar · Demo','3 kW','₹1,92,000']],'Request quotation'],
 '/customer/orders':['Every order, every next step.','Keep your purchases and key documents together.',['Order','Product','Amount','Stage'],[['ORD-001 · Fictional','3 kW rooftop solar','₹1,85,000','Survey example']],'Place order'],
 '/distributor/leads':['Keep the next opportunity close.','A shared place for enquiries, follow-ups and customer details.',['Customer','Interest','Location','Stage'],[['Devika Kumar · Fictional','3 kW rooftop solar','Kochi','New enquiry'],['Rahul Nair · Fictional','5 kW rooftop solar','Aluva','Quotation shared'],['Meera Suresh · Fictional','Battery storage','Thrissur','Follow-up']],'Add lead'],
 '/distributor/quotations':['Clear quotations. Confident conversations.','Prepare, review and follow up on your customer proposals.',['Reference','Customer','Amount','Stage'],[['QT-001 · Fictional','Devika Kumar','₹1,85,000','Draft'],['QT-002 · Fictional','Rahul Nair','₹2,95,000','Review example']],'Create quotation'],
 '/distributor/inventory':['Know what’s on your shelf.','A simple foundation for product and stock management.',['Item','Category','Example quantity','Unit'],[['Sample 540 W panel','Solar panel','24','Panels'],['Sample 3 kW inverter','Inverter','05','Units'],['Sample mounting kit','Accessories','08','Sets']],'Add product'],
 '/distributor/accounts':['A clearer picture of your money.','Keep future invoices, receipts and outstanding payments together.',['Reference','Customer','Illustrative amount','Stage'],[['INV-001 · Fictional','Devika Kumar','₹85,000','Draft'],['INV-002 · Fictional','Rahul Nair','₹1,55,000','Draft']],'Create invoice'],
 '/distributor/service':['Good service keeps you connected.','A shared place for customer issues and follow-up visits.',['Reference','Customer','Request','Stage'],[['SR-001 · Fictional','Meera Suresh','Routine panel inspection','New example'],['SR-002 · Fictional','Rahul Nair','Inverter information','Review example']],'Add service request']
};
function modulePage(path) { const [title,desc,headers,rows,action]=moduleData[path]; return `${heading('YOUR WORKSPACE',t(routes[path][1]),desc,`<button class="btn primary" disabled title="Available in a later phase">+ ${action} <span class="button-note">Later phase</span></button>`)}${demoNotice()}<section class="panel"><div class="panel-heading"><div><h2>${title}</h2><p class="muted">Clearly fictional records · Interface preview</p></div><label class="search-field">${icon('search')}<input id="record-search" type="search" placeholder="Search examples" aria-label="Search example records"></label></div><div class="table-scroll"><table><caption class="sr-only">${escapeHTML(routes[path][1])} fictional examples</caption><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody id="search-rows">${rows.map(row=>`<tr data-search="${escapeHTML(row.join(' ').toLowerCase())}">${row.map((cell,i)=>`<td>${i===0?`<strong>${cell}</strong>`:i===row.length-1?status(cell,'neutral'):cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div id="no-results" class="empty-inline" hidden>No examples match your search.</div><div class="table-foot">${rows.length} fictional examples <span>No live records are connected</span></div></section>${path==='/customer/quotations'?`<div class="center-cta">${link('/customer/compare','Compare fictional quotations '+icon('arrow'),'btn secondary')}</div>`:''}`; }
function comparePage() { return `${heading('MAKE AN INFORMED CHOICE',t('Compare quotations'),'An illustrative comparison. These are not vendor offers or indicative market prices.')}${demoNotice()}<div class="comparison-grid">${[['Sunfield Energy','₹1,85,000','540 W · Sample panel','3 kW · Sample inverter','5-year example','gold'],['Daybreak Solar','₹1,92,000','550 W · Sample panel','3 kW · Sample inverter','5-year example','blue']].map(([name,price,panel,inverter,warranty,tone])=>`<article class="panel comparison"><p class="eyebrow">FICTIONAL DISTRIBUTOR</p><h2>${name}</h2>${status('Illustration only',tone)}<div class="compare-price">${price}<small>Sample total including tax · Not a price offer</small></div><dl><dt>System size</dt><dd>3 kW rooftop</dd><dt>Solar panels</dt><dd>${panel}</dd><dt>Inverter</dt><dd>${inverter}</dd><dt>Service coverage</dt><dd>${warranty}</dd><dt>Installation timeline</dt><dd>To be confirmed</dd><dt>Subsidy eligibility</dt><dd>Not assessed</dd></dl><button class="btn secondary" disabled>Choose distributor · Later phase</button></article>`).join('')}</div>`; }
function projectsPage(customer=false) { return `${heading('EVERY STEP, CONNECTED',customer?t('Installation progress'):t('Projects & installations'),'A simple view of milestones, people and the next step.')}${demoNotice()}${customer?'':`<section class="panel">${projectTable()}</section>`}<section class="panel installation"><div class="panel-heading"><div><p class="eyebrow">FICTIONAL PROJECT · PRJ-001</p><h2>Devika’s rooftop solar</h2><p class="muted">Kochi · 3 kW system · No actual installation is scheduled</p></div>${status('Site survey example','gold')}</div>${progressSteps()}<div class="installation-note">${icon('pin')}<div><strong>Next milestone: site survey</strong><p class="muted">Survey details, assigned team and dates will appear here in a later phase.</p></div></div></section>`; }
function siaPage() { return `${heading('Ummukulsu · BY AIRA LABS','A fresh perspective on your business.','Your Virtual CEO command centre. You stay in control of every decision.')}${demoNotice()}<div class="sia-command"><section class="panel sia-presence">${status('AVATAR PLACEHOLDER','gold')}${avatar('large')}<h2>Meet Ummukulsu.</h2><p>AIRA Labs’ signature<br>AI Virtual CEO.</p><span class="status neutral">AI execution is not connected</span><p class="fine-print">A dedicated avatar will be supplied later. This replaceable component reserves its space.</p></section><div class="sia-work"><section class="panel"><div class="panel-heading"><div><p class="eyebrow">BUSINESS AT A GLANCE</p><h2>Room to see the bigger picture.</h2></div>${icon('spark')}</div><div class="summary-grid"><div><strong>12</strong><span>Sample open leads</span></div><div><strong>06</strong><span>Sample active projects</span></div><div><strong>₹2.4L</strong><span>Sample receivables</span></div></div><p class="summary-note">An illustrative summary layout. Ummukulsu has not analysed business data.</p></section><section class="panel"><div class="panel-heading"><h2>Suggested actions</h2>${status('ILLUSTRATIVE')}</div>${[['Follow up with interested customers','A future place for prioritised follow-up suggestions.'],['Prepare for upcoming installations','A future place for team and material readiness.']].map(([title,desc])=>`<div class="suggestion">${icon('spark')}<div><strong>${title}</strong><p class="muted">${desc}</p></div><button class="btn small secondary" disabled>Review later</button></div>`).join('')}</section><section class="panel approval"><span class="round-icon">${icon('check')}</span><div><h2>Your approval comes first.</h2><p class="muted">Future proposed actions will appear here for review. Nothing is awaiting approval.</p></div><button class="btn secondary" disabled>No pending actions</button></section></div></div><div class="panel sia-compose"><label for="sia-prompt">Ask Ummukulsu <small>· Future capability</small></label><div><input id="sia-prompt" placeholder="Your business conversation will start here…" disabled><button class="btn primary" disabled>Send ${icon('arrow')}</button></div></div>`; }
function categoriesPage() { const filter=new URLSearchParams(workspaceRoute.hash.split('?')[1]||'').get('category'); return `${heading('THE ENERGY MARKETPLACE',t('Product categories'),'Explore the building blocks of a brighter everyday.')}${categoryCards()}${filter?`<div class="panel category-message">${icon(filter==='battery'?'box':'wallet')}<h2>${filter==='battery'?'Battery storage':'Inverters'}</h2><p class="muted">This category is reserved for the future product catalogue. No products or availability are currently connected.</p>${link('/search','Back to all categories','text-link')}</div>`:''}<div class="info-callout">${icon('help')}<p>Catalogue preview only. Product specifications, availability and vendor pricing will be connected in a later phase.</p></div>`; }
function vendorsPage() { return `${heading('LOCAL EXPERTISE, A LITTLE CLOSER',t('Find a distributor'),'Preview how local distributor discovery will work.') }<section class="panel discovery"><form id="vendor-search" class="discovery-form"><label>City or district<div class="input-wrap">${icon('pin')}<input name="location" placeholder="For example, Kochi" aria-label="City or district" required></div></label><label>Solution<select name="solution"><option>Rooftop solar</option><option>Battery storage</option><option>Inverters</option></select></label><button class="btn primary" type="submit">Preview search ${icon('search')}</button></form><div id="discovery-feedback" role="status" class="muted">Demo search only. No live distributor directory is connected.</div></section><div class="section-heading"><h2>Get to know a distributor profile</h2>${status('FICTIONAL EXAMPLE','gold')}</div><article class="panel vendor-card"><span class="vendor-logo">${icon('sun')}</span><div><p class="eyebrow">FICTIONAL BUSINESS · NOT A LIVE VENDOR</p><h2>Sunfield Energy</h2><p class="muted">Kochi, Kerala · Rooftop solar and energy solutions</p><div class="vendor-tags">${status('Profile layout preview')}${status('No availability listed')}</div></div>${link('/vendors/sunfield','Explore profile '+icon('arrow'),'btn secondary')}</article>`; }
function productDetail() { return `${heading('SOLAR SOLUTIONS','Rooftop solar, made for your space.','A product detail shell. Specifications and pricing are illustrative placeholders.') }<div class="detail-grid"><div class="product-art">${solarArtwork()}</div><section class="panel product-detail"><p class="eyebrow">CATEGORY PREVIEW · NO LIVE LISTING</p><h2>Your rooftop. New possibilities.</h2><p class="muted">A place to review system options, understand specifications and connect with a distributor.</p><dl><dt>System capacity</dt><dd>Determined after site assessment</dd><dt>Panel and inverter</dt><dd>Vendor specifications to follow</dd><dt>Warranty</dt><dd>To be provided by vendor</dd><dt>Price and availability</dt><dd>Not connected</dd></dl><button class="btn primary" disabled>Request quotation · Later phase</button>${link('/vendors','Explore distributor profile preview '+icon('arrow'),'text-link')}</section></div>`; }
function vendorDetail(preview=false) { const name=preview?theme.name:'Sunfield Energy'; return `${preview?`<div class="preview-bar">Theme preview only · Session-based settings ${link('/distributor/settings','Back to theme settings '+icon('arrow'))}</div>`:''}<section class="storefront-hero"><span class="storefront-logo">${preview&&theme.logo?`<img src="${escapeHTML(theme.logo)}" alt="${escapeHTML(name)} logo">`:icon('sun')}</span><p class="eyebrow">FICTIONAL DISTRIBUTOR STOREFRONT</p><h1>${escapeHTML(name)}</h1><p>${escapeHTML(preview?theme.tagline:themeDefaults.tagline)}</p><span>${icon('pin')} Kochi, Kerala · Demonstration location</span></section><div class="detail-grid section"><section class="panel product-detail"><h2>Local knowledge. A brighter outlook.</h2><p class="muted">This is a fictional distributor profile demonstrating a public storefront. MY SOLAR is the marketplace; this company’s identity is separate.</p><h3>Solutions</h3><div class="vendor-tags">${status('Rooftop solar')}${status('Energy consultation')}</div><p class="muted">Business credentials, service areas and contact information are not connected.</p></section><section class="panel product-detail"><h2>Start a conversation</h2><p class="muted">Future enquiries will connect you with a distributor. No enquiry is sent in this preview.</p><button class="btn primary" disabled>Send enquiry · Later phase</button>${link('/vendors','Back to discovery '+icon('arrow'),'text-link')}</section></div>`; }
function settingsPage(customer=false) { if(customer) return `${heading('MAKE YOURSELF AT HOME',t('Profile & settings'),'Your profile and language preferences will live here.')}<section class="panel settings-panel"><h2>Profile preview</h2><p class="muted">Personal details and account changes are reserved for a later phase.</p><label>Display name<input value="Devika Kumar · Fictional" disabled></label><label>Email<input placeholder="Not connected" disabled></label><h3>Interface language</h3><p class="muted">Use the language selector in the header. Navigation labels are available in English, Malayalam and Tamil; full content translation follows later.</p><button class="btn primary" disabled>Save profile · Later phase</button></section>`;
return `${heading('YOUR TEAM. YOUR IDENTITY.',t('Team & settings'),'Preview your distributor brand inside one shared platform.')}${demoNotice()}<div class="settings-grid"><section class="panel settings-panel"><p class="eyebrow">WHITE-LABEL FOUNDATION</p><h2>Make the workspace feel like you.</h2><p class="muted">Changes affect this preview session only. MY SOLAR remains the marketplace brand.</p><form id="theme-form"><label>Distributor company name<input name="name" maxlength="48" required value="${escapeHTML(theme.name)}"></label><label>Storefront introduction<input name="tagline" maxlength="100" required value="${escapeHTML(theme.tagline)}"></label><div class="form-row"><label>Primary brand colour<input type="color" name="primary" value="${theme.primary}"></label><label>Accent colour<input type="color" name="accent" value="${theme.accent}"></label></div><label>Distributor logo <small>Optional · PNG, JPEG, SVG or WebP · Up to 2 MB</small><input id="logo-upload" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp"></label><div class="form-actions"><button class="btn primary" type="submit">Apply preview ${icon('check')}</button>${button('Reset theme','reset-theme')}</div><p id="theme-feedback" role="status" class="muted"></p></form></section><div><section class="panel theme-preview"><p class="eyebrow">YOUR STOREFRONT IDENTITY</p><div class="preview-brand">${brand(true)}</div><p class="muted">${escapeHTML(theme.tagline)}</p><div class="swatches"><span style="background:${theme.primary}"></span><span style="background:${theme.accent}"></span><span style="background:#faf8f4"></span></div>${link('/storefront/preview','Open storefront preview '+icon('arrow'),'btn secondary')}</section><section class="panel team-preview"><h2>Team access</h2><div class="workspace-person"><span class="person">AK</span><span><strong>Arjun Kumar · Fictional</strong><small>Business owner</small></span></div><button class="btn secondary" disabled>Invite team member · Later phase</button><p class="fine-print">Tenant resolution, saved brand settings and team permissions are intentionally inactive.</p></section></div></div>`; }
function authPage(onboarding=false) { return `<div class="auth-layout"><div><p class="eyebrow">YOUR NEXT CHAPTER IN BUSINESS</p><h1>${onboarding?'Let’s make room<br>for your growth.':'Good to have<br>you here.'}</h1><p class="muted">A simpler workspace for the people<br>powering a brighter tomorrow.</p><div class="auth-art">${icon('sun')}</div></div><section class="panel settings-panel"><p class="eyebrow">PHASE 1 · SCREEN PREVIEW</p><h2>${onboarding?'Set up your business':'Distributor sign in'}</h2><p class="muted">${onboarding?'Business registration is not connected. No details are collected.':'Authentication is not connected. Use the demo workspace to explore.'}</p><fieldset disabled>${onboarding?'<label>Company name<input placeholder="Your company name"></label><label>City or district<input placeholder="Your business location"></label>':''}<label>Mobile number<input type="tel" placeholder="Your mobile number"></label><button class="btn primary" disabled>${onboarding?'Create workspace':'Continue with OTP'} · Later phase</button></fieldset><div class="divider">EXPLORE WITHOUT SIGNING IN</div>${link('/distributor/dashboard','Open demo workspace '+icon('arrow'),'btn secondary')}${link(onboarding?'/distributor/login':'/distributor/onboarding',onboarding?'View sign-in screen':'View business setup screen','text-link')}</section></div>`; }
function stateCard(type, title, message) { const symbols={loading:'clock',empty:'box',error:'help',success:'check',offline:'logout'};return `<section class="panel state-card ${type}"><span class="round-icon ${type==='loading'?'loading-ring':''}">${icon(symbols[type])}</span><h2>${title}</h2><p class="muted">${message}</p>${type==='error'?button('Preview retry','retry'):type==='offline'?button('Preview reconnect','reconnect'):''}</section>`; }
function statesPage() { return `${heading('SHARED UI FOUNDATIONS','A clear message at every moment.','Reusable loading, empty, error, success and offline components. Examples below are simulated.') }<div class="states-grid">${stateCard('loading','Getting things ready','Loading preview. Content will appear in this space.')}${stateCard('empty','A fresh start','There are no records yet. Your next step will appear here.')}${stateCard('error','Something needs another try','Example error. Your information has not been changed.')}${stateCard('success','Preview updated','Example success message for a completed local action.')}${stateCard('offline','You appear to be offline','Example offline state. Live actions would be unavailable.')}</div><p id="state-feedback" class="info-callout" role="status">These examples demonstrate interface states without connecting to a service.</p>`; }
function pageContent(path) { const accountPage=Account.page(path);if(accountPage!==null)return accountPage; if(moduleData[path]) return modulePage(path); switch(path) {
case '/':return home(); case '/customer':return entry('customer');case '/distributor':return entry('distributor');case '/search':return categoriesPage();case '/vendors':return vendorsPage();case '/products/rooftop-solar':return productDetail();case '/vendors/sunfield':return vendorDetail();case '/storefront/preview':return vendorDetail(true);case '/customer/home':return customerHomePreview();case '/distributor/dashboard':return distributorDashboard();case '/customer/compare':return comparePage();case '/customer/installation':return projectsPage(true);case '/distributor/projects':return projectsPage();case '/customer/settings':return settingsPage(true);case '/distributor/settings':return settingsPage();case '/sia':return siaPage();case '/distributor/login':return authPage();case '/distributor/onboarding':return authPage(true);case '/states':return statesPage(); default:return `${heading('PAGE NOT FOUND','Let’s find your way back.','Check the address or return to the marketplace.',link('/','Back to home '+icon('arrow'),'btn primary'))}`;
} }
function applyTheme() {
  const distributor=routes[currentPath]?.[0]==='distributor';
  const preview=(distributor&&Account.isDemo())||currentPath==='/storefront/preview';
  const live=distributor&&!Account.isDemo()?Account.activeCompany?.brand:null;
  const safe=(value,fallback)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  document.documentElement.style.setProperty('--brand',preview?theme.primary:safe(live?.primary_color,themeDefaults.primary));
  document.documentElement.style.setProperty('--gold',preview?theme.accent:safe(live?.accent_color,themeDefaults.accent));
  document.documentElement.style.setProperty('--ink',safe(live?.secondary_color,'#292b29'));
}
const heroRoutes = new Set(['/customer/home','/product','/customer/login','/distributor/login','/admin/login','/recover','/reset-password','/account-security','/distributor/dashboard','/platform','/platform/company','/platform/catalogue','/platform/offers','/platform/subscriptions','/platform/plans','/platform/commercial-history']);
let heroScreens, heroStyles, heroLoad, heroFailed = false;
function loadWorkspaceScreens() {
  return window.loadSolarScreens ? window.loadSolarScreens() : import(/* turbopackIgnore: true */ /* webpackIgnore: true */ '/dist/ui/screens.js');
}
function prepareHeroScreen(required) {
  if (location.protocol === 'file:' || !required || heroFailed) {
    if (heroStyles) heroStyles.media = 'not all';
    return true;
  }
  if (heroScreens) {
    heroStyles.media = 'all';
    return true;
  }
  if (!heroLoad) {
    heroStyles = document.createElement('link');
    heroStyles.rel = 'stylesheet';
    heroStyles.href = '/dist/ui/screens.css';
    heroStyles.media = 'not all';
    const stylesReady = new Promise((resolve,reject) => {
      heroStyles.onload = resolve;
      heroStyles.onerror = reject;
    });
    document.head.append(heroStyles);
    heroLoad = Promise.all([loadWorkspaceScreens(),stylesReady])
      .then(([screens]) => { heroScreens = screens; })
      .catch(() => { heroFailed = true; })
      .finally(() => { if (document.querySelector('[data-loading-hero]')) render(true); });
  }
  document.getElementById('app').innerHTML = '<main id="main" tabindex="-1" aria-busy="true" data-loading-hero>'+Account.loading('panel',1,t('Loading workspace…'))+'</main>';
  return false;
}
function addPlatformNavigation(channel) {
  if((Account.session.platformPermissions||[]).includes('platform.companies.read')&&channel!=='public')document.querySelector('.sidebar-bottom')?.insertAdjacentHTML('afterbegin',link('/platform',icon('settings')+`<span>${t('Platform administration')}</span>`,'nav-item'));
  if(!Account.isDemo()&&(Account.session.platformPermissions||[]).includes('catalogue.read')){
    const navigation=document.querySelector(channel==='public'?'.public-nav':'.sidebar-bottom');
    navigation?.insertAdjacentHTML('beforeend',link('/platform/catalogue',channel==='public'?'Catalogue admin':icon('box')+'<span>Catalogue admin</span>',channel==='public'?'text-link':'nav-item'));
    document.querySelector('.mobile-public')?.insertAdjacentHTML('beforeend',link('/platform/catalogue','Catalogue admin'));
  }
}
function arrangePlatformNavigation() {
  if (!currentPath.startsWith('/platform') || !Account.user) return;
  const main = document.querySelector('main.public-main');
  if (!main) return;
  main.classList.add('platform-workspace-main');
  if (!Account.session.platformPermissions?.length) return;
  main.querySelectorAll(':scope > .org-subnav, :scope > .commercial-nav, :scope > .platform-subnav').forEach(nav=>nav.remove());
  main.insertAdjacentHTML('afterbegin', Organization.platformNav());
  const nav = main.firstElementChild;
  const layout = document.createElement('div');
  layout.className = 'platform-workspace-layout';
  main.before(layout);
  nav.classList.add('platform-workspace-navigation');
  const current = new URL(workspaceRoute.hash.slice(1), location.origin);
  for (const item of nav.querySelectorAll('a[href^="#/"]')) {
    const target = new URL(item.hash.slice(1), location.origin);
    const parent = {'/platform/company':'/platform','/platform/product':'/platform/catalogue','/platform/offer':'/platform/offers',
      '/platform/plan':'/platform/plans','/platform/subscription':'/platform/subscriptions'}[current.pathname];
    if (target.pathname === (parent || current.pathname) && target.searchParams.get('queue') === current.searchParams.get('queue')) {
      item.setAttribute('aria-current', 'page');
    }
  }
  const pane = document.createElement('div');
  pane.className = 'platform-content-pane';
  pane.append(main);
  layout.append(nav, pane);
  for (const viewport of main.querySelectorAll('.table-scroll,.table-wrap')) {
    viewport.tabIndex = 0;
    viewport.setAttribute('role','region');
    viewport.setAttribute('aria-label',viewport.querySelector('caption')?.textContent || 'Table records');
  }
}
function render(focus=false) {
  const mainHadFocus = document.activeElement?.matches('#main.workspace-main, #main.platform-workspace-main');
  const focusedRecordTab = document.activeElement?.closest('[data-purchase-route-tabs="operations"] a');
  const previousPath = currentPath;
  let hash=workspaceRoute.hash;
  const oldPath=hash.slice(1).split('?')[0];
  const registerParams=oldPath==='/register'?new URLSearchParams(hash.split('?')[1]):null;
  const destination=Journey.resolvePath(oldPath);
  const businessHome=Account.homeRedirect(hash);
  if (registerParams && !businessHome) {
    hash='#/';
    if (!Account.session.loading) {
      // Consume a legacy signup URL without leaving a registration entry in Back history.
      history.replaceState(null,'',globalThis.SolarNavigation?'/':location.pathname+location.search);
      if (Account.user) { Account.navigate(Account.home); return; }
    }
  } else if (businessHome || destination!==oldPath) {
    hash=businessHome?'#'+businessHome:'#'+destination+hash.slice(1+oldPath.length);
    if (workspaceRoute.replaceFragment) workspaceRoute.replaceFragment(hash);
    else history.replaceState(history.state,'',hash);
  }
  if(window.LoginDialog)LoginDialog.cleanupLogin();
  PublicHeader.cleanup();
  Landing.cleanup();
  if(hash===renderedHash && oldPath==='/customer/quotations') window.Purchase?.rememberQuotationFilters();
  currentPath=(hash.slice(1)||'/').split('?')[0];
  renderedHash=hash;
  const sampleHome = Account.session.privateDemo && currentPath === '/distributor/dashboard';
  if (Account.user?.emailVerified && (sampleHome || currentPath === '/account/preview')) {
    heroScreens?.cleanup();
    customerFrameUser=undefined;
    if (!prepareHeroScreen(true)) return;
    document.body.classList.remove('lp-active','business-workspace-screen','distributor-os','boss-active');
    document.title='Dashboard preview · MY SOLAR';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#edf0ed');
    const host=document.createElement('main');
    host.id='main';
    host.tabIndex=-1;
    document.getElementById('app').replaceChildren(host);
    if (heroScreens) {
      const isAdmin = Account.session.platformPermissions?.includes('platform.companies.read');
      heroScreens.mountPrivateDemo(host, currentPath, {
        user: Account.user,
        initialRole: isAdmin ? 'admin' : Account.businessAccount ? 'owner' : 'customer',
        workspacePath: sampleHome ? null : isAdmin ? '/platform' : Account.home
      });
    }
    else host.textContent='Could not load the dashboard preview. Refresh to try again.';
    if (focus) host.focus();
    return;
  }
  if(window.Experience)Experience.prepareRoute(currentPath);
  const customerMarketplace=Account.user&&(
    ['/search','/product'].includes(currentPath)||
    (!Account.businessAccount&&!Account.isDemo()&&window.Experience?.isCompanyDiscovery(currentPath))
  );
  const channel=Account.channel(currentPath,customerMarketplace?'customer':routes[currentPath]?.[0]||'public');
  applyTheme();document.documentElement.lang=locale;document.documentElement.dir=locale==='ur'?'rtl':'ltr';document.title=currentPath==='/admin/login'?'MY SOLAR \u2014 Administrator Login':currentPath==='/'?'MY SOLAR · Powering every possibility, together':`${routes[currentPath]?.[1]||'Page not found'} · MY SOLAR`;
  const dashboardChrome = channel !== 'public' || (currentPath.startsWith('/platform') && Account.user);
  const chromeColor = currentPath === '/' ? '#26c3f0' : dashboardChrome ? '#edf0ed' : '#232729';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', chromeColor);
  const skipLink=document.querySelector('.skip-link');
  if(skipLink)skipLink.textContent=channel==='customer'?t('Skip to content'):'Skip to content';
  const customerWorkspace=channel==='customer'&&!Account.isDemo()&&Boolean(window.CustomerDashboard);
  // The quote form and inboxes load asynchronously. Keep their navigation in
  // the current workspace for both the loading state and the completed view.
  const keepNavigation=Boolean(customerWorkspace && heroScreens && Account.user &&
    customerFrameUser===Account.user.id && customerQuoteTabs.has(currentPath) &&
    document.querySelector('.customer-desktop-shell .cd-main'));
  heroScreens?.cleanup({keepNavigation});
  customerFrameUser=customerWorkspace ? Account.user?.id : undefined;
  const directory=window.Experience?.isCompanyDirectory(currentPath)&&!Account.isDemo();
  if(directory)document.title=t('Find Solar Companies')+' · MY SOLAR';
  if(currentPath==='/customer/home')document.title=t('Home')+' · MY SOLAR';
  const fullHeroScreen=heroRoutes.has(currentPath)||directory;
  const enhanced=fullHeroScreen||customerWorkspace||channel!=='public'||currentPath.startsWith('/platform/')||(currentPath==='/search'&&!Account.isDemo());
  // Legacy pages only need the component bundle while displaying a pending resource.
  const legacyContent=enhanced?null:pageContent(currentPath);
  const hasLoaders=currentPath!=='/'&&legacyContent?.includes('data-solar-loading=');
  if(!prepareHeroScreen(enhanced||hasLoaders))return;
  const publicOrBusinessContent=()=>legacyContent??pageContent(currentPath);
  document.body.classList.toggle('business-workspace-screen', !customerWorkspace && (channel !== 'public' || (currentPath.startsWith('/platform') && Boolean(Account.user))));
  document.body.classList.toggle('boss-active',currentPath==='/distributor/dashboard'&&Boolean(window.BossDashboard?.enabled()));
  document.body.classList.toggle('lp-active',currentPath==='/');
  document.body.classList.toggle('distributor-os',channel==='distributor'&&!currentPath.startsWith('/platform'));
  const navigationSource=keepNavigation ? CustomerDashboard.updateContent(pageContent(currentPath)) : null;
  if(!keepNavigation)document.getElementById('app').innerHTML=`<div class="offline-banner" ${navigator.onLine?'hidden':''} role="status">${icon('help')} ${escapeHTML(t('You’re offline. Account actions need a server connection.'))}</div>${customerWorkspace?CustomerDashboard.shell(pageContent(currentPath)):channel==='public'?`${publicHeader()}<main id="main" tabindex="-1" class="public-main ${currentPath==='/'?'lp-main':''}">${locale!=='en'?'<p class="translation-note">Navigation and selected form labels are translated. Some instructions remain in English.</p>':''}${publicOrBusinessContent()}</main>${footer()}`:`${mobileOpen?'<button class="sidebar-scrim" aria-label="Close navigation" data-action="menu"></button>':''}${sidebar(channel)}<div class="workspace">${workspaceHeader(channel)}<main id="main" tabindex="-1" class="workspace-main">${publicOrBusinessContent()}</main>${channel==='distributor'?Workspace.mobileNavigation(currentPath):''}<footer class="workspace-footer"><span>MY SOLAR · Business made brighter.</span><span>Technology by AIRA Labs · Phase 9</span></footer></div>`}`;
  const orb = document.querySelector('main:not(.lp-main) [data-sia-orb]');
  if (window.SiaOrb && orb) {
    orb.closest('main').insertAdjacentHTML('beforeend', '<div class="sia-motion-controls">' + SiaOrb.control() + '</div>');
  }
  arrangePlatformNavigation();
  addPlatformNavigation(channel);
  if(window.Experience)Experience.decorate(channel);
  if(heroScreens && enhanced)heroScreens.mountScreen(currentPath,()=>{mobileOpen=false;},{preserveContent:!fullHeroScreen,navigationSource});
  else if(heroScreens && hasLoaders)heroScreens.mountLoadingRegions();
  if(window.CustomerDashboard)CustomerDashboard.decorate();
  if(window.CompanyLocation)CompanyLocation.mount();
  if(window.SIA)SIA.decorate();
  if(window.Commercial)Commercial.decorate();
  if(window.BusinessAccess)BusinessAccess.decorate();
  PublicHeader.mount();
  if(window.BusinessOnboarding)BusinessOnboarding.mount(registerParams);
  if(window.SiaWelcome)SiaWelcome.decorate();
  const signinOpen=window.LoginDialog&&LoginDialog.mountLogin();
  Landing.mount();
  if (!signinOpen) {
    const tabs = focusedRecordTab && document.querySelector('[data-purchase-route-tabs="operations"]');
    const tab = tabs && (previousPath === currentPath
      ? Array.from(tabs.querySelectorAll('a')).find(link => link.hash === focusedRecordTab.hash)
      : tabs.querySelector('[aria-current="page"]'));
    if (tab) tab.focus({preventScroll:true});
    else if (focus || mainHadFocus) document.getElementById('main').focus({preventScroll:true});
  }
}
function announce(message) {document.getElementById('announcer').textContent=message;}
document.addEventListener('click',event=>{if(event.target.closest('.skip-link')){event.preventDefault();document.getElementById('main').focus();return;} const target=event.target.closest('[data-action]'); if(!target)return;switch(target.dataset.action){case 'notifications':announce('No live notifications are connected in this Phase 1 preview.');target.setAttribute('aria-label','No live notifications — Phase 1 preview');break;case 'reset-theme':if(theme.logo)URL.revokeObjectURL(theme.logo);theme={...themeDefaults};render();document.getElementById('theme-feedback').textContent='Default theme restored for this session.';break;case 'retry':document.getElementById('state-feedback').textContent='Retry preview complete. No network request was made.';break;case 'reconnect':document.getElementById('state-feedback').textContent='Reconnect preview complete. No connection was attempted.';break;} });
document.addEventListener('input',event=>{if(event.target.id==='record-search'){const query=event.target.value.trim().toLowerCase();const rows=[...document.querySelectorAll('[data-search]')];rows.forEach(row=>row.hidden=!row.dataset.search.includes(query));document.getElementById('no-results').hidden=rows.some(row=>!row.hidden);}});
function setInterfaceLanguage(code) {
  if (!CustomerLocale.save(code) || locale===code) return;
  locale=code;
  document.documentElement.lang=code;
  document.documentElement.dir=code==='ur'?'rtl':'ltr';
  window.dispatchEvent(new Event('mysolar:language'));
  // The assistant owns its open view, draft and microphone session.
  if (document.querySelector('.vc-bar')) {
    announce(t('Interface language updated.'));
    return;
  }
  if(currentPath==='/customer/home'||window.Experience?.isCompanyDirectory(currentPath)) {
    const query=document.getElementById('customer-search')?.value;
    render();
    const search=document.getElementById('customer-search');
    if(search && query!==undefined)search.value=query;
  } else if (currentPath==='/customer/enquiries' && !Account.isDemo()) Purchase.updateEnquiryLanguage();
  else if (currentPath==='/customer/quotations' && !Account.isDemo()) render();
  else Experience.updateLanguage();
  announce(t('Interface language updated.'));
}
document.addEventListener('change',event=>{
  if(['language','customer-language'].includes(event.target.id)) setInterfaceLanguage(event.target.value);
});
document.addEventListener('submit',event=>{if(event.target.id==='vendor-search'){event.preventDefault();const data=new FormData(event.target);document.getElementById('discovery-feedback').textContent=`Search preview: ${data.get('solution')} in ${data.get('location')}. No live distributor search is connected. The fictional example below is not a search result.`;}if(event.target.id==='theme-form'){event.preventDefault();const form=event.target;const data=new FormData(form);const file=document.getElementById('logo-upload').files[0];if(file&&(file.size>2*1024*1024||!['image/png','image/jpeg','image/svg+xml','image/webp'].includes(file.type))){document.getElementById('theme-feedback').textContent='Choose a PNG, JPEG, SVG or WebP image under 2 MB.';return;}const name=String(data.get('name')).trim();const tagline=String(data.get('tagline')).trim();if(!name||!tagline){document.getElementById('theme-feedback').textContent='Enter a company name and introduction.';return;}if(file&&theme.logo)URL.revokeObjectURL(theme.logo);theme={name,tagline,primary:String(data.get('primary')),accent:String(data.get('accent')),logo:file?URL.createObjectURL(file):theme.logo};render();document.getElementById('theme-feedback').textContent='Preview updated for this session. No business settings were saved.';}});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&mobileOpen){mobileOpen=false;render();document.querySelector('.mobile-toggle')?.focus();}});
window.addEventListener('hashchange',event=>{
  if(workspaceRoute.hash==='#main'){document.getElementById('main').focus();return;}
  const nextPath=workspaceRoute.hash.slice(1).split('?')[0];
  if(nextPath===currentPath && heroScreens?.updateAdminPage(renderedHash,workspaceRoute.hash)){
    renderedHash=workspaceRoute.hash;
    return;
  }
  if(nextPath==='/search'&&currentPath===nextPath&&window.SolarMarketplace?.updateComparison(renderedHash,event)){
    renderedHash=workspaceRoute.hash;
    return;
  }
  if(nextPath==='/search' && currentPath===nextPath && !Account.isDemo() && heroScreens?.updateProductSearch(renderedHash)){
    renderedHash=workspaceRoute.hash;
    if(mobileOpen){mobileOpen=false;heroScreens.setDrawerOpen(false);}
    return;
  }
  if (currentPath==='/' && (!workspaceRoute.hash || workspaceRoute.hash==='#/' || workspaceRoute.hash.startsWith('#/?section='))) {
    const section = new URLSearchParams(workspaceRoute.hash.split('?')[1]).get('section') || 'top';
    if (Landing.scrollToSection(section)) return;
  }
  if(nextPath===currentPath&&window.Experience?.isCompanyDirectory(nextPath)&&!Account.isDemo()&&document.querySelector('[data-vendor-directory-ready]')){
    if(mobileOpen){mobileOpen=false;heroScreens?.setDrawerOpen(false);}
    window.dispatchEvent(new Event('vendor-query-change'));
    return;
  }
  mobileOpen=false;
  const showPage=()=>{
    const keepTabInPlace=document.activeElement?.closest('[data-purchase-route-tabs="operations"]');
    render(true);
    if (keepTabInPlace && document.activeElement?.closest('[data-purchase-route-tabs="operations"]')) return;
    window.scrollTo({top:0, left:0});
  };
  if(!heroScreens?.leaveCustomerPage?.(currentPath,nextPath,showPage))showPage();
});
function connectionChanged(){const banner=document.querySelector('.offline-banner');if(banner)banner.hidden=navigator.onLine;announce(t(navigator.onLine?'Connection available. Submit any pending form explicitly when ready.':'You are offline. Keep the form open; updates are not synchronized.'));}
window.addEventListener('online',connectionChanged);window.addEventListener('offline',connectionChanged);
window.addEventListener('pageshow',event=>{if(event.persisted&&!Account.isDemo()){document.getElementById('app').textContent='Restoring your secure session…';Account.invalidate();void Account.refresh();}});
render();
void Account.init();
