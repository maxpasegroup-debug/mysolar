/* Real Phase 2 accounts. Credentials and CSRF state stay in memory; sessions use HttpOnly cookies. */
window.Account = (() => {
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
  let state={loading:true,error:'',user:null,companies:[],activeCompany:null,permissions:[],customerPermissions:[],csrfToken:''};
  let resources=new Map();let generation=0;let pending=null;let flash='';let resetToken='';let submitting=false;let passwordChallenge=null;let recoveryPurpose='customer';
  const authPaths=['/admin/login','/admin/recover','/account/reminders','/account-security','/customer/login','/distributor/login','/register','/recover','/reset-password','/distributor/onboarding','/companies','/invitation'];
  const path=()=> (routeLocation.hash.slice(1)||'/').split('?')[0];
  const isDemo=()=>new URLSearchParams(routeLocation.hash.split('?')[1]||'').get('demo')==='1';
  const isPrivate=p=>p==='/sia'||p.startsWith('/platform')||(p.startsWith('/customer/')&&!authPaths.includes(p))||(p.startsWith('/distributor/')&&!authPaths.includes(p));
  const e=value=>escapeHTML(value ?? '');
  const businessAccount=()=>state.user?.accountType==='business'||!state.user?.accountType&&Boolean(state.companies?.length);
  const home=()=>businessAccount()?'/distributor/dashboard':'/customer/home';
  const accountBoundary=()=>'<section class="panel settings-panel"><h1>Use your separate '+(businessAccount()?'customer':'business')+' account</h1><p>Customer and business workspaces use separate accounts. Each needs its own email and mobile number. Sign out before registering or signing in to the other account.</p>'+link(home(),'Back to my workspace','btn secondary')+'<button class="btn primary" data-account-action="logout">Sign out</button></section>';
  const has=permission=>state.permissions.includes(permission);
  function captureReset() {
    if(path()!=='/reset-password')return;
    const params=new URLSearchParams(routeLocation.hash.split('?')[1]||'');
    if(params.has('token')) {resetToken=params.get('token');history.replaceState(null,'',`${location.pathname}${location.search}#/reset-password`);}
  }
  captureReset();
  async function api(endpoint,method='GET',payload,options={}) {
    if(location.protocol==='file:')throw new Error('Start the Node.js application to use real accounts. The Phase 1 demo still works locally.');
    const readOnly=method==='GET'||method==='POST'&&endpoint==='/public/vendors/nearby';
    let response,data;const controller=new AbortController(),timeout=readOnly?setTimeout(()=>controller.abort(),20000):null;
    const abortRead=()=>controller.abort();
    if(readOnly&&options.signal){
      if(options.signal.aborted)abortRead();
      else options.signal.addEventListener('abort',abortRead,{once:true});
    }
    try {
      const headers={};
      if (endpoint.startsWith('/companies/current')) headers['X-Company-ID']=state.activeCompany?.id||'';
      if (state.user?.id && endpoint!=='/auth/session') headers['X-Account-ID']=state.user.id;
      ({response,data}=await globalThis.SolarApi.request(endpoint,{method,body:payload,headers,signal:controller.signal}));
    }
    catch(error){if(readOnly&&options.signal?.aborted)throw new DOMException('The view has closed.','AbortError');if(error?.name==='AbortError')throw new Error('This view is taking longer than expected. Check your connection and try again.');throw new Error('The server could not be reached. Check your connection and try again.');}
    finally{if(timeout)clearTimeout(timeout);if(readOnly)options.signal?.removeEventListener('abort',abortRead);}
    if(!response.ok) {
      if(response.status===401){state={...state,user:null,activeCompany:null,permissions:[]};resources.clear();}
      if(['CSRF_REJECTED','ACCOUNT_CONTEXT_CHANGED'].includes(data.error?.code))void refresh({preserveForm:Boolean(document.querySelector('[data-onboarding-form]')||(data.error?.code==='CSRF_REJECTED'&&document.querySelector('#market-areas')))});
      if(method!=='GET'&&businessAccount()&&['ENTITLEMENT_REQUIRED','COMPANY_NOT_ACTIVE','ACTIVATION_REQUIRED','COMPANY_REQUIRED','PLAN_LIMIT_REACHED'].includes(data.error?.code))showActivationPrompt(data.error.message||'',data.error?.code);
      const error=new Error(data.error?.message||'This request could not be completed.');error.code=data.error?.code;
      if(response.status===429){
        const retryAfter=Number(response.headers?.get?.('Retry-After') || data.error?.retryAfter);
        if(Number.isSafeInteger(retryAfter) && retryAfter>0)error.retryAfter=retryAfter;
      }
      throw error;
    }
    return data;
  }
  let lastSessionAt=0;
  async function refresh(options={}) {
    if(pending)return pending;
    const preserve=options.preserveForm&&Boolean(document.querySelector('main form,[data-onboarding-form],[data-admin-page-view]')),previous=state;
    const epoch=preserve?generation:++generation;let retained=false;
    if(!preserve){resources.clear();state.loading=true;}
    pending=(async()=>{
      try {const data=await api('/auth/session');if(epoch===generation){retained=preserve&&previous.user?.id===data.user?.id&&previous.activeCompany?.id===data.activeCompany?.id&&previous.activeCompany?.lifecycle===data.activeCompany?.lifecycle&&JSON.stringify(previous.activeCompany?.osAccess&&[previous.activeCompany.osAccess.unlocked,previous.activeCompany.osAccess.status,previous.activeCompany.osAccess.trialDay,previous.activeCompany.osAccess.renewalReminder,previous.activeCompany.osAccess.trialEnd])===JSON.stringify(data.activeCompany?.osAccess&&[data.activeCompany.osAccess.unlocked,data.activeCompany.osAccess.status,data.activeCompany.osAccess.trialDay,data.activeCompany.osAccess.renewalReminder,data.activeCompany.osAccess.trialEnd])&&JSON.stringify(previous.permissions||[])===JSON.stringify(data.permissions||[])&&JSON.stringify(previous.customerPermissions||[])===JSON.stringify(data.customerPermissions||[])&&JSON.stringify(previous.platformPermissions||[])===JSON.stringify(data.platformPermissions||[]);if(preserve&&!retained){++generation;resources.clear();}state={...data,loading:false,error:''};lastSessionAt=Date.now();if(window.Organization)Organization.sessionChanged(previous,state);if(window.BusinessOnboarding)BusinessOnboarding.sessionChanged(previous,state);if(typeof Onboarding!=='undefined')Onboarding.sessionChanged(previous,state);if(window.Journey)Journey.sessionChanged(previous,state);}}
      catch(error){if(epoch===generation)state={loading:false,error:error.message,user:null,companies:[],activeCompany:null,permissions:[],customerPermissions:[],csrfToken:''};}
      finally{pending=null;if(!retained&&!options.deferRender&&typeof render==='function')render();}
    })();
    return pending;
  }
  function resource(key,endpoint,draw,options={}) {
    let record=resources.get(key);if(record&&record.endpoint!==endpoint){resources.delete(key);record=null;}
    if(record?.data&&Date.now()-record.loadedAt>20000){resources.delete(key);record=null;}
    if(record?.error)return options.error?options.error(record.error):problem(record.error);
    if(record?.data){
      if(key.startsWith('/platform'))record.draw=draw;
      return draw(record.data);
    }
    if(!record) {
      const request={loading:true,endpoint};resources.set(key,request);const epoch=generation;
      void api(endpoint).then(data=>{if(epoch!==generation||resources.get(key)!==request)return;resources.set(key,{data,endpoint,loadedAt:Date.now()});if(options.mountId&&options.viewHash===routeLocation.hash){const host=document.getElementById(options.mountId);if(host)host.innerHTML=draw(data);}else if(path()===key)render();}).catch(error=>{if(epoch!==generation||resources.get(key)!==request)return;resources.set(key,{error:error.message,endpoint});if(options.mountId&&options.viewHash===routeLocation.hash){const host=document.getElementById(options.mountId);if(host)host.innerHTML=options.error?options.error(error.message):problem(error.message);}else if(path()===key)render();});
    }
    const placeholder=(key==='/customer/home'||key==='/distributor/dashboard')?loading('dashboard',3):
      key==='/customer/enquiries'?loading('enquiries',4):key==='/customer/quotations'?loading('quotation-results',4):key==='/search'?loading('product',4):loading(options.loadingKind,options.loadingCount);
    return options.mountId?`<div id="${e(options.mountId)}">${placeholder}</div>`:placeholder;
  }
  function pagedRegion(data,content){
    return `<div data-admin-paged data-page="${e(data.page)}" data-page-size="${e(data.pageSize)}" data-total="${e(data.total)}">${content}</div>`;
  }
  async function loadResourcePage(key,page,signal){
    const record=resources.get(key);
    if(!record?.draw || path()!==key)throw new Error('This directory is no longer open.');
    const url=new URL(record.endpoint,location.origin);
    url.searchParams.set('page',String(page));
    const endpoint=url.pathname+url.search;
    const data=await api(endpoint,'GET',undefined,{signal});
    if(signal.aborted || resources.get(key)!==record || path()!==key)throw new DOMException('Page changed','AbortError');
    const html=record.draw(data);
    resources.set(key,{...record,data,endpoint,loadedAt:Date.now()});
    return html;
  }
  const stateCopy=key=>['/customer/home','/vendors'].includes(path())&&window.CustomerLocale?CustomerLocale.text(key):key;
  function loading(kind='panel',count=1,label=window.CustomerLocale?.text('Loading this view. Please wait…') || 'Loading this view. Please wait…') {
    return `<div data-solar-loading="${e(kind)}" data-count="${e(count)}"><div class="solar-loading-preview" role="status"><span class="sr-only">${e(label)}</span></div></div>`;
  }
  function problem(message){return `<section class="panel account-state" role="alert"><span class="round-icon">${icon('help')}</span><h2>${e(stateCopy('We couldn’t open this view.'))}</h2><p class="muted">${e(stateCopy(message))}</p><button class="btn secondary" data-account-action="refresh">${e(stateCopy('Try again'))}</button>${businessAccount()?link('/distributor/dashboard','Back to Business OS','text-link'):link('/customer/login',e(stateCopy('Sign in')),'text-link')}</section>`;}
  function showActivationPrompt(message='',code=''){
    if(!document.body)return;
    let dialog=document.getElementById('business-activation-prompt');
    if(!dialog){document.body.insertAdjacentHTML('beforeend',`<dialog id="business-activation-prompt" class="activation-prompt" aria-labelledby="activation-prompt-title"><form method="dialog"><button class="activation-prompt-close" aria-label="Close">×</button></form><span class="round-icon">${icon('lock')}</span><p class="eyebrow">BUSINESS WORKSPACE</p><h2 id="activation-prompt-title">One step before you start</h2><p data-activation-message></p><div class="activation-prompt-actions"><a class="btn primary" data-activation-next></a><a class="btn secondary" href="#/distributor/dashboard">Keep exploring</a></div></dialog>`);dialog=document.getElementById('business-activation-prompt');}
    const setupNeeded=!state.activeCompany||state.activeCompany.lifecycle!=='active';
    const copy={ENTITLEMENT_REQUIRED:'Your company is set up. Choose a plan to unlock this business action.',COMPANY_NOT_ACTIVE:'Finish your company setup and activation review before starting this work.',ACTIVATION_REQUIRED:'Finish company setup and choose a plan before starting this work.',COMPANY_REQUIRED:'Choose or set up a company before adding business records.',PLAN_LIMIT_REACHED:'Your current plan or team size limit has been reached. Review the plan or adjust your team size.'};
    dialog.querySelector('[data-activation-message]').textContent=copy[code]||message||'Complete company setup and choose a plan to start this work.';
    const next=dialog.querySelector('[data-activation-next]');next.href=!state.activeCompany&&(state.companies||[]).length?'#/companies':setupNeeded?'#/distributor/setup':'#/distributor/subscription';next.textContent=!state.activeCompany&&(state.companies||[]).length?'Choose a company':setupNeeded?'Set up my company':'View plans';
    if(!dialog.open)dialog.showModal();
  }
  function businessModulePreview(p){
    const label=routes[p]?.[1]||'Business tool',company=state.activeCompany,setupNeeded=!company||company.lifecycle!=='active',needsChoice=!company&&(state.companies||[]).length>0;
    const next=needsChoice?'/distributor/dashboard?companies=1':setupNeeded?'/distributor/setup':'/distributor/subscription';
    const message=needsChoice?'Choose one of your authorized companies to see its workspace.':setupNeeded?'Complete your company profile first. Then choose a plan when you are ready to start real work.':'Choose a plan to activate business actions. Your saved company details remain available.';
    return `${heading('YOUR BUSINESS WORKSPACE',t(label),'Explore what this area will help you manage. No business records are changed in preview.') }<section class="panel activation-preview"><span class="round-icon">${icon('lock')}</span><div><p class="eyebrow">PREVIEW</p><h2>This area is ready when you are.</h2><p>${e(message)}</p><div class="activation-prompt-actions">${link(next,setupNeeded?'Set up my company':'View plans','btn primary')}${link('/distributor/dashboard','Back to Home','btn secondary')}</div></div></section>`;
  }
  function preCompanySettings(){
    const user=state.user||{},hasCompanies=(state.companies||[]).length>0;
    return `${heading('YOUR BUSINESS ACCOUNT','Profile & settings','Manage your account and prepare your company workspace.') }<div class="settings-grid"><section class="panel settings-panel"><p class="eyebrow">ACCOUNT</p><h2>${e(user.name||'Business owner')}</h2><p class="muted">${e(user.email||'')}</p>${link('/account-security','Account security '+icon('arrow'),'btn secondary')}</section><section class="panel settings-panel"><p class="eyebrow">COMPANY</p><h2>${hasCompanies?'Choose your company':'Set up your company'}</h2><p class="muted">${hasCompanies?'Select a company you are authorised to use.':'Add the business details customers will see and prepare your team. You can save and return later.'}</p>${link(hasCompanies?'/distributor/dashboard?companies=1':'/distributor/setup',(hasCompanies?'Choose a company':'Open company setup')+' '+icon('arrow'),'btn primary')}<div class="divider">PLAN & ACCESS</div><p class="muted">Choose a plan when you are ready to begin real work in Solar OS.</p>${hasCompanies?'<p class="fine-print">Choose a company above to see its plan and billing access.</p>':link('/distributor/subscription','View plans and access '+icon('arrow'),'btn secondary')}</section></div>`;
  }
  function preCompanyPlans(){
    const hasCompanies=(state.companies||[]).length>0;
    return `${heading('BUSINESS ACCESS','Plans & activation','Get your company ready, then choose the plan that fits your team.') }<section class="panel activation-preview"><h2>${hasCompanies?'Choose a company first':'Create your company workspace first'}</h2><p>${hasCompanies?'Select a company workspace to view its setup and plans.':'Plans are attached to a company workspace. Create one before choosing a plan.'}</p>${link(hasCompanies?'/distributor/dashboard?companies=1':'/distributor/setup',(hasCompanies?'Choose my company':'Continue company setup')+' '+icon('arrow'),'btn primary')}${link('/distributor/dashboard','Keep exploring','text-link')}</section>`;
  }
  function field(label,name,type='text',value='',extra=''){return `<label>${t(label)}<input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;}
  function feedback(message=flash){return `<p id="account-feedback" class="account-feedback" role="status" aria-live="polite">${e(message)}</p>`;}
  function form(id,content,submit,message=flash){return `<form id="${id}" class="account-form">${content}${feedback(message)}<button type="submit" class="btn primary">${submit}${icon('arrow')}</button></form>`;}
  function accountFrame(title,description,content){return `<div class="auth-layout"><div><p class="eyebrow">MY SOLAR · YOUR ACCOUNT</p><h1>${title}</h1><p class="muted">${description}</p><div class="auth-art">${icon('sun')}</div></div><section class="panel settings-panel">${content}</section></div>`;}
  function loginPage(distributor=false) {
    if(state.user){const target=Organization.hasInvitation()?'/invitation':home();if(path()!==target)queueMicrotask(()=>navigate(target));return loading();}
    if(!distributor)return MobileAuth.login({customer:true});
    if(window.MobileAuth&&!MobileAuth.emailMode())return MobileAuth.login();
    return '<div class="auth-login"><section data-business-email-signin class="panel settings-panel" aria-labelledby="signin-title"><h1 id="signin-title">Sign in</h1>'+form('account-login',field('Email address','email','email','','required autocomplete="username" maxlength="254"')+field('Password','password','password','','required autocomplete="current-password" minlength="12" maxlength="128"')+'<label>Account type<select name="accountType"><option value="customer" '+(!distributor?'selected':'')+'>Customer</option><option value="business" '+(distributor?'selected':'')+'>Business</option></select></label>','Sign in',state.error||flash)+'<div class="account-links">'+link(Journey.authPath('/recover'),'Forgot password?','text-link')+(window.MobileAuth?MobileAuth.switchButton():'')+'</div></section></div>';
  }
  function adminLoginPage(recovery=false){
    const authorised=(state.platformPermissions||[]).includes('platform.companies.read');
    if(state.user&&authorised&&!recovery){queueMicrotask(()=>navigate('/platform'));return loading();}
    const content=state.user&&!recovery?'<p class="account-feedback" role="alert">This account cannot access platform administration. Sign out to use an authorised administrator account.</p><button class="btn primary" data-account-action="logout">Sign out</button>':recovery?form('account-admin-recover',field('Email address','email','email','','required autocomplete="email" maxlength="254"'),'Request recovery',flash)+link('/admin/login','Back to Administrator Login','text-link'):form('account-login','<input type="hidden" name="purpose" value="platform">'+field('Email address','email','email','','required autocomplete="username" maxlength="254"')+field('Password','password','password','','required autocomplete="current-password" maxlength="128"'),'Sign in',state.error||flash)+'<div class="account-links">'+link('/admin/recover','Forgot password?','text-link')+'</div>';
    return '<div class="admin-login"><section class="panel settings-panel" aria-labelledby="admin-signin-title"><p class="eyebrow">PLATFORM ADMINISTRATION</p><h1 id="admin-signin-title">'+(recovery?'Administrator password recovery':'MY SOLAR — Administrator Login')+'</h1><p class="admin-login-intro">'+(recovery?'Use the email address of your existing administrator account. Recovery does not grant administrator access.':'Secure access for authorised MY SOLAR platform administrators.')+'</p>'+content+'</section></div>';
  }
  function requestLoginCode(f){
    if(f.hasAttribute('data-business-email-form')){
      f.dispatchEvent(new Event('business-login-verification'));
      return;
    }
    if(!f.elements.code){const group=document.createElement('div');group.dataset.loginVerification='';group.innerHTML=field('Authenticator or recovery code','code','text','','required autocomplete="one-time-code" maxlength="32"')+'<button class="btn secondary" type="button" data-login-back>Back to sign in</button>';f.querySelector('#account-feedback').before(group);}
    f.querySelectorAll('label').forEach(label=>{if(label.querySelector('[name=email],[name=password],[name=mobile],[name=pin]'))label.hidden=true;});f.querySelector('button[type=submit]').firstChild.textContent='Verify and sign in';f.elements.code.focus();
  }
  function registerPage(){if(state.user)return loginPage();const business=new URLSearchParams(routeLocation.hash.split('?')[1]||'').get('journey')==='distributor';return accountFrame(business?'Your solar business starts here.':'Your solar journey starts here.','SIA will guide account creation and email verification. Your profile can wait.','<button type="button" class="btn primary" '+(business?'data-business-start':'data-customer-start')+'>Start with SIA</button>'+link(business?'/distributor/login':'/customer/login','Already registered? Sign in','text-link'));}
  function legacyRecoveryPage(reset=false){if(!reset&&window.MobileAuth&&!MobileAuth.emailMode())return MobileAuth.recovery(recoveryPurpose);return accountFrame(reset?'A fresh start.':'Let’s help you<br>find your way back.',reset?'Use the one-time link provided to your email address.':'Recovery availability depends on the platform’s email configuration.',`<h2>${reset?'Reset your password':'Password recovery'}</h2>${!reset&&!state.recoveryAvailable?'<p class="info-callout">Email recovery is not configured. No email will be sent.</p>':''}${reset&&!resetToken?'<p class="account-feedback">Open a valid reset link from your email. Tokens are not displayed here.</p>':form(reset?'account-reset':'account-recover',reset?field('New password · 12–128 characters','password','password','','required autocomplete="new-password" minlength="12" maxlength="128"'):field('Account email address','email','email','','required autocomplete="email" maxlength="254"')+'<label>Account type<select name="accountType"><option value="customer">Customer</option><option value="business">Business</option></select></label>',reset?'Change password':'Request recovery')}${link(Journey.authPath('/customer/login'),'Back to sign in','text-link')}${!reset&&window.MobileAuth?MobileAuth.switchButton():''}`);}
  function recoveryPage(reset=false){
    if(reset)return legacyRecoveryPage(true);
    if(window.MobileAuth&&!MobileAuth.emailMode())return MobileAuth.recovery(recoveryPurpose);
    const confirm=Boolean(passwordChallenge);
    const fields=confirm?field('Six-digit code from your email','otp','text','','required inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code"')+field('New password','password','password','','required autocomplete="new-password" minlength="12" maxlength="128"')+field('Confirm new password','confirmPassword','password','','required autocomplete="new-password" minlength="12" maxlength="128"'):field('Email address','email','email','','required autocomplete="email" maxlength="254"')+'<label>Account type<select name="accountType"><option value="customer" '+(recoveryPurpose==='customer'?'selected':'')+'>Customer</option><option value="business" '+(recoveryPurpose==='business'?'selected':'')+'>Business</option></select></label>';
    return accountFrame('Reset your password.',confirm?'Enter the code in this browser and choose a new password.':'We will email a single-use code for your selected account.', '<h2>'+(confirm?'Check your email':'Forgot password?')+'</h2>'+(!state.recoveryAvailable?'<p class="info-callout">Recovery email is unavailable. No code will be sent.</p>':'')+(confirm?'<p>The code expires after 15 minutes. Check Spam too. Opening this screen does not confirm email delivery.</p>':'<p>Customer and business accounts use different email addresses. Choose the type of account you want to reset.</p>')+form(confirm?'account-password-code-confirm':'account-password-code-request',fields,confirm?'Set new password':'Send reset code')+(confirm?'<button type="button" class="text-link" data-password-code-restart>Change details or request a new code</button>':'')+link(Journey.authPath(recoveryPurpose==='business'?'/distributor/login':'/customer/login'),'Back to sign in','text-link'));
  }
  function onboarding(){
    if(!state.user)return accountFrame('Grow your solar business.','One account for distributors and installers.',Workspace.journey(1)+link('/register?journey=distributor','Create your account '+icon('arrow'),'btn primary')+link('/distributor/login?journey=distributor','Already registered? Log in','text-link'));
    return SiaWelcome.setup();
  }
  function homeRedirect(fragment) {
    if (state.loading || state.error || !state.user || !businessAccount() || isDemo()) return null;
    const [pathname, search] = fragment.slice(1).split('?');
    if (pathname === '/companies') return '/distributor/dashboard' + (state.companies.length > 1 ? '?companies=1' : '');
    if (pathname === '/distributor/onboarding' && state.companies.length && new URLSearchParams(search).get('new') !== '1') return '/distributor/dashboard';
    return null;
  }
  async function selectCompany(companyId) {
    if (!state.companies.some(company => company.id === companyId)) throw new Error('Choose a company you have access to.');
    if (state.activeCompany?.id !== companyId) {
      await api('/companies/select','POST',{companyId});
      await refresh({deferRender:true});
      if (state.activeCompany?.id !== companyId) throw new Error(state.error || 'Your access changed. Refresh to choose a company.');
    }
    navigate(Organization.hasInvitation()?'/invitation':'/distributor/dashboard');
  }
  const routePermission={
    '/distributor/marketplace-leads':'company.setup.read','/distributor/activate':'subscription.read','/distributor/website':'company.brand.read','/distributor/service-contracts':'service.read','/distributor/equipment':'orders.read','/distributor/import':'customers.manage','/distributor/templates':'quotations.read','/distributor/public-profile':'company.setup.read','/distributor/white-label':'company.setup.read','/distributor/partners':'partners.read','/distributor/subscription':'subscription.read','/distributor/reports':'workspace.read','/distributor/field':'tasks.own','/distributor/work-reports':'workreports.own','/distributor/crm':'crm.read','/distributor/customers':'customers.read','/distributor/orders':'orders.read','/distributor/procurement':'procurement.read','/distributor/suppliers':'procurement.read','/distributor/payables':'finance.read','/distributor/tasks':'tasks.own',
    '/distributor/enquiry':'leads.read','/distributor/quotation':'quotations.read','/distributor/quotation/new':'quotations.manage','/distributor/notifications':'workspace.read',
    '/distributor/catalogue':'offers.read','/distributor/offers':'offers.read','/distributor/offer':'offers.manage','/distributor/service-areas':'company.setup.read',
    '/distributor/setup':'company.setup.read','/distributor/branding':'company.brand.manage','/distributor/team':'members.read','/distributor/employment':'workspace.read','/distributor/audit':'audit.read',
    '/distributor/automation':'automation.read','/distributor/dashboard':'workspace.read','/distributor/leads':'leads.read','/distributor/quotations':'quotations.read',
    '/distributor/projects':'projects.read','/distributor/inventory':'inventory.read','/distributor/funding':'funding.read','/distributor/accounts':'finance.read',
    '/distributor/service':'service.read','/distributor/settings':'company.manage','/distributor/sales-booster':'company.manage','/sia':'sia.read'
  };
  function canOpenEmployment(){return !isDemo()&&businessAccount()&&Boolean(state.activeCompany)&&state.activeCompany.role!=='owner'&&has('workspace.read');}
  function navAllowed(p){if(p==='/distributor/employment')return canOpenEmployment();if(isDemo())return true;const setupPaths=['/distributor/marketplace-leads','/distributor/activate','/distributor/public-profile','/distributor/white-label','/distributor/dashboard','/distributor/setup','/distributor/branding','/distributor/team','/distributor/settings','/distributor/subscription'];if(state.activeCompany?.lifecycle!=='active'&&(p==='/sia'||p.startsWith('/distributor/')&&!setupPaths.includes(p)))return false;if(p==='/distributor/templates'&&state.activeCompany?.employeeScope&&state.activeCompany.employeeScope!=='company')return false;if(p==='/distributor/reports'&&!['crm.read','quotations.read','orders.read','tasks.own','projects.read','projects.assigned.read','finance.read','procurement.read','service.read','service.assigned'].some(has))return false;const permission=routePermission[p];return !permission||has(permission)||(p==='/distributor/funding'&&has('funding.assigned.read'))||(p==='/distributor/projects'&&has('projects.assigned.read'))||(p==='/distributor/service'&&has('service.assigned'));}
  function navPreviewAllowed(p){if(p==='/distributor/employment')return canOpenEmployment();if(isDemo())return true;if(!businessAccount())return false;if(!state.activeCompany)return true;if(p==='/distributor/templates'&&state.activeCompany?.employeeScope&&state.activeCompany.employeeScope!=='company')return false;if(p==='/distributor/reports'&&!['crm.read','quotations.read','orders.read','tasks.own','projects.read','projects.assigned.read','finance.read','procurement.read','service.read','service.assigned'].some(has))return false;const permission=routePermission[p];return !permission||has(permission)||(p==='/distributor/funding'&&has('funding.assigned.read'))||(p==='/distributor/projects'&&has('projects.assigned.read'))||(p==='/distributor/service'&&has('service.assigned'));}
  function dashboard(){const company=state.activeCompany;return `${heading('YOUR AUTHORIZED COMPANY',`Welcome, ${e(state.user.name)}.`,`${e(company.name)} · ${e(company.role_label)}`,link('/distributor/dashboard?companies=1','Switch company '+icon('compare'),'btn secondary'))}${feedback()}<section class="panel account-welcome"><span class="round-icon">${icon('check')}</span><div><h2>Your company workspace is ready.</h2><p class="muted">Your membership and company permissions are connected. Open the records and workflows permitted for your account. Only saved application records appear; no demonstration activity is mixed into your account.</p></div></section><div class="feature-grid section">${distributorNav.filter(([p])=>!p.endsWith('/dashboard')&&navAllowed(p)).map(([p,i,label])=>`<a class="panel feature" href="#${p}">${icon(i)}<h3>${t(label)}</h3><p class="muted">${p.endsWith('/settings')?'Manage your account details.':['/distributor/leads','/distributor/quotations','/customer/enquiries','/customer/quotations','/customer/compare'].includes(p)?'Open your private enquiry and quotation workflow.':'Open your authorised records and available actions.'}</p></a>`).join('')}</div>`;}
  function futureModule(p){const customer=p.startsWith('/customer/');const module=p==='/sia'?'sia':p.split('/').at(-1);const target=module==='compare'?'quotations':module;
    return resource(p,customer?`/customer/modules/${target}`:`/companies/current/modules/${target}`,()=>`${heading(customer?'YOUR CUSTOMER WORKSPACE':'YOUR COMPANY WORKSPACE',t(routes[p][1]),p==='/distributor/sales-booster'?'Sales Booster is coming soon. Online lead automation and social integrations are not active yet.':'Your access is authorized. This workflow will be implemented in a later phase.')}${p==='/sia'?`<section class="panel account-state">${avatar('large')}<h2>SIA · Virtual CEO</h2><p class="muted">AIRA Labs’ signature AI Virtual CEO. Your replaceable avatar, summary and approvals layout remain available in the fictional preview. AI execution is not connected.</p>${link('/sia?demo=1','Explore the SIA layout','btn secondary')}</section>`:`<section class="panel account-state"><span class="round-icon">${icon('box')}</span><h2>${p==='/distributor/sales-booster'?'Sales Booster is being prepared.':'No operational records yet.'}</h2><p class="muted">${customer?'Only your own records will appear here.':module==='projects'&&has('projects.assigned.read')?'Only installation work assigned to you will appear here.':p==='/distributor/sales-booster'?'This page is an availability notice. It does not connect Facebook, Instagram or WhatsApp and does not submit leads.':'Records will belong to your active company.'} ${p==='/distributor/sales-booster'?'':'Creation, updates and business actions are reserved for future phases.'}</p>${p==='/distributor/sales-booster'?link('/distributor/dashboard','Back to Home','btn secondary'):link(`${p}?demo=1`,'View fictional layout examples','btn secondary')}</section>`}`);
  }
  function profilePage(){
    const settingsPath='/customer/settings';
    const details=resource(settingsPath,'/customer/profile',({profile})=>{
      const languageOptions=[['en','English'],['ml','മലയാളം'],['ta','தமிழ்']]
        .map(([code,name])=>`<option value="${code}" ${code===profile.preferred_language?'selected':''}>${name}</option>`).join('');
      const fields=field('Display name','name','text',profile.name,'required maxlength="100" autocomplete="name"')+
        field('Phone','phone','tel',profile.phone,'maxlength="24" autocomplete="tel"')+
        field('City or district','city','text',profile.city,'maxlength="100" autocomplete="address-level2"')+
        `<label>${e(t('Preferred language'))}<select name="language">${languageOptions}</select></label>`;
      return `<div data-customer-profile-details><section class="panel settings-panel">
        <h2>${e(t('Your details'))}</h2>
        <p>${e(t('Account email'))} · <bdi data-profile-email>${e(profile.email)}</bdi> · ${e(t('Read only'))}</p>
        ${form('account-profile',fields,e(t('Save profile')))}
        <div class="divider">${e(t('Account security'))}</div>
        <button type="button" class="btn secondary" data-account-action="logout-all">${e(t('Sign out all sessions'))}</button>
      </section></div>`;
    });
    const saved=resources.get(settingsPath)?.data?.profile;
    const facts=saved?[['Display name',saved.name],['Phone',saved.phone],['City or district',saved.city]].filter(([,value])=>value?.trim()):[];
    const heroText=(tag,key)=>`<${tag} data-customer-copy="${e(key)}">${e(t(key))}</${tag}>`;
    const hero=`<div data-customer-profile-heading><header class="customer-profile-hero">
      <div class="customer-profile-copy">
        ${heroText('p','Your personal account')}
        ${heroText('h1','Profile & settings')}
        ${heroText('p','Profile changes are saved to your signed-in account.')}
        ${facts.length?`<dl class="customer-profile-facts">${facts.map(([label,value])=>`<div>
          ${heroText('dt',label)}<dd><bdi${label==='Phone'?' dir="ltr"':''}>${e(value)}</bdi></dd>
        </div>`).join('')}</dl>`:''}
      </div>
      <img class="customer-profile-art" src="/assets/profile-data-illustration.webp" alt="" width="740" height="740" sizes="(max-width: 460px) 28vw, (max-width: 900px) 21vw, 216px" loading="eager">
    </header></div>`;
    return hero+details;
  }
  function membersView(data){return `<section class="panel account-members"><div class="panel-heading"><div><h2>Company memberships</h2><p class="muted">Add existing registered accounts. No invitation email is sent.</p></div></div><div class="member-list">${data.members.map(member=>`<div class="member-row"><div><strong>${e(member.name)}</strong><small>${e(member.email)}</small></div>${member.role==='owner'?status('Owner · Protected','gold'):`<form class="member-update" data-membership="${e(member.id)}"><label><span class="sr-only">Role for ${e(member.name)}</span><select name="role">${data.assignableRoles.map(role=>`<option value="${role}" ${role===member.role?'selected':''}>${e(roleLabel(role))}</option>`).join('')}</select></label><label><span class="sr-only">Membership status for ${e(member.name)}</span><select name="status">${['active','suspended','removed'].map(status=>`<option ${status===member.status?'selected':''}>${status}</option>`).join('')}</select></label><button class="btn small secondary">Save membership</button></form>`}</div>`).join('')}</div><div class="settings-panel"><h3>Add a registered team member</h3>${form('account-member-add',field('Registered account email','email','email','','required maxlength="254"')+`<label>Company role<select name="role">${data.assignableRoles.map(role=>`<option value="${role}">${e(roleLabel(role))}</option>`).join('')}</select></label>`,'Add membership')}</div></section>`;}
  function roleLabel(role){return {auditor:'Read-only Auditor',part_time_sales:'Part-Time Sales Executive',sales:'Sales',supervisor:'Supervisor',field_engineer:'Field Engineer',inventory_manager:'Inventory Manager',accounts:'Accounts'}[role]||role;}
  function companySettings(){return resource('/distributor/settings','/companies/current',({company})=>{
    const members=resources.get('members');const events=resources.get('audit');
    if(!members){resources.set('members',{loading:true});const epoch=generation;void api('/companies/current/members').then(data=>{if(epoch===generation){resources.set('members',{data});if(path()==='/distributor/settings')render();}}).catch(error=>{if(epoch===generation){resources.set('members',{error:error.message});if(path()==='/distributor/settings')render();}});}
    if(!events){resources.set('audit',{loading:true});const epoch=generation;void api('/companies/current/audit').then(data=>{if(epoch===generation){resources.set('audit',{data});if(path()==='/distributor/settings')render();}}).catch(error=>{if(epoch===generation){resources.set('audit',{error:error.message});if(path()==='/distributor/settings')render();}});}
    return `${heading('YOUR COMPANY',t('Profile & settings'),'Company details, setup progress and team access.',link('/distributor/setup','Company setup '+icon('arrow'),'btn secondary'))}<div class="settings-grid"><section class="panel settings-panel"><h2>Company profile</h2>${form('account-company-profile',field('Company name','name','text',company.name,'required maxlength="100"')+field('City or district','city','text',company.city,'required maxlength="100"')+field('Business email','email','email',company.business_email,'required maxlength="254"')+field('Business phone','phone','tel',company.phone,'maxlength="24"')+`<label>Public storefront description<textarea name="description" maxlength="500" rows="4">${e(company.storefront_description)}</textarea></label><label class="checkbox-label"><input type="checkbox" name="published" ${company.storefront_published?'checked':''}> Publish company name, city and description</label><p class="fine-print">Business email and phone stay private. Publishing does not create product offers or verify this business.</p>`,'Save company profile')}</section><section class="panel settings-panel"><p class="eyebrow">ONE PLATFORM. YOUR IDENTITY.</p><h2>Brand preview</h2><p class="muted">Explore company colours, a replaceable logo and a sample storefront. These preview settings are session-only.</p>${link('/distributor/settings?demo=1','Open brand preview '+icon('arrow'),'btn secondary')}<h3 class="account-space">Active company</h3><p class="muted">${e(company.name)}<br>${e(state.activeCompany.role_label)}</p>${link('/distributor/dashboard?companies=1','Switch authorized company','text-link')}${link('/distributor/subscription','Review plan & access','text-link')}</section></div><div class="account-space">${members?.data?membersView(members.data):members?.error?problem(members.error):loading()}</div><section class="panel account-space"><div class="panel-heading"><h2>Recent company security events</h2></div>${events?.data?`<ul class="audit-list">${events.data.events.map(event=>`<li><strong>${e(event.action.replaceAll('.',' · '))}</strong><span>${e(new Date(event.created_at).toLocaleString(locale==='ml'?'ml-IN':locale==='ta'?'ta-IN':'en-IN',{timeZone:'Asia/Kolkata'}))}</span></li>`).join('')||'<li>No company events yet.</li>'}</ul>`:events?.error?`<p class="muted account-pad">${e(events.error)}</p>`:loading('line')}</section>`;
  });}
  function page(p){
    if(!routes[p])return null;
    if(window.Experience&&Experience.isStorefront(p)&&!isDemo())return Experience.storefront(p);
    if(p==='/app-info')return Experience.appInfo();
    if(window.Marketplace&&Marketplace.isPublic(p)&&!isDemo())return Marketplace.page(p);
    if(p==='/storefront')return Organization.page(p);
    if(!authPaths.includes(p)&&(!isPrivate(p)||isDemo()))return null;
    if(state.loading)return p==='/customer/enquiries'?loading('enquiries',4):p==='/customer/quotations'?loading('quotations',4):loading();
    if(p==='/admin/login'||p==='/admin/recover')return adminLoginPage(p==='/admin/recover');
    if(p==='/account/reminders')return state.user?Automation.page(p):loginPage(false);
    if(p==='/account-security')return state.user?AccountSecurity.page():loginPage(false);
    if(p==='/invitation')return Organization.page(p);
    if(p==='/customer/login'||p==='/distributor/login')return loginPage(p.startsWith('/distributor'));
    if(p==='/register')return registerPage();if(p==='/recover')return recoveryPage();if(p==='/reset-password')return recoveryPage(true);
    if(state.user&&state.user.accountType&&((p.startsWith('/customer/')&&!authPaths.includes(p)&&businessAccount())||((p.startsWith('/distributor/')&&!['/distributor/login'].includes(p)||p==='/companies')&&!businessAccount())))return accountBoundary();
    if(p==='/distributor/onboarding')return state.error?problem(state.error):onboarding();if(p==='/companies')return state.error?problem(state.error):state.user?SiaWelcome.business():loginPage(true);
    if(state.error)return problem(state.error);if(!state.user)return p.startsWith('/platform')?adminLoginPage():loginPage(!p.startsWith('/customer/'));
    if(['/platform/locations','/platform/mail','/platform/operations','/platform/white-label-requests','/platform/costs'].includes(p))return ReleaseTools.page(p);
    if(p==='/platform/referrals')return (state.platformPermissions||[]).includes('platform.referrals.read')?Experience.page(p):problem('Platform referral access required.');
    if(p==='/platform/razorpay')return (state.platformPermissions||[]).includes('platform.commercial.read')?BusinessAccess.page(p):problem('Platform commercial access required.');
    if(p.startsWith('/platform')){const commercialPage=Commercial.page(p);if(commercialPage!==null)return commercialPage;const marketplacePage=Marketplace.page(p);return marketplacePage===null?Organization.page(p):marketplacePage;}
    if(businessAccount()&&!isDemo()&&p.startsWith('/distributor/')){
      if(!state.activeCompany){
        if(p==='/distributor/dashboard')return SiaWelcome.business();
        if(p==='/distributor/setup'||p==='/distributor/onboarding')return SiaWelcome.setup();
        if(p==='/distributor/settings')return preCompanySettings();
        if(p==='/distributor/subscription'||p==='/distributor/activate')return preCompanyPlans();
        return businessModulePreview(p);
      }
      const preActivationPaths=new Set(['/distributor/dashboard','/distributor/setup','/distributor/team','/distributor/employment','/distributor/settings','/distributor/subscription','/distributor/activate','/distributor/public-profile','/distributor/branding','/distributor/service-areas','/distributor/white-label']);
      const access=state.activeCompany.osAccess||{},readOnlyExisting=access.hadAccess&&new URLSearchParams(routeLocation.hash.split('?')[1]||'').get('access')==='read-only';
      const subscriptionFree=new Set(['/distributor/leads','/distributor/enquiry','/distributor/notifications','/distributor/dashboard','/distributor/marketplace-leads','/distributor/activate','/distributor/subscription','/distributor/setup','/distributor/branding','/distributor/public-profile','/distributor/service-areas','/distributor/settings','/distributor/white-label','/distributor/team','/distributor/employment']);
      if(p!=='/distributor/sales-booster'&&((state.activeCompany.lifecycle!=='active'&&!preActivationPaths.has(p))||(access.managed&&!access.unlocked&&!subscriptionFree.has(p)&&!readOnlyExisting)))return businessModulePreview(p);
    }
    if(!p.startsWith('/customer/')&&!state.activeCompany)return SiaWelcome.business();
    if(!navAllowed(p))return problem('Your company role does not grant access to this screen.');
    if(window.BusinessAccess){const accessPage=BusinessAccess.page(p);if(accessPage!==null)return accessPage;}
    if(window.ReleaseTools){const toolsPage=ReleaseTools.page(p);if(toolsPage!==null)return toolsPage;}
    if(window.Commercial){const commercialPage=Commercial.page(p);if(commercialPage!==null)return commercialPage;}
    if(window.SIA){const siaPage=SIA.page(p);if(siaPage!==null)return siaPage;}
    const automationPage=window.Automation?.page(p);if(automationPage!==null&&automationPage!==undefined)return automationPage;
    if(window.Experience){const experiencePage=Experience.page(p);if(experiencePage!==null)return experiencePage;}
    if(p==='/distributor/dashboard'&&state.activeCompany?.lifecycle!=='active'&&has('company.setup.read'))return Organization.page(p);
    if(window.Operations){const operationsPage=Operations.page(p);if(operationsPage!==null)return operationsPage;}
    if(window.Purchase){const purchasePage=Purchase.page(p);if(purchasePage!==null)return purchasePage;}
    if(p==='/distributor/settings')return companySettings();
    const marketplacePage=Marketplace.page(p);if(marketplacePage!==null)return marketplacePage;
    const organizationPage=Organization.page(p);if(organizationPage!==null)return organizationPage;
    if(p==='/distributor/dashboard')return dashboard();if(p==='/customer/settings')return profilePage();if(p==='/distributor/settings')return companySettings();
    return futureModule(p);
  }
  function channel(p,original){if(p.startsWith('/platform'))return 'public';if(!isDemo()&&(p==='/distributor/dashboard'||p==='/companies'||businessAccount()&&(p.startsWith('/distributor/')||p==='/account-security'||p==='/account/reminders')))return 'distributor';return isPrivate(p)&&!isDemo()&&(state.loading||state.error||!state.user||(!p.startsWith('/customer/')&&!state.activeCompany))?'public':original;}
  function person(){return {name:isDemo()?'Demo workspace':state.user?.name||'Your account',role:isDemo()?'Fictional preview':state.activeCompany?.role_label||(businessAccount()?'Business account':'Customer')};}
  function navigate(target){
    if(routeLocation.hash!==`#${target}`){routeLocation.hash=target;return;}
    const region=document.querySelector('[data-admin-page-view]');
    if(region?.dataset.adminPageView===path() && new URLSearchParams(target.split('?')[1]).has('page'))return;
    render();
  }
  async function createPersonalAccount(data,audience,options={}) {
    if(!['customer','distributor'].includes(audience))throw new Error('Choose a supported onboarding journey.');
    if(pending)await pending;
    if(state.user)return {created:false,signedIn:true,next:home()};
    if(!state.csrfToken)await refresh({preserveForm:true,deferRender:true});
      if(!state.csrfToken)throw new Error(state.error||'Your security session is unavailable. Refresh the page before continuing.');
    const accountType=Organization.hasInvitation()&&Organization.registrationAccountType?Organization.registrationAccountType():audience==='distributor'?'business':'customer';
    if(state.localPinSignup && data.mobile && data.pin && !data.challenge && !Organization.hasInvitation() && !data.referralCode){
      await api('/auth/pin/local/register','POST',{name:data.name,email:data.email,mobile:data.mobile,countryCode:data.countryCode,pin:data.pin,accountType,legalConsent:LegalConsent.payload(data,accountType)});
      MobileAuth.useMobile();
    } else if(data.mobile&&!data.challenge){const result=await api('/auth/pin/register/request','POST',{name:data.name,email:data.email,mobile:data.mobile,countryCode:data.countryCode||'+91',accountType,...(data.previousChallenge?{previousChallenge:data.previousChallenge}:{}),...(data.referralCode?{referralCode:data.referralCode}:{}),...(Organization.registrationToken?.()?{invitationToken:Organization.registrationToken()}: {})});return {...result,pending:true,accountType};}
    else if(data.challenge){if(data.pin){await api('/auth/pin/register/confirm','POST',{challenge:data.challenge,otp:data.otp,pin:data.pin,legalConsent:LegalConsent.payload(data,accountType)});MobileAuth.useMobile();}else {await api('/auth/register/confirm','POST',{challenge:data.challenge,otp:data.otp,legalConsent:LegalConsent.payload(data,accountType)});MobileAuth.useEmail();}}
    else {const result=await api('/auth/register','POST',{name:data.name,email:data.email,password:data.password,accountType,...(Organization.registrationToken?.()?{invitationToken:Organization.registrationToken()}: {})});return {...result,pending:true,emailSignup:true,accountType,email:data.email};}
    await refresh({...options,deferRender:options.deferRender&&Boolean(document.querySelector('[data-onboarding-form]'))});
    const signedIn=Boolean(state.user)&&!state.error;
    const next=signedIn?(Organization.hasInvitation()?'/invitation':home()):
      audience==='distributor'?'/distributor/login?journey=distributor':Journey.authPath('/customer/login');
    return {created:true,signedIn,next};
  }
  async function registerFromModal(data,audience) {
    if(submitting)throw new Error('Another account request is already in progress. Please wait.');
    submitting=true;
    try{return await createPersonalAccount(data,audience,{deferRender:true});}
    finally{submitting=false;}
  }
  async function run(action,formElement){
    if(submitting)return;submitting=true;flash='';const submit=formElement?.querySelector('button[type="submit"],button:not([type])');if(submit)submit.disabled=true;
    try{await action();}
    catch(error){if(formElement&&!formElement.isConnected)return;flash=error.message;const feedbackElement=formElement?.querySelector('#account-feedback')||document.getElementById('account-feedback');if(feedbackElement)feedbackElement.textContent=flash;else announce(flash);if(!state.user&&isPrivate(path())&&!(formElement?.id==='account-login'&&formElement.isConnected))render();}
    finally{submitting=false;if(submit?.isConnected)submit.disabled=false;}
  }
  async function finishLogin(purpose){
    await refresh({deferRender:true});
    if(!state.user)throw new Error(state.error||'Could not load your account. Please try again.');
    navigate(purpose==='platform'?'/platform':Organization.hasInvitation()?'/invitation':home());
  }
  document.addEventListener('submit',event=>{
    const f=event.target;if(!f.matches('.account-form,.member-update'))return;event.preventDefault();
    const data=Object.fromEntries(new FormData(f));
    void run(async()=>{
      if(pending)await pending;
      if(!state.csrfToken)throw new Error(state.error||'Refresh your security session before continuing.');
      if(f.id==='account-login'){
        if(!data.purpose&&!data.mobile&&!data.accountType)data.accountType=path().startsWith('/distributor')?'business':'customer';
        try{await api(data.mobile?'/auth/pin/login':'/auth/login','POST',data);}
        catch(error){if(error.code==='MFA_REQUIRED')requestLoginCode(f);throw error;}
        await finishLogin(data.purpose);
      }
      else if(f.id==='account-register'){const journey=new URLSearchParams(routeLocation.hash.split('?')[1]||'').get('journey');const result=await createPersonalAccount(data,journey==='distributor'?'distributor':'customer');if(result.pending)(result.emailSignup?MobileAuth.requestEmailConfirmation:MobileAuth.requestConfirmation)(f,result);else navigate(result.next);}
      else if(f.id==='account-password-code-request'){recoveryPurpose=data.accountType;const result=await api('/auth/password-reset/request','POST',data);passwordChallenge=result.challenge;flash=result.message;render();document.querySelector('[name=otp]')?.focus();}
      else if(f.id==='account-password-code-confirm'){if(data.password!==data.confirmPassword)throw new Error('The passwords do not match.');const result=await api('/auth/password-reset/confirm','POST',{challenge:passwordChallenge,otp:data.otp,password:data.password});passwordChallenge=null;f.reset();await refresh();flash=result.message;navigate(recoveryPurpose==='business'?'/distributor/login':'/customer/login');}
      else if(f.id==='account-admin-recover'){const result=await api('/auth/recover','POST',data);flash=result.message;f.reset();render();}
      else if(f.id==='account-recover'){data.accountType=data.accountType||'customer';const result=await api('/auth/recover','POST',data);flash=result.message;render();}
      else if(f.id==='account-reset'){const result=await api('/auth/reset-password','POST',{...data,token:resetToken});resetToken='';await refresh();flash=result.message;navigate('/customer/login');}
      else if(f.id==='account-company-create'){const location=CompanyLocation.values(f),workspacePlan=SiaCompanySetup.values(f),publicListing=workspacePlan.publicListing;delete workspacePlan.publicListing;const payload={operationKey:data.operationKey,name:data.name,email:data.email,phone:workspacePlan.emergencyContact,...location,city:data.city?.trim()||location.district,businessPreset:Workspace.selectedPreset(f),businessType:Workspace.selectedBusinessType(f),workspacePlan,publicListing};await api('/companies','POST',payload);await refresh();navigate('/distributor/dashboard');}
      else if(f.id==='account-profile'){const result=await api('/customer/profile','PATCH',data);await refresh();flash=result.message;locale=data.language;render();}
      else if(f.id==='account-company-profile'){data.published=f.elements.published.checked;const result=await api('/companies/current','PATCH',data);await refresh();flash=result.message;render();}
      else if(f.id==='account-member-add'){const result=await api('/companies/current/members','POST',data);await refresh();flash=result.message;render();}
      else if(f.matches('.member-update')){const result=await api(`/companies/current/members/${encodeURIComponent(f.dataset.membership)}`,'PATCH',data);await refresh();flash=result.message;render();}
    },f);
  });
  document.addEventListener('click',event=>{if(event.target.closest('#business-activation-prompt a[href^="#/"]'))document.getElementById('business-activation-prompt')?.close();});
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-password-code-restart]')){passwordChallenge=null;flash='';render();return;}
    const recoveryLink=event.target.closest('a[href^="#/recover"]');if(recoveryLink){recoveryPurpose=document.querySelector('#account-login [name=accountType]')?.value||(path().startsWith('/distributor')?'business':'customer');}
    const back=event.target.closest('[data-login-back]');if(back){flash='';const f=back.closest('form');f.querySelector('[data-login-verification]')?.remove();f.querySelectorAll('label').forEach(label=>label.hidden=false);f.querySelector('button[type=submit]').firstChild.textContent='Sign in';f.querySelector('#account-feedback').textContent='';const credential=f.elements.pin||f.elements.password;
      credential.setRangeText('',0,credential.value.length,'start');
      credential.dispatchEvent(new Event('input',{bubbles:true}));
      credential.focus();return;}
    const anchor=event.target.closest('a[href^="#/"]');
    if(anchor&&isDemo()){
      const targetPath=anchor.getAttribute('href').slice(1);const base=targetPath.split('?')[0];
      if(isPrivate(base)&&!targetPath.includes('demo=')){event.preventDefault();navigate(`${targetPath}${targetPath.includes('?')?'&':'?'}demo=1`);return;}
    }
    const target=event.target.closest('[data-account-action]');if(!target)return;
    void run(async()=>{switch(target.dataset.accountAction){
      case 'refresh':await refresh();break;
      case 'logout':case 'logout-all':{const administrator=path().startsWith('/admin/')||path().startsWith('/platform'),customer=!administrator&&!businessAccount();await api(target.dataset.accountAction==='logout'?'/auth/logout':'/auth/logout-all','POST',{});resources.clear();if(customer)MobileAuth.useMobile();else MobileAuth.useEmail();passwordChallenge=null;await refresh();flash='You have been signed out.';navigate(administrator?'/admin/login':'/customer/login');break;}
      case 'select-company':await selectCompany(target.dataset.company);break;
    }});
  });
  window.addEventListener('hashchange',()=>{captureReset();if(path()!=='/recover')passwordChallenge=null;if(window.Marketplace&&Marketplace.isPublic(path())||window.Experience&&Experience.isStorefront(path()))resources.clear();if(!isDemo()&&(authPaths.includes(path())||isPrivate(path()))&&Date.now()-lastSessionAt>30000)void refresh({preserveForm:document.querySelector('[data-admin-page-view]')?.dataset.adminPageView===path()});});
  window.addEventListener('focus',()=>{if(!isDemo()&&(isPrivate(path())||authPaths.includes(path()))&&Date.now()-lastSessionAt>15000)void refresh({preserveForm:true});});
  return {init:refresh,page,channel,homeRedirect,selectCompany,isDemo,navAllowed,navPreviewAllowed,person,api,refresh,resource,pagedRegion,loadResourcePage,loading,run,navigate,feedback,form,field,roleLabel,invalidate(){resources.clear();},
    finishLogin,
    get home(){return home();},get businessAccount(){return businessAccount();},registerCustomer:data=>registerFromModal(data,'customer'),registerDistributor:data=>registerFromModal(data,'distributor'),
    setMessage(message){flash=message;},get session(){return state;},get user(){return state.user;},get activeCompany(){return state.activeCompany;}};
})();
