/* Public marketing experience. */
const Landing = (() => {
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
  let controller;
  const arrow = () => icon('arrow');
  const cta = (path, label, kind = '') => link(path, `${label}${arrow()}`, `lp-button ${kind}`);
  const categories = [
    { name: 'Solar panels', key: 'panels', label: 'CAPTURE THE POSSIBILITY', title: 'It starts with sunlight.', text: 'Explore published panel specifications. Compare the manufacturer, model, capacity and warranty information that has actually been supplied.', search: 'solar', image: '/assets/product-families/monocrystalline-solar-panel.webp' },
    { name: 'Inverters', key: 'inverters', label: 'MAKE ENERGY WORK', title: 'The connection that matters.', text: 'Understand inverter options and compare published specifications. Ask your distributor to confirm compatibility with your proposed system.', search: 'inverter', image: '/assets/product-families/hybrid-solar-inverter.webp' },
    { name: 'Batteries', key: 'batteries', label: 'EXPLORE ENERGY STORAGE', title: 'Think beyond the daylight.', text: 'Discover storage options where published. Capacity, compatibility, warranty and installation requirements should be confirmed with the supplier.', search: 'battery', image: '/assets/product-families/12-v-deep-cycle-agm-battery.webp' },
    { name: 'Mounting systems', key: 'mounting', label: 'BUILD ON THE RIGHT FOUNDATION', title: 'Every roof is different.', text: 'Explore mounting equipment where listed. A qualified installer should assess the site and confirm the structure and installation requirements.', search: 'mounting', image: '/assets/product-families/aluminium-module-mounting-rail.webp' },
    { name: 'Solar equipment', key: 'equipment', label: 'THE DETAILS THAT CONNECT IT ALL', title: 'Complete the bigger picture.', text: 'Browse published energy equipment and accessories. Confirm the scope, specifications and inclusions before requesting a quotation.', search: 'equipment', image: '/assets/product-families/black-solar-dc-cable.webp' },
    { name: 'Service providers', key: 'services', label: 'PEOPLE BEHIND THE PROGRESS', title: 'Find your next conversation.', text: 'Explore published distributor profiles and their declared service areas. Discuss your requirements directly; a listing is not an independent certification.', path: '/vendors', image: '/assets/customer-rooftop-installer.jpg' }
  ];
  const featuredCategory = categories[1];
  function header() { return PublicHeader.markup(); }

  function footer() {
    const groups = [
      ['Explore solar', 'Explore solar footer', [
        ['/search', 'Products & equipment'], ['/vendors', 'Find a distributor'], ['/customer', 'For customers']
      ]],
      ['For businesses', 'For business footer', [
        ['/distributor', 'Discover the platform'], ['/distributor/onboarding', 'Set up your company'], ['/distributor/login', 'Business sign in']
      ]],
      ['Your next step', 'Your account footer', [
        ['/register', 'Create an account'], ['/customer/login', 'Customer sign in'], ['/admin/login', 'Admin Login'],
        ['/customer/sia', 'Meet Ummukulsu'], ['/app-info', 'App & offline information']
      ]]
    ];
    return `<footer class="lp-footer">
      <div class="lp-footer-shell">
        <div class="lp-footer-grid" data-lp-reveal>
          <div class="lp-footer-brand">
            ${link('/', brand(), 'brand')}
            <p class="lp-footer-statement">One connected solar ecosystem.</p>
            <p class="lp-footer-description">A shared platform for the people choosing solar and the businesses making it happen.</p>
          </div>
          <div class="lp-footer-directory">
            ${groups.map(([heading, label, items]) => `<nav aria-label="${label}">
              <h2>${heading}</h2>
              <ul>${items.map(([path, name]) => `<li>${link(path, name)}</li>`).join('')}</ul>
            </nav>`).join('')}
          </div>
        </div>
        <div class="lp-footer-bottom" data-lp-reveal>
          <div class="lp-footer-credit"><span>© ${new Date().getFullYear()} MY SOLAR</span><span>Technology by AIRA Labs</span></div>
          <nav class="lp-footer-resources" aria-label="Footer resources">
            <a href="/solar-basics">Learn solar</a><a href="/privacy">Privacy notice</a><a href="/terms">Terms</a><a href="/support">Support</a>
            <a href="/legal">Legal & privacy</a><a href="/catalogue">Public catalogue</a>
          </nav>
          <a class="lp-footer-top" href="#/?section=top" data-lp-scroll="top">Back to top <span aria-hidden="true">↑</span></a>
        </div>
      </div>
    </footer>`;
  }

  const journeySteps = [
    ['Discover', 'Explore solar products and learn what to ask.'],
    ['Find your people', 'Browse distributors and their declared service areas.'],
    ['Ask & compare', 'Send enquiries and compare the quotations you receive.'],
    ['Move forward', 'Choose your vendor and follow recorded order and installation updates.']
  ];

  const audiences = [
    {key:'customers', name:'Customers', label:'01 / FOR CUSTOMERS', headline:['A new outlook','starts at home.'],
      description:'Explore products, connect with distributors and compare quotations.', action:'Start your solar journey',
      href:'#/customer', image:'/assets/solar-customer-rooftop.webp'},
    {key:'installers', name:'Installers & EPCs', label:'02 / FOR INSTALLERS & EPCs', headline:['Good work.','Better connected.'],
      description:'Bring projects, field tasks and installation milestones into one workspace.', action:'Explore the business platform',
      href:'#/distributor', image:'/assets/solar-installer-toolkit.webp'},
    {key:'dealers', name:'Dealers', label:'03 / FOR DEALERS', headline:['Make room','for growth.'],
      description:'Connect your offers, enquiries and customer conversations.', action:'Set up your business',
      href:'#/distributor/onboarding', image:'/assets/solar-dealer-showroom.webp'},
    {key:'distributors', name:'Distributors', label:'04 / FOR DISTRIBUTORS', headline:['See the whole','business.'],
      description:'Keep your team, stock and operations moving together.', action:'Find your workspace',
      href:'#/distributor', image:'/assets/solar-distributor-stock.webp'}
  ];
  function categoryContent(c) {
    return `<figure class="lp-category-art">
      <div><img src="${c.image}" alt="" loading="lazy" decoding="async"></div>
    </figure>
    <div class="lp-category-copy">
      <p class="lp-kicker">${c.label}</p><h3>${c.title}</h3><p>${c.text}</p>
      ${cta(c.path || '/search?search=' + encodeURIComponent(c.search), c.path ? 'Explore distributors' : 'Explore ' + c.name.toLowerCase(), 'lp-category-action')}
    </div>`;
  }

  function discoverySection() {
    return `<section class="lp-discovery lp-section" id="lp-discovery" aria-labelledby="lp-discovery-title">
      <div class="lp-wrap">
        <div class="lp-category-explorer">
          <div class="lp-discovery-entry" data-lp-reveal>
            <div>
              <p class="lp-kicker">THE BUILDING BLOCKS OF BETTER ENERGY</p>
              <h2 id="lp-discovery-title">A world of solar.<br><em>A clearer starting point.</em></h2>
            </div>
            <div class="lp-discovery-search">
              <form id="lp-catalogue-search" role="search" aria-label="Search solar products" action="/search" method="get">
                <div class="lp-search-controls">
                  <input type="search" name="search" aria-label="Search solar products" placeholder="Search solar products" enterkeyhint="search" maxlength="100">
                  <button type="submit" aria-label="Search catalogue">${icon('search')}</button>
                </div>
              </form>
              <span data-lp-browse-link>${link('/search', 'Browse all products ' + arrow(), 'lp-browse-link')}</span>
            </div>
          </div>
          <div data-lp-deck-host data-lp-reveal><div class="lp-category-tabs" role="tablist" aria-label="Explore energy categories">
            ${categories.map(c => `<button type="button" id="lp-category-${c.key}" role="tab" aria-selected="${c === featuredCategory}" aria-controls="lp-category-panel" tabindex="${c === featuredCategory ? 0 : -1}" data-lp-category="${c.key}"><img src="${c.image}" alt="" loading="lazy" decoding="async"><span>${c.name}</span></button>`).join('')}
          </div>
          <div id="lp-category-panel" class="lp-category-panel" role="tabpanel" aria-labelledby="lp-category-${featuredCategory.key}" tabindex="0">${categoryContent(featuredCategory)}</div></div>
        </div>
      </div>
      ${SolarDiscovery.markup()}
    </section>`;
  }

  function businessSection() {
    const capabilities = [
      ['users', 'Leads, enquiries &amp; quotations'], ['box', 'Inventory &amp; purchasing'],
      ['tool', 'Projects, field work &amp; service'], ['wallet', 'Invoices &amp; recorded collections']
    ];
    return `<section class="lp-platform lp-section" id="lp-platform" aria-labelledby="lp-platform-title">
      <div class="lp-business-spread">
        <div class="lp-business-masthead">
          <p class="lp-kicker">THE BUSINESS BEHIND THE BRIGHTER FUTURE</p>
          <div data-lp-business-link>${cta('/distributor', 'Explore the business platform', 'lp-business-action')}</div>
        </div>
        <div class="lp-platform-copy" data-lp-reveal>
          <h2 id="lp-platform-title">Less scattered.<br>More c<span class="lp-sun-letter">o</span>nnected.</h2>
          <p class="lp-business-summary">Your customers, your team, your next move. Bring the everyday work of a solar business into one shared operating system.</p>
        </div>
        <div class="lp-business-details">
          <div class="lp-business-scope">
            <ul class="lp-capabilities">${capabilities.map(([symbol, label]) => `<li><span class="lp-capability-icon">${icon(symbol)}</span><span>${label}</span></li>`).join('')}</ul>
            <small>Access depends on your role, company setup and enabled features.</small>
          </div>
          <article class="lp-storefront" aria-labelledby="lp-storefront-title">
            <div class="lp-storefront-art"><img src="/assets/solar-site-planning.webp" width="1200" height="800" loading="lazy" decoding="async"
              alt="A solar installer and business owner review a site plan beside a rooftop solar array."></div>
            <div class="lp-storefront-copy" data-lp-reveal>
              <p class="lp-kicker">YOUR COMPANY. YOUR IDENTITY.</p>
              <h3 id="lp-storefront-title">A shared platform. A storefront that feels like your business.</h3>
              <div data-lp-business-link>${link('/distributor/onboarding', 'Start with your company ' + arrow(), 'lp-storefront-link')}</div>
            </div>
          </article>
        </div>
      </div>
    </section>`;
  }

  function page() {
    return `<div class="lp-page" id="lp-top">
      <div class="lp-opening"><section class="lp-landscape" aria-labelledby="lp-hero-title">
        <div class="lp-hero-scene">
          <img class="lp-hero-art" src="/assets/solar-coast-sketch.webp" width="1672" height="941" alt="Ink sketch of a coastal lane lined with blue rooftop solar panels." fetchpriority="high" decoding="async">
          <div class="lp-panel-link-slot"></div>
        </div>
        <div class="lp-hero-content">
          <p class="lp-hero-brand">MY SOLAR</p>
          <h1 id="lp-hero-title" lang="en" dir="ltr"><span><span class="lp-hero-line">Powering</span></span> <span><span class="lp-hero-line"><em>every</em> possibility.</span></span> <span><span class="lp-hero-line">Together.</span></span></h1>
          <p class="lp-hero-description">A shared platform for the people choosing solar and the businesses making it happen.</p>
          <a class="lp-button lp-hero-action" href="#/?section=discovery" data-lp-scroll="discovery">Explore solar ${arrow()}</a>
        </div>
      </section>
      <div class="lp-feature-track">
      <section class="lp-values lp-section" aria-labelledby="lp-values-title">
        <div class="lp-values-inner">
          <div class="lp-feature-intro" data-lp-reveal>
            <div><h2 id="lp-values-title">Built for real decisions.<br><em>And everyday people.</em></h2>
            <p>No shortcuts to trust. Just clearer information, connected work and people in control.</p></div>
          </div>
          <div class="lp-feature-layout">
            <div class="lp-value-grid">
              <div class="lp-cable-layer" aria-hidden="true"></div>
              ${[
                ['file', 'Know what’s included.', 'Compare supplied specifications and quotation terms. Ask for the information that’s missing.', 'discovery'],
                ['users', 'Keep your people connected.', 'A shared workspace for the owner, the sales team and the people doing the work.', 'platform'],
                ['check', 'Stay in control.', 'Permission-aware access and explicit human approval for supported Ummukulsu actions.', 'sia']
              ].map(([symbol, title, text, section], index) => `<a href="#/?section=${section}" data-lp-scroll="${section}" class="lp-feature" data-feature="${index}">
                <span class="lp-feature-icon">${icon(symbol)}</span><h3>${title}</h3><p>${text}</p>${arrow()}</a>`).join('')}
            </div>
            <aside class="lp-feature-aside"><p>CONFIDENCE COMES FROM CLARITY</p></aside>
          </div>
        </div>
      </section></div></div>
      ${businessSection()}
      ${discoverySection()}
      <div class="lp-intro-strip" data-lp-reveal><div class="lp-wrap"><span>CHOOSE SOLAR. BUILD POSSIBILITIES.</span><p>For homes. For businesses. <strong>For a brighter everyday.</strong></p>${icon('sun')}</div></div>
      <section class="lp-section lp-audiences" id="lp-audiences" aria-labelledby="lp-audiences-title">
        <div class="lp-section-heading" data-lp-reveal><div><p class="lp-kicker">YOUR PLACE IN THE BIGGER PICTURE</p><h2 id="lp-audiences-title">Different journeys.<br><em>One solar ecosystem.</em></h2></div><p>Whether you’re choosing solar or building a business around it, there’s a place for you here.</p></div>
        <div data-lp-role-host data-lp-reveal><div class="lp-role-directory">${audiences.map(role => `
          <a href="${role.href}" data-role="${role.key}"><img src="${role.image}" width="132" height="100" alt="" loading="lazy">
            <span>${role.label}</span><h3>${role.headline.join(' ')}</h3><p>${role.description}</p>
            <strong>${role.action} ${arrow()}</strong></a>`).join('')}</div></div>
      </section>
      <section class="lp-section lp-journey" id="lp-journey" aria-labelledby="lp-journey-title">
        <div class="lp-journey-heading" data-lp-reveal>
          <div><p class="lp-kicker">A LITTLE CLARITY. AT EVERY STEP.</p><h2 id="lp-journey-title">Big possibilities.<br><em>Simple next steps.</em></h2></div>
          <p>You bring the questions. MY SOLAR helps you find the next conversation.</p>
        </div>
        <div data-lp-road-host><ol class="lp-steps">${journeySteps.map(([title,text],i) => `<li><span class="lp-step-number">0${i+1}</span><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol></div>
        <div class="lp-journey-action" data-lp-business-link>${cta('/vendors', 'Find a distributor', 'lp-road-link')}</div>
      </section>
      <section class="lp-finale"><div class="lp-wrap" data-lp-reveal><p class="lp-kicker">YOUR NEXT CHAPTER STARTS HERE</p><h2>Let’s make room<br>for <em>what’s possible.</em></h2><p>A solar decision. A growing business. A brighter everyday.</p><div class="lp-inline-actions">${cta('/search', 'Explore solar solutions', 'lp-button-gold')}${cta('/distributor', 'Grow with MY SOLAR', 'lp-button-glass')}</div></div></section>
    </div>`;
  }

  function cleanup() {
    SolarDiscovery.cleanup();
    controller?.abort();
    controller = null;
  }

  function scrollToSection(id) {
    const section = document.getElementById('lp-' + id);
    if (!controller || !section?.closest('.lp-page')) return false;
    section.tabIndex = -1;
    section.focus({preventScroll:true});
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({behavior:reduced ? 'instant' : 'smooth', block:'start'});
    return true;
  }

  function mount() {
    cleanup();
    const page = document.querySelector('.lp-page');
    if (!page) return;
    SolarDiscovery.mount();
    controller = new AbortController();
    const { signal } = controller;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const footerArt = document.querySelector('.lp-footer-brand');
    if (footerArt) {
      let frame = 0;
      function updateFooterArt() {
        frame = 0;
        const {top,height} = footerArt.getBoundingClientRect();
        const progress = Math.max(0,Math.min(1,(innerHeight-top)/(innerHeight+height)));
        footerArt.style.setProperty('--footer-art-offset', motion.matches ? '0px' : ((progress*2-1)*height*.135).toFixed(1)+'px');
      }
      function scheduleFooterArt() {
        if (!frame) frame = requestAnimationFrame(updateFooterArt);
      }
      window.addEventListener('scroll',scheduleFooterArt,{passive:true,capture:true,signal});
      window.addEventListener('resize',scheduleFooterArt,{signal});
      motion.addEventListener('change',scheduleFooterArt,{signal});
      signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
      updateFooterArt();
    }
    const grid = page.querySelector('.lp-value-grid');
    const cards = [...grid.querySelectorAll('.lp-feature')];
    let selected = 0;
    function activateFeature(index) {
      selected = index;
      cards.forEach((card, i) => card.toggleAttribute('data-current', i === selected));
    }
    cards.forEach((card, index) => {
      card.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch' && index !== selected) activateFeature(index);
      }, {signal});
      card.addEventListener('focus', () => activateFeature(index), {signal});
    });
    activateFeature(0);
    const search = page.querySelector('#lp-catalogue-search');
    search.addEventListener('submit', event => {
      event.preventDefault();
      const term = search.elements.search.value.trim();
      Account.navigate(term ? '/search?' + new URLSearchParams({search:term}) : '/search');
    }, {signal});
    if (location.protocol !== 'file:') {
      const controls = window.loadSolarLandingSearch ? window.loadSolarLandingSearch() : loadWorkspaceScreens();
      controls.then(({mountLandingSearch, mountLandingFeatures}) => {
        if (signal.aborted || !search.isConnected) return;
        const unmount = mountLandingSearch(search, categories);
        const unmountFeatures = mountLandingFeatures(page, SolarDiscovery, audiences, journeySteps);
        signal.addEventListener('abort', unmountFeatures, {once:true});
        if (unmount) signal.addEventListener('abort', unmount, {once:true});
      }).catch(() => {}); // The native search form also works while scripts are unavailable.
    }
    let effects, introPlayed = false;
    const stopEffects = () => {
      effects?.revert();
      effects = undefined;
      activateFeature(selected);
    };
    async function updateMotion() {
      if (motion.matches) { stopEffects(); return; }
      if (location.protocol === 'file:' || !window.IntersectionObserver || !window.ResizeObserver) return;
      try {
        const {mountLandingMotion} = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ '/dist/ui/landing-motion.js');
        if (!signal.aborted && !motion.matches && !effects && page.isConnected) {
          effects = mountLandingMotion(page, !introPlayed);
          introPlayed = true;
        }
      } catch (error) {
        if (!signal.aborted) console.warn('Landing animation could not load.', error);
      }
    }
    signal.addEventListener('abort', stopEffects, {once:true});
    motion.addEventListener('change', updateMotion, {signal});
    void updateMotion();
    function selectCategory(button) {
      if (button.getAttribute('aria-selected') === 'true') return;
      for (const tab of button.parentElement.querySelectorAll('[role=tab]')) {
        const active = tab === button;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
      }
      const panel = page.querySelector('#lp-category-panel');
      const category = categories.find(c => c.key === button.dataset.lpCategory);
      panel.innerHTML = categoryContent(category);
      panel.setAttribute('aria-labelledby', button.id);
      effects?.showPanel(panel);
    }
    document.addEventListener('click', event => {
      const anchor = event.target.closest('a[href^="#/?section="]');
      if (anchor && (anchor.dataset.lpScroll || anchor.hash === routeLocation.hash) &&
          !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        document.querySelector('.lp-menu')?.removeAttribute('open');
        scrollToSection(anchor.dataset.lpScroll || new URLSearchParams(anchor.hash.split('?')[1]).get('section'));
      }
      const category = event.target.closest('[data-lp-category]');
      if (category) selectCategory(category);
    }, { signal });
    document.addEventListener('keydown', event => {
      const menu = document.querySelector('.lp-menu[open]');
      if (event.key === 'Escape' && menu) { menu.open = false; menu.querySelector('summary').focus(); }
      const tab = event.target.closest('.lp-category-tabs [role="tab"]');
      if (!tab) return;
      if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const tabs = [...tab.parentElement.querySelectorAll('[role="tab"]')];
      const index = tabs.indexOf(tab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[next].focus();
      tabs[next].click();
    }, { signal });
    const section = new URLSearchParams(routeLocation.hash.split('?')[1] || '').get('section');
    if (section && /^[a-z]+$/.test(section)) requestAnimationFrame(() => { if (!signal.aborted) scrollToSection(section); });
  }
  return { page, header, footer, mount, cleanup, scrollToSection };
})();
