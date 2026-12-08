/* Public navigation only. Authentication and record authorization remain in existing services. */
const PublicHeader = (() => {
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
  let controller;
  let mobile = false;
  let mobileView;
  let drawerOpenerSelector;
  let drawerRoute;
  let savedDrawer;
  let opener;
  let scrollFrame = 0;
  const restoredInert = new Map();
  const compact = () => matchMedia('(max-width: 999px)').matches;
  const focusable = root => [...root.querySelectorAll('a[href],button,select,summary,[data-ds-belt]')].filter(node => !node.disabled && node.getClientRects().length && !node.closest('[hidden]'));
  const definitions = [
    { id: 'explore', title: 'Explore Solar', symbol: 'sun' },
    { id: 'business', title: 'For Businesses', symbol: 'box', caption: 'BUSINESS OPPORTUNITIES', items: [
      ['/?section=platform', 'Business Platform', 'Explore the shared tools for running a solar business.', 'grid'],
      ['/distributor', 'Distributors', 'Discover the distributor workspace and opportunities.', 'box'],
      ['/distributor/login', 'Business Log In', 'Sign in and choose an authorized company workspace.', 'users'],
      ['/distributor/onboarding', 'Become a Partner', 'Start distributor company onboarding.', 'arrow', 'emphasis']
    ] },
    { id: 'learn', title: 'Learn', symbol: 'file', caption: 'A CLEARER NEXT STEP', items: [
      ['/?section=journey', 'How MY SOLAR Works', 'Follow the discovery, enquiry and installation journey.', 'sun'],
      ['/app-info', 'App & Offline Guide', 'Learn about web-app installation and offline limits.', 'help']
    ] }
  ];
  const isLanding = () => (routeLocation.hash.slice(1).split('?')[0] || '/') === '/';
  // The header defines the mark once. The landing preview, footer and discovery menu reuse it.
  const landingWordmark = `<defs><linearGradient id="lp-brand-gold" x2=".8" y2="1">
    <stop stop-color="#f7e5a5"/><stop offset=".65" stop-color="#ddba67"/><stop offset="1" stop-color="#b78544"/>
  </linearGradient><symbol id="lp-brand-mark" viewBox="0 0 2091 752">
    <rect x="177" y="159" width="473" height="457" rx="110" fill="#571c28"/>
    <path d="M318 373a100 100 0 0 1 195-33z" fill="url(#lp-brand-gold)"/>
    <path d="M420 196v48m-90-12 25 33m-79 25 36 19m-65 57h48m214-134-25 33m78 32-36 15"
      fill="none" stroke="#e9c875" stroke-width="18" stroke-linecap="round"/>
    <g fill="#fff8e6"><path fill-rule="evenodd" d="m204 472 113-100 206-35 100 94-12 14-98-88-125 126c-65-18-124-22-184-11zm24-14 151 1 105-106-166 24z"/>
    <rect x="478" y="403" width="26" height="26" rx="4"/><rect x="509" y="403" width="25" height="26" rx="4"/>
    <rect x="478" y="434" width="26" height="25" rx="4"/><rect x="509" y="434" width="25" height="25" rx="4"/></g>
    <path d="m269 460 101-91m-45 92 100-101m-156 59 168-15" fill="none" stroke="#fff8e6" stroke-width="4"/>
    <path d="M208 486c112-36 226 21 304 103-151-4-131-111-304-103zm260 39c30-62 114-43 155-94-16 79-52 125-118 140z" fill="url(#lp-brand-gold)"/>
    <path d="M353 499c67 21 107 48 137 74-65-24-85-49-137-74zm130 39c16-12 43-25 71-34-26 15-42 30-56 44z" fill="#fff0c4"/>
    <path fill="var(--lp-logo-word, #252627)" d="M713 249h45l50 80 50-80h45v178h-47v-99l-39 62h-19l-38-62v99h-47zm199 0h53l37 64 37-64h53l-66 109v69h-48v-69z"/>
    <path fill="var(--lp-logo-word, #571c28)" d="M1272 274l-28 32c-13-16-23-20-34-20-12 0-18 5-18 12 0 9 14 14 33 21 32 12 51 27 51 56 0 35-26 55-65 55-28 0-53-11-71-33l29-29c13 15 26 22 41 22 12 0 19-5 19-13 0-9-11-13-31-21-30-12-53-25-53-57 0-31 26-53 65-53 23 0 45 10 62 28zm213-25h47v136h69v42h-116zm119 178 69-178h41l67 178h-47l-41-122-41 122zm190-178h80c38 0 64 25 64 61 0 24-13 41-35 51l39 66h-51l-32-59h-19v59h-46zm46 39v42h27c16 0 24-8 24-21s-8-21-24-21z" fill-rule="evenodd"/>
    <path d="M1300 390c-37-61 2-143 76-144 52 0 92 43 92 92 0 67-60 106-119 86l-36 3c26-12 49-7 78-21 25-12 38-39 38-68 0-28-23-51-51-51-25 0-39 12-50 31-18 14-32 39-28 72z" fill="url(#lp-brand-gold)"/>
    <path d="M1311 409c3-55 43-81 106-87-9 53-41 91-96 91l-11 14h-7c13-27 37-51 66-69-24 11-42 30-58 51z" fill="#571c28"/>
    <path d="M732 498h155m878 0h156" stroke="#571c28" stroke-width="7" stroke-linecap="round"/>
    <g fill="var(--lp-logo-word, #252627)" font-family="Arial, sans-serif" text-anchor="middle">
      <text x="1326" y="525" font-weight="700" font-size="76" letter-spacing="37" textLength="780" lengthAdjust="spacing">SOLUTIONS</text>
      <text x="1321" y="597" font-size="42" letter-spacing="20" textLength="815" lengthAdjust="spacing">A BRIGHTER EVERYDAY</text>
    </g></symbol></defs>`;
  function logo(defineMark = false) {
    const label = 'MY Solar Solutions — A brighter everyday';
    if (isLanding() && defineMark) {
      return `<span class="ms-logo"><svg viewBox="0 0 190 44" role="img" aria-label="${label}" focusable="false">${landingWordmark}
        <g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="22" cy="22" r="18.4" stroke-width="1.5" stroke-dasharray="105 12" transform="rotate(100 22 22)"/>
          <path d="m11 27 7-10h14l-7 10zm6-5h12m-7-5-6 10m11-10-6 10m-2 1-2 4m-4 0h10" stroke-width="1.65"/>
          <path d="M18 14a5 5 0 0 1 9-2m-5-6v3m-8 0 2 2" stroke-width="1.5"/>
        </g><text x="49" y="28" fill="#fff" font-family="Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="2">MY SOLAR</text></svg></span>`;
    }
    const mark = isLanding()
      ? `<svg viewBox="0 0 2091 752" width="2091" height="752" role="img" aria-label="${label}" focusable="false">${defineMark ? landingWordmark : ''}<use href="#lp-brand-mark"/></svg>`
      : `<img src="/assets/my-solar-solutions-logo.png" width="2091" height="752" alt="${label}" decoding="async">`;
    return `<span class="ms-logo">${mark}<span class="ms-logo-gloss" aria-hidden="true"></span></span>`;
  }
  const startButton = () => `<button type="button" class="ph-start" data-ph-start aria-haspopup="dialog">Get Started ${icon('arrow')}</button>`;
  function workspaceLink(className = 'ph-login') {
    const permissions = Account.session.platformPermissions || [];
    const destination = permissions.includes('platform.companies.read') ? '/platform' : Account.home;
    return link(destination, 'My Workspace', className);
  }
  function operatorLinks() {
    if (Account.isDemo()) return '';
    const permissions = Account.session.platformPermissions || [];
    return [['platform.companies.read', '/platform', 'Platform administration'], ['catalogue.read', '/platform/catalogue', 'Catalogue administration']]
      .filter(([permission]) => permissions.includes(permission))
      .map(([, path, label]) => link(path, label, 'ph-operator-link')).join('');
  }
  const drawerControl = content => `<span data-ph-drawer-control>${content}</span>`;
  function roleLoginLinks() {
    const roles = [
      ['Customer', Journey.authPath('/customer/login'), 'home'],
      ['Business', '/distributor/login', 'box'],
      ['Admin', '/admin/login', 'lock']
    ];
    return roles.map(([name, path, glyph]) => drawerControl(link(path, icon(glyph) + name, 'ph-role-login'))).join('');
  }
  function loginOptions() {
    return `<nav class="ph-login-options" aria-labelledby="ph-login-title">
      <h2 id="ph-login-title">Log in</h2>
      ${roleLoginLinks()}
    </nav>`;
  }
  function desktopLogin() {
    const trigger = drawerControl(`<button type="button" class="ph-login" id="ph-trigger-login" data-ph-group="login" aria-controls="ph-panel-login" aria-expanded="false">Log In
      <svg class="ph-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>`);
    return `<div class="ph-group ph-login-group">${trigger}
      <nav class="ph-panel" id="ph-panel-login" aria-labelledby="ph-trigger-login" hidden>${roleLoginLinks()}</nav>
    </div>`;
  }
  function group({id, title, symbol, caption, items}) {
    const trigger = drawerControl(`<button type="button" class="ph-trigger" id="ph-trigger-${id}" aria-expanded="false" aria-controls="ph-panel-${id}" data-ph-group="${id}">
      <span class="ph-group-icon" aria-hidden="true">${icon(symbol)}</span><span class="ph-group-label">${title}</span>
      <svg class="ph-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
    </button>`);
    if (id === 'explore') return `<div class="ph-group ph-discovery-group">${trigger}${SolarDiscovery.markup(isLanding())}</div>`;
    return `<div class="ph-group">${trigger}<div class="ph-panel" id="ph-panel-${id}" aria-labelledby="ph-trigger-${id}" hidden><p class="ph-caption">${caption}</p>${items.map(([path, label, description, symbol, emphasis]) => link(path, `<span class="ph-item-icon">${icon(symbol)}</span><span><strong>${label}</strong><small>${description}</small></span>`, `ph-item ${emphasis ? 'ph-item-emphasis' : ''}`)).join('')}${id === 'business' ? operatorLinks() : ''}${id === 'learn' ? `<div class="ph-language"><span>Interface language</span>${languageSelect()}<small>Some content remains in English.</small></div>` : ''}</div></div>`;
  }
  function journey() {
    const customer = Account.user ? '/customer/home' : Journey.authPath('/register?journey=customer');
    const distributor = Account.user ? '/distributor/onboarding' : '/register?journey=distributor';
    return `<dialog class="ph-journey" id="ph-journey" aria-labelledby="ph-journey-title" aria-describedby="ph-journey-intro"><div class="ph-journey-top"><p class="ph-caption">YOUR NEXT CHAPTER</p><button type="button" class="ph-close" data-ph-dismiss aria-label="Close journey selector">${icon('close')}</button></div><h2 id="ph-journey-title">Where would you<br>like to begin?</h2><p id="ph-journey-intro">Choose your next step. You can explore the marketplace before creating an account.</p><div class="ph-choices">${link(customer, `<span class="ph-choice-icon">${icon('sun')}</span><span><strong>I want solar for my home or business</strong><small>${Account.user ? 'Open your customer workspace.' : 'Create a personal customer account.'}</small></span>${icon('arrow')}`, 'ph-choice').replace('<a ', '<a data-onboarding="customer" ')}${link(distributor, `<span class="ph-choice-icon">${icon('box')}</span><span><strong>I’m a solar distributor</strong><small>${Account.user ? 'Set up your distributor company.' : 'Create an account, then set up your company.'}</small><b>Distributor onboarding</b></span>${icon('arrow')}`, 'ph-choice ph-choice-business').replace('<a ', '<a data-onboarding="distributor" ')}</div><div class="ph-journey-bottom">${link('/search', 'Explore solar first', 'ph-secondary-link')}<button type="button" data-ph-dismiss class="ph-cancel">Cancel</button></div><p class="ph-journey-note">Installer or dealer? ${link('/distributor', 'Explore the shared business overview.')} Separate onboarding journeys are not yet available.</p></dialog>`;
  }
  function markup() {
    if((routeLocation.hash.slice(1)||'/').split('?')[0].startsWith('/admin/'))return `<header class="public-header ph-header"><div class="ph-inner">${link('/',logo(),'brand ph-brand')}${link('/','Back to website','ph-login')}</div></header>`;
    return `<header class="public-header ph-header"><div class="ph-inner">
      ${link('/', logo(true), 'brand ph-brand')}
      <div id="ph-navigation" class="ph-navigation">
        <div class="ph-mobile-top">
          <span id="ph-mobile-title"><span class="ph-title-prefix">Explore</span> MY Solar Solutions</span>
          <span data-ph-close-slot><button type="button" class="ph-close" data-ph-mobile-close aria-label="Close navigation">${icon('close')}</button></span>
        </div>
        ${Account.user ? '' : loginOptions()}
        <nav class="ph-nav" aria-label="Public navigation">${definitions.map(group).join('')}</nav>
        <div class="ph-actions">
          ${Account.user ? drawerControl(workspaceLink()) : desktopLogin()}${drawerControl(link('/admin/login', 'Admin Login', 'ph-login ph-admin-login'))}${drawerControl(startButton())}
        </div>
      </div>
      <span data-ph-access-slot>${Account.user ? workspaceLink('ph-compact-login') :
        '<button type="button" class="ph-compact-login" data-ph-logins aria-haspopup="dialog" aria-controls="ph-navigation" aria-expanded="false">Log In</button>'}</span>
      <span data-ph-open-slot><button type="button" class="ph-menu-toggle" aria-label="Open navigation" aria-controls="ph-navigation" aria-expanded="false" data-ph-mobile>${icon('menu')}<span>Menu</span></button></span>
    </div><button type="button" class="ph-scrim" data-ph-mobile-close aria-label="Close navigation" tabindex="-1" hidden></button></header>${journey()}${Onboarding.markup()}`;
  }

  function panels() { return [...document.querySelectorAll('.ph-panel')]; }
  function closeGroups() {
    panels().forEach(panel => { panel.hidden = true; });
    document.querySelectorAll('[data-ph-group]').forEach(button => button.setAttribute('aria-expanded', 'false'));
  }
  function toggleGroup(button, force) {
    const expanded = force ?? button.getAttribute('aria-expanded') !== 'true';
    closeGroups();
    button.setAttribute('aria-expanded', String(expanded));
    document.getElementById(button.getAttribute('aria-controls')).hidden = !expanded;
    if(expanded&&button.dataset.phGroup==='explore')SolarDiscovery.open();
  }
  function restoreBackground() {
    restoredInert.forEach((value, element) => { element.inert = value; });
    restoredInert.clear();
    document.body.classList.remove('ph-scroll-lock');
  }
  function settleMobile(header) {
    header.classList.toggle('ph-mobile-open', mobile);
    header.classList.remove('ph-mobile-leaving');
    header.querySelector('.ph-scrim').hidden = !mobile;
    header.querySelector('.ph-navigation').inert = false;
    if (!mobile) closeGroups();
  }
  function setMobile(open, focus = true, immediate = false, trigger) {
    const header = document.querySelector('.ph-header');
    if (!header || mobile === open || (open && !compact())) return;
    const panel = document.getElementById('ph-navigation');
    const wasVisible = header.classList.contains('ph-mobile-open');
    mobile = open;
    for (const button of header.querySelectorAll('[aria-controls="ph-navigation"]')) {
      button.setAttribute('aria-expanded', String(open));
    }
    header.classList.add('ph-mobile-open');
    header.classList.toggle('ph-mobile-leaving', !open);
    header.querySelector('.ph-scrim').hidden = false;
    panel.inert = !open;
    if (open) {
      drawerRoute = routeLocation.hash;
      drawerOpenerSelector = trigger?.hasAttribute('data-ph-logins') ? '[data-ph-logins]' : '[data-ph-mobile]';
      if (!wasVisible) closeGroups();
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-labelledby', 'ph-mobile-title');
      document.querySelectorAll('main, footer, .skip-link, .ph-brand, [data-ph-access-slot], [data-ph-open-slot]').forEach(element => {
        restoredInert.set(element, element.inert);
        element.inert = true;
      });
      document.body.classList.add('ph-scroll-lock');
      if (focus) panel.querySelector('[data-ph-mobile-close]').focus({preventScroll:true});
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
      panel.removeAttribute('aria-labelledby');
      restoreBackground();
      if (focus) header.querySelector(drawerOpenerSelector)?.focus({preventScroll:true});
      drawerOpenerSelector = undefined;
    }
    if (mobileView && !immediate && compact() && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      mobileView.play(open, !wasVisible, () => settleMobile(header));
    } else {
      mobileView?.reset();
      settleMobile(header);
    }
  }
  function openLogins(button) {
    setMobile(true, false, false, button);
    const panel = document.getElementById('ph-navigation');
    panel.scrollTop = 0;
    panel.querySelector('.ph-role-login')?.focus({preventScroll:true});
  }
  function closeJourney() {
    const dialog = document.getElementById('ph-journey');
    if (dialog?.open) dialog.close();
    document.body.classList.remove('ph-journey-lock');
  }
  function startJourney(button) {
    opener = button;
    if (mobile) setMobile(false, false, true);
    closeGroups();
    document.body.classList.add('ph-journey-lock');
    document.getElementById('ph-journey').showModal();
  }
  function controlKey(control) {
    return control.id || control.getAttribute('href') || control.getAttribute('aria-controls') ||
      control.getAttribute('aria-label') || control.textContent.trim();
  }
  function rememberDrawer() {
    const panel = document.getElementById('ph-navigation');
    if (!mobile || !panel || !compact() || drawerRoute !== routeLocation.hash) return;
    const active = document.activeElement;
    return {
      route: drawerRoute,
      openerSelector: drawerOpenerSelector,
      group: panel.querySelector('[data-ph-group][aria-expanded="true"]')?.id,
      focusKey: panel.contains(active) ? controlKey(active) : undefined,
      supportExpanded: panel.querySelector('.ds-support').open,
      scrollTop: panel.scrollTop,
      navScrollTop: panel.querySelector('.ph-nav').scrollTop
    };
  }
  function restoreDrawer(header, state) {
    const panel = header.querySelector('#ph-navigation');
    if (!state || !panel || !compact() || state.route !== routeLocation.hash) return;
    setMobile(true, false, true, header.querySelector(state.openerSelector));
    const group = state.group && document.getElementById(state.group);
    if (group) toggleGroup(group, true);
    panel.querySelector('.ds-support').open = state.supportExpanded;
    const target = focusable(panel).find(control => controlKey(control) === state.focusKey);
    (target || panel.querySelector('[data-ph-mobile-close]')).focus({preventScroll:true});
    panel.scrollTop = state.scrollTop;
    panel.querySelector('.ph-nav').scrollTop = state.navScrollTop;
  }
  function cleanup() {
    // A session or data refresh can rebuild this page while the user is navigating.
    if (mobile) savedDrawer = rememberDrawer();
    if (savedDrawer?.route !== routeLocation.hash) savedDrawer = undefined;
    SolarDiscovery.cleanup();
    Onboarding.cleanup();
    controller?.abort();
    controller = null;
    mobileView?.destroy();
    mobileView = undefined;
    cancelAnimationFrame(scrollFrame);
    scrollFrame = 0;
    closeJourney();
    restoreBackground();
    mobile = false;
    drawerOpenerSelector = undefined;
  }
  function mount() {
    if (controller) cleanup();
    const drawer = savedDrawer;
    savedDrawer = undefined;
    const header = document.querySelector('.ph-header');
    if (!header) return;
    controller = new AbortController();
    const { signal } = controller;
    const dialog = document.getElementById('ph-journey');
    if(!dialog)return;
    const smallScreen = matchMedia('(max-width: 999px)');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let pendingView;
    function prepareHeaderControls() {
      if (mobileView || pendingView || (!smallScreen.matches && !header.querySelector('.ph-login-group'))) return;
      if (window.mountSolarPublicMobileMenu) {
        mobileView = window.mountSolarPublicMobileMenu(header, setMobile, {toggleGroup, startJourney, openLogins});
      } else if (location.protocol !== 'file:') {
        pendingView = loadWorkspaceScreens().then(({mountPublicMobileMenu}) => {
          if (!signal.aborted) mobileView = mountPublicMobileMenu(header, setMobile, {toggleGroup, startJourney, openLogins});
        }).catch(() => {}).finally(() => { pendingView = undefined; });
      }
    }
    prepareHeaderControls();
    smallScreen.addEventListener('change', () => {
      if (mobile) setMobile(false, false, true);
      else if (header.classList.contains('ph-mobile-leaving')) {
        mobileView?.reset();
        settleMobile(header);
      }
      mobileView?.destroy();
      mobileView = undefined;
      closeGroups();
      prepareHeaderControls();
    }, {signal});
    reducedMotion.addEventListener('change', () => {
      if (reducedMotion.matches && header.classList.contains('ph-mobile-open')) {
        mobileView?.reset();
        settleMobile(header);
      }
    }, {signal});
    Onboarding.mount({chooseAudience:()=>{document.body.classList.add('ph-journey-lock');dialog.showModal();}});
    SolarDiscovery.mount();
    restoreDrawer(header, drawer);
    document.addEventListener('click', event => {
      const choice=event.target.closest('[data-onboarding]');
      if(choice&&(!Account.user||choice.dataset.onboarding==='distributor')){event.preventDefault();closeJourney();Onboarding.open(choice.dataset.onboarding,opener);return;}
      if (event.target.closest('[data-ph-enhanced]')) return;
      const logins = event.target.closest('[data-ph-logins]');
      if (logins) { openLogins(logins); return; }
      const trigger = event.target.closest('[data-ph-group]');
      if (trigger) { toggleGroup(trigger); return; }
      if (event.target.closest('[data-ph-mobile]')) { setMobile(!mobile); return; }
      if (event.target.closest('[data-ph-mobile-close]')) { setMobile(false); return; }
      const start = event.target.closest('[data-ph-start]');
      if (start) { startJourney(start); return; }
      if (event.target.closest('[data-ph-dismiss]')) { closeJourney(); return; }
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeJourney();
      }
      if (event.target.closest('.ph-header a,.ph-journey a')) {
        closeGroups();
        if (mobile) setMobile(false, false, true);
        closeJourney();
      } else if (!event.target.closest('.ph-group')) closeGroups();
    }, { signal });
    document.addEventListener('keydown', event => {
      if (dialog.open) {
        if (event.key === 'Escape') { event.preventDefault(); closeJourney(); }
        return; // Native modal supplies focus containment.
      }
      if (event.target.matches('select,input,textarea') && !['Escape', 'Tab'].includes(event.key)) return;
      const trigger = event.target.closest('[data-ph-group]');
      const panel = event.target.closest('.ph-panel');
      if (event.key === 'Escape') {
        const expanded = header.querySelector('[data-ph-group][aria-expanded="true"]');
        if (expanded) { event.preventDefault(); closeGroups(); expanded.focus(); }
        else if (mobile) { event.preventDefault(); setMobile(false); }
        return;
      }
      if (trigger && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        toggleGroup(trigger, true);
        const links = focusable(document.getElementById(trigger.getAttribute('aria-controls')));
        (event.key === 'ArrowUp' ? links.at(-1) : links[0])?.focus();
      } else if (panel && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const links = focusable(panel), index = links.indexOf(event.target);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
        links[next]?.focus();
      } else if (trigger && !mobile && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        const triggers = [...header.querySelectorAll('[data-ph-group]')], index = triggers.indexOf(trigger);
        closeGroups();
        triggers[(index + (event.key === 'ArrowRight' ? 1 : -1) + triggers.length) % triggers.length].focus();
      }
      if (event.key === 'Tab' && mobile) {
        const links = focusable(document.getElementById('ph-navigation'));
        if (event.shiftKey && event.target === links[0]) { event.preventDefault(); links.at(-1)?.focus(); }
        else if (!event.shiftKey && event.target === links.at(-1)) { event.preventDefault(); links[0]?.focus(); }
      }
    }, { signal });
    document.addEventListener('focusin', event => {
      if (!header.contains(event.target) ||
          (header.querySelector('#ph-trigger-login[aria-expanded="true"]') && !event.target.closest('.ph-login-group'))) closeGroups();
    }, { signal });
    dialog.addEventListener('close', () => {
      document.body.classList.remove('ph-journey-lock');
      if(Onboarding.isOpen())return;
      if (opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
      else header.querySelector('[data-ph-mobile]')?.focus({ preventScroll: true });
    }, { signal });
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = requestAnimationFrame(() => { header.classList.toggle('ph-scrolled', scrollY > 16); scrollFrame = 0; });
    };
    window.addEventListener('scroll', onScroll, { passive: true, signal });
    header.classList.toggle('ph-scrolled', scrollY > 16);
  }
  return { markup, logo, mount, cleanup };
})();
