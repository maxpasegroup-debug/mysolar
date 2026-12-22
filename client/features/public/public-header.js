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
  const focusable = root => [...root.querySelectorAll('a[href],button,select,summary,[data-ds-belt]')].filter(node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length && !node.closest('[hidden]'));
  const isLanding = () => (routeLocation.hash.slice(1).split('?')[0] || '/') === '/';
  function logo({reverse=false}={}) {
    const mark=reverse
      ? '<svg class="site-mark" viewBox="-12 -12 387 244" fill="currentColor" aria-hidden="true"><use href="/assets/my-solar-reverse.svg#solar-m"></use></svg>'
      : '<img class="site-mark" src="/assets/my-solar-mark.svg" width="387" height="244" alt="" decoding="async">';
    return `<span class="ms-logo${reverse?' ms-logo-reverse':''}" dir="ltr" translate="no" role="img" aria-label="MY SOLAR SOLUTIONS">
      ${mark}<span class="ms-logo-copy"><span>MY SOLAR</span><span>SOLUTIONS</span></span>
    </span>`;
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
    return `<div class="ph-group ph-login-group"><div data-ph-login-slot><div>${trigger}
      <nav class="ph-panel" id="ph-panel-login" aria-labelledby="ph-trigger-login" hidden>${roleLoginLinks()}</nav></div></div>
    </div>`;
  }
  function journey() {
    const customer = Account.user ? '/customer/home' : Journey.authPath('/register?journey=customer');
    const distributor = Account.user ? '/distributor/onboarding' : '/register?journey=distributor';
    const choice = (path, role, glyph, title, description) => drawerControl(
      link(path, `<span class="ph-choice-icon">${icon(glyph)}</span><span><strong>${title}</strong><small>${description}</small></span>${icon('arrow')}`, 'ph-choice')
        .replace('<a ', `<a data-onboarding="${role}" `)
    );
    return `<dialog class="ph-journey" id="ph-journey" aria-labelledby="ph-journey-title" aria-describedby="ph-journey-intro">
      <div class="ph-journey-top">${logo()}
        ${drawerControl(`<button type="button" class="ph-close" data-ph-dismiss aria-label="Close drawer">${icon('close')}</button>`)}</div>
      <h2 id="ph-journey-title">Where would you like to begin?</h2>
      <p id="ph-journey-intro">Choose how you’ll use MY SOLAR.</p>
      <div class="ph-choices">
        ${choice(customer, 'customer', 'sun', 'Find solar for my property', Account.user ? 'Open your customer workspace.' : 'Create a customer account for your home or business.')}
        ${choice(distributor, 'distributor', 'box', 'Set up my solar business', Account.user ? 'Open distributor onboarding.' : 'Register your company as a solar distributor.')}
      </div>
      <div class="ph-journey-bottom">${drawerControl(link('/search', 'Explore solar first', 'ph-secondary-link'))}
        ${drawerControl('<button type="button" data-ph-dismiss class="ph-cancel">Cancel</button>')}</div>
      <p class="ph-journey-note">Installer or dealer? ${link('/distributor', 'Explore the shared business overview.')} Separate onboarding journeys are not yet available.</p>
    </dialog>`;
  }
  function markup() {
    if((routeLocation.hash.slice(1)||'/').split('?')[0].startsWith('/admin/'))return `<header class="public-header ph-header"><div class="ph-inner">${link('/',logo(),'brand ph-brand')}${link('/','Back to website','ph-login')}</div></header>`;
    return `<header class="public-header ph-header"><div class="ph-inner">
      ${link('/', logo(), 'brand ph-brand')}
      <div id="ph-navigation" class="ph-navigation">
        <div class="ph-mobile-top">
          <span id="ph-mobile-title">${logo()}</span>
          <span data-ph-close-slot><button type="button" class="ph-close" data-ph-mobile-close aria-label="Close navigation">${icon('close')}</button></span>
        </div>
        ${Account.user ? '' : loginOptions()}
        <div class="ph-utilities">
          ${operatorLinks()}
          ${isLanding() ? '' : `<div class="ph-language" data-ph-language-slot title="Some content remains in English.">${languageSelect()}</div>`}
        </div>
        <div class="ph-actions">
          ${Account.user ? drawerControl(workspaceLink()) : desktopLogin()}${drawerControl(startButton())}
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
      focusKey: panel.contains(active) ? controlKey(active) : undefined,
      scrollTop: panel.scrollTop
    };
  }
  function restoreDrawer(header, state) {
    const panel = header.querySelector('#ph-navigation');
    if (!state || !panel || !compact() || state.route !== routeLocation.hash) return;
    setMobile(true, false, true, header.querySelector(state.openerSelector));
    const target = focusable(panel).find(control => controlKey(control) === state.focusKey);
    (target || panel.querySelector('[data-ph-mobile-close]')).focus({preventScroll:true});
    panel.scrollTop = state.scrollTop;
  }
  function cleanup() {
    // A session or data refresh can rebuild this page while the user is navigating.
    if (mobile) savedDrawer = rememberDrawer();
    if (savedDrawer?.route !== routeLocation.hash) savedDrawer = undefined;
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
      if (mobileView || pendingView || !header.querySelector('#ph-navigation')) return;
      if (window.mountSolarPublicMobileMenu) {
        mobileView = window.mountSolarPublicMobileMenu(header, setMobile, {toggleGroup, startJourney, openLogins, closeJourney});
      } else if (location.protocol !== 'file:') {
        pendingView = loadWorkspaceScreens().then(({mountPublicMobileMenu}) => {
          if (!signal.aborted) mobileView = mountPublicMobileMenu(header, setMobile, {toggleGroup, startJourney, openLogins, closeJourney});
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
