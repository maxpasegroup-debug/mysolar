/* Public marketing experience. Preview content never reads private workspace data. */
const Landing = (() => {
 const routeLocation = globalThis.SolarNavigation || globalThis.location;
  let controller;
  const arrow = () => icon('arrow');
  const cta = (path, label, kind = '') => link(path, `${label}${arrow()}`, `lp-button ${kind}`);
  const categories = [
    { name: 'Solar panels', key: 'panels', label: 'CAPTURE THE POSSIBILITY', title: 'It starts with sunlight.', text: 'Explore published panel specifications. Compare the manufacturer, model, capacity and warranty information that has actually been supplied.', search: 'solar', symbol: 'sun' },
    { name: 'Inverters', key: 'inverters', label: 'MAKE ENERGY WORK', title: 'The connection that matters.', text: 'Understand inverter options and compare published specifications. Ask your distributor to confirm compatibility with your proposed system.', search: 'inverter', symbol: 'wallet' },
    { name: 'Batteries', key: 'batteries', label: 'EXPLORE ENERGY STORAGE', title: 'Think beyond the daylight.', text: 'Discover storage options where published. Capacity, compatibility, warranty and installation requirements should be confirmed with the supplier.', search: 'battery', symbol: 'box' },
    { name: 'Mounting systems', key: 'mounting', label: 'BUILD ON THE RIGHT FOUNDATION', title: 'Every roof is different.', text: 'Explore mounting equipment where listed. A qualified installer should assess the site and confirm the structure and installation requirements.', search: 'mounting', symbol: 'tool' },
    { name: 'Solar equipment', key: 'equipment', label: 'THE DETAILS THAT CONNECT IT ALL', title: 'Complete the bigger picture.', text: 'Browse published energy equipment and accessories. Confirm the scope, specifications and inclusions before requesting a quotation.', search: 'equipment', symbol: 'box' },
    { name: 'Service providers', key: 'services', label: 'PEOPLE BEHIND THE PROGRESS', title: 'Find your next conversation.', text: 'Explore published distributor profiles and their declared service areas. Discuss your requirements directly; a listing is not an independent certification.', path: '/vendors', symbol: 'users' }
  ];
  const previews = {
    enquiries: { title: 'Give every conversation a next step.', description: 'Keep customer requirements, follow-ups and ownership together.', columns: ['Enquiry', 'Next step', 'Stage'], rows: [['Rooftop enquiry', 'Confirm site details', 'New'], ['Storage enquiry', 'Clarify requirements', 'Follow-up'], ['Installation enquiry', 'Review service area', 'Review']] },
    quotations: { title: 'Clarity before a commitment.', description: 'Prepare quotations with a clear scope, equipment and terms.', columns: ['Quotation', 'Next step', 'Stage'], rows: [['Equipment proposal', 'Confirm specifications', 'Draft'], ['Installation proposal', 'Review inclusions', 'Draft'], ['Revised proposal', 'Review customer questions', 'Review']] },
    projects: { title: 'Keep the next milestone in sight.', description: 'Coordinate projects, assigned work and installation progress.', columns: ['Project', 'Next step', 'Stage'], rows: [['Rooftop project', 'Record site assessment', 'Planning'], ['Installation project', 'Assign field task', 'Scheduling'], ['Service request', 'Prepare an update', 'Open']] }
  };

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
        ['/customer/sia', 'Meet SIA'], ['/app-info', 'App & offline information']
      ]]
    ];
    return `<footer class="lp-footer">
      <div class="lp-footer-shell">
        <div class="lp-footer-grid">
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
        <div class="lp-footer-bottom">
          <div class="lp-footer-credit"><span>© ${new Date().getFullYear()} MY SOLAR</span><span>Technology by AIRA Labs</span></div>
          <nav class="lp-footer-resources" aria-label="Footer resources">
            <a href="/privacy">Privacy notice</a><a href="/terms">Terms</a><a href="/support">Support</a>
            <a href="/legal">Legal & privacy</a><a href="/catalogue">Public catalogue</a>
          </nav>
          <a class="lp-footer-top" href="#/?section=top" data-lp-scroll="top">Back to top <span aria-hidden="true">↑</span></a>
        </div>
      </div>
    </footer>`;
  }

  function panelDefinitions(id) {
    return `<linearGradient id="${id}-wafer" x2="1" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#526383"/><stop offset=".46" stop-color="#27344d"/><stop offset="1" stop-color="#141d31"/>
    </linearGradient>
    <linearGradient id="${id}-glass" x2="1" y2=".45" gradientUnits="objectBoundingBox">
      <stop stop-color="#e1edf3" stop-opacity=".24"/><stop offset=".38" stop-color="#f4f5f8" stop-opacity=".05"/>
      <stop offset=".61" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#d6ecff" stop-opacity=".03"/>
    </linearGradient>
    <pattern id="${id}-cell" x="10" y="10" width="60" height="40" patternUnits="userSpaceOnUse">
      <path d="M4 1H55L59 5V35L55 39H4L1 36V5Z" fill="url(#${id}-wafer)" stroke="#93a5be" stroke-width=".6"/>
      <path d="M12 2v36m17-36v36m18-36v36" stroke="#c3cbd4" opacity=".66" stroke-width=".9"/>
      <path d="M3 8h54M2 14h56M2 20h56M2 26h56M3 32h54" stroke="#a0aec3" opacity=".47" stroke-width=".55"/>
    </pattern>`;
  }

  function panelFace(id) {
    return `<rect width="380" height="220" rx="3" fill="#d1d1c7" stroke="#f7f1dc" stroke-width="2"/>
      <rect x="6" y="6" width="368" height="208" rx="1" fill="#182333"/>
      <rect x="10" y="10" width="360" height="200" fill="url(#${id}-cell)"/>
      <path d="M2 2l5 5m366 0 5-5M2 218l5-5m366 0 5 5" stroke="#596276"/> `;
  }

  function equipment(key, id = 'lp-category') {
    let drawing;
    switch (key) {
      case 'panels':
        drawing = `<defs>${panelDefinitions(id)}</defs>
          <path d="m49 135 7-3v20l138 18 68-26v8l-68 29-146-24z" fill="#857a72"/>
          <g transform="matrix(.59 -.16 .26 .39 20 97)">${panelFace(id)}</g>`;
        break;
      case 'inverters':
        drawing = `<g stroke-linejoin="round"><path d="m121 40 58-17 34 15v123l-34 16-58-24z" fill="#b9ab95"/>
          <path d="m179 57 34-19v123l-34 16z" fill="#8b8178"/>
          <path d="m121 40 58 17v120l-58-24z" fill="#e4d9be" stroke="#746b66"/>
          <path d="m128 68 42 13v29l-42-15z" fill="#31394a"/><path d="m134 76 26 8v9l-26-8z" fill="#dbab65"/>
          <path d="m135 121 28 9m-28-3 28 9m-28-3 28 9m-28-3 28 9" stroke="#8a8075" stroke-width="2"/>
          <path d="m185 63 21-11m-21 20 21-11m-21 20 21-11m-21 20 21-11m-21 20 21-11" stroke="#b4a58e" stroke-width="2"/>
          <path d="M136 158v15q0 18-18 17m35-28v12q0 17 21 17" fill="none" stroke="#655a55" stroke-width="4"/></g>`;
        break;
      case 'batteries':
        drawing = [106,71,36].map(y => `<g transform="translate(0 ${y})">
          <path d="m88 38 94-28 50 22-94 31z" fill="#e6d5b4" stroke="#ab9d86"/>
          <path d="m88 38 50 25v34L88 72z" fill="#a29b91"/>
          <path d="m138 63 94-31v35l-94 30z" fill="#d4c7ae" stroke="#8e8272"/>
          <path d="m153 71 20-7m5-1 4-2" stroke="#354556" stroke-width="4"/>
          <path d="m204 53 10-3" stroke="#ab612b" stroke-width="3"/></g>`).join('');
        break;
      case 'mounting':
        drawing = [0,52].map(y => `<g transform="translate(0 ${y})">
          <path d="m36 97 200-65 40 16-201 67z" fill="#e1d6c4" stroke="#aaa398"/>
          <path d="m43 98 192-62 24 10-192 64z" fill="#756e70"/>
          <path d="m75 115 201-67v8L86 120v9l189-64v7L75 140z" fill="#9b978f" stroke="#787573"/>
          <path d="m36 97 39 18v25l-39-18z" fill="#c9c3b9" stroke="#8d887f"/>
          <path d="m42 107 26 12v9l-26-12z" fill="#514e55"/></g>`).join('');
        break;
      case 'equipment':
        drawing = `<path d="M42 97c43-74 115-61 99-16-14 39-86 41-65 78 19 32 73 4 101-11m2 10c-48 27-87 39-112 17" fill="none" stroke="#454852" stroke-width="7" stroke-linecap="round"/>
          <g transform="translate(155 143) rotate(-21)"><rect width="85" height="24" rx="8" fill="#71665b"/><rect x="14" y="-5" width="35" height="34" rx="6" fill="#44444a"/>
            <path d="M20-3v29m7-29v29m7-29v29m7-29v29" stroke="#8b8378" stroke-width="2"/><rect x="60" y="3" width="38" height="18" rx="3" fill="#b09c77"/></g>
          <g transform="translate(150 66) rotate(18)"><rect width="96" height="23" rx="7" fill="#51505a"/><rect x="7" y="-4" width="32" height="31" rx="4" fill="#897a68"/>
            <path d="M12-3v28m7-28v28m7-28v28m7-28v28" stroke="#b6a991" stroke-width="2"/><path d="M59 1v20m7-20v20" stroke="#d3bc96" stroke-width="2"/></g>`;
        break;
      case 'services':
        drawing = `<g transform="rotate(-13 155 110)"><rect x="112" y="35" width="82" height="132" rx="12" fill="#d79e53" stroke="#796547" stroke-width="3"/>
          <rect x="119" y="42" width="68" height="116" rx="8" fill="#414550"/><rect x="128" y="54" width="50" height="26" rx="3" fill="#c4ccb9"/>
          <path d="m133 69 8-4 10 8 9-10 14 2" fill="none" stroke="#47545b" stroke-width="2"/>
          <circle cx="153" cy="112" r="20" fill="#262b36" stroke="#d5c2a0" stroke-dasharray="2 4"/><path d="m153 112 8-11" stroke="#f2c375" stroke-width="4"/>
          <circle cx="137" cy="146" r="4" fill="#d09166"/><circle cx="167" cy="146" r="4" fill="#d0c8ba"/></g>
          <path d="M153 165c-6 42-66 29-58-3l6-22m63 21c19 36 49 16 52-8l4-33" fill="none" stroke="#7c594b" stroke-width="3"/>
          <path d="m99 146 7-35m114 21 6-39" fill="none" stroke="#3f4147" stroke-width="7" stroke-linecap="round"/>
          <path d="m106 111 3-16m117-1 3-15" stroke="#797d7d" stroke-width="2"/>`;
        break;
    }
    return `<svg data-lp-equipment viewBox="0 0 320 210" aria-hidden="true" focusable="false">${drawing}</svg>`;
  }

  function featureIcon(symbol) {
    const drawings = {
      file: '<g stroke="#9ec6ae"><path d="m24 24-13-13m13 13 13-11m-13 11 16 4m-16-4-3 16m3-16L7 30"/></g><g fill="#f6f7dc"><circle cx="11" cy="11" r="4"/><circle cx="37" cy="13" r="3.5"/><circle cx="40" cy="28" r="4"/><circle cx="21" cy="40" r="4"/><circle cx="7" cy="30" r="3"/></g><circle cx="24" cy="24" r="7" fill="#f1cc68"/><path d="m21 24 2 2 4-5" stroke="#244840"/>',
      users: '<path d="M15 20a10 10 0 1 1 20 0c0 5-5 8-6 14h-8c0-5-6-9-6-14Z" fill="#fff4c9"/><path d="M22 36h6m-5 3h4" stroke="#e7ca70"/><path d="M25 31v-9m0 5c-5 0-7-3-7-6 4 0 7 2 7 6Zm0-3c0-5 3-8 7-8 0 5-2 8-7 8Z" stroke="#316657" fill="#89ac68"/>',
      check: '<g stroke="#f6f6d7"><path d="M8 21a16 16 0 0 1 28-8l3 4m-1-8 1 8-8-1M40 27a16 16 0 0 1-28 8l-3-4m1 8-1-8 8 1"/></g><path d="m28 12-12 14h8l-4 11 13-17h-9Z" fill="#f2cd6a"/>'
    };
    return `<svg viewBox="0 0 48 48" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawings[symbol]}</svg>`;
  }

  function categoryContent(c) {
    return `<div class="lp-category-copy"><p class="lp-kicker">${c.label}</p><h3>${c.title}</h3><p>${c.text}</p>${cta(c.path || '/search?search=' + encodeURIComponent(c.search), c.path ? 'Explore distributors' : 'Explore ' + c.name.toLowerCase(), 'lp-button-outline')}<small>Published listings only. No price or availability is implied.</small></div><div class="lp-category-art">${equipment(c.key)}<span>Category illustration · not a product listing</span></div>`;
  }

  function previewContent(key) {
    const p = previews[key];
    return `<div class="lp-preview-heading"><span>YOUR BUSINESS / ${key.toUpperCase()}</span><h3>${p.title}</h3><p>${p.description}</p></div><div class="lp-preview-table" role="table" aria-label="Fictional ${key} workflow preview"><div class="lp-preview-row lp-preview-labels" role="row">${p.columns.map(c => `<span role="columnheader">${c}</span>`).join('')}</div>${p.rows.map(r => `<div class="lp-preview-row" role="row"><strong role="cell">${r[0]}<small>Example record</small></strong><span role="cell">${r[1]}</span><span role="cell"><b>${r[2]}</b></span></div>`).join('')}</div><p class="lp-preview-note">Illustrative workspace · Fictional records · No business actions are performed.</p>`;
  }

  function page() {
    return `<div class="lp-page" id="lp-top">
      <div class="lp-opening"><section class="lp-landscape" aria-labelledby="lp-hero-title">
        <img class="lp-scene lp-scene-sky" src="/assets/solar-energy-landscape.svg" width="3840" height="2160" alt="" fetchpriority="high" decoding="async">
        <div class="lp-hero-content lp-wrap">
          <p class="lp-hero-brand">MY SOLAR</p>
          <h1 id="lp-hero-title">Powering every possibility. <em>Together.</em></h1>
          <p class="lp-hero-description">A shared platform for the people choosing solar and the businesses making it happen.</p>
          <a class="lp-button lp-hero-action" href="#/?section=discovery" data-lp-scroll="discovery">Explore solar ${arrow()}</a>
        </div>
      </section>
      <div class="lp-meadow-edge" aria-hidden="true"><img class="lp-scene lp-scene-meadow" src="/assets/solar-energy-meadow.svg" width="3840" height="2160" alt="" decoding="async"></div>
      <div class="lp-feature-track">
      <section class="lp-values lp-section" aria-labelledby="lp-values-title">
        <div class="lp-wrap">
          <div class="lp-feature-intro">
            <div><h2 id="lp-values-title">Built for real decisions.<br><em>And everyday people.</em></h2>
            <p>No shortcuts to trust. Just clearer information, connected work and people in control.</p></div>
            <div id="lp-feature-controls"></div><span id="lp-feature-status" class="sr-only" role="status"></span>
          </div>
          <div class="lp-feature-layout">
            <div class="lp-value-grid">
              ${[
                ['file', 'Know what’s included.', 'Compare supplied specifications and quotation terms. Ask for the information that’s missing.', 'discovery'],
                ['users', 'Keep your people connected.', 'A shared workspace for the owner, the sales team and the people doing the work.', 'platform'],
                ['check', 'Stay in control.', 'Permission-aware access and explicit human approval for supported SIA actions.', 'sia']
              ].map(([symbol, title, text, section], index) => `<a href="#/?section=${section}" data-lp-scroll="${section}" class="lp-feature" data-feature="${index}">
                <span class="lp-feature-icon">${featureIcon(symbol)}</span><h3>${title}</h3><p>${text}</p>${arrow()}</a>`).join('')}
            </div>
            <aside class="lp-feature-aside"><p>CONFIDENCE COMES FROM CLARITY</p></aside>
          </div>
        </div>
      </section></div></div>
      <section class="lp-platform lp-section" id="lp-platform" aria-labelledby="lp-platform-title"><div class="lp-wrap"><div class="lp-platform-layout"><div class="lp-laptop"><div class="lp-browser"><div class="lp-browser-bar"><span aria-hidden="true">● ● ●</span><span>MY SOLAR / BUSINESS WORKSPACE</span><b>PREVIEW</b></div><div class="lp-preview-body"><div class="lp-preview-brand"><div class="brand">${brand()}</div><span>Business, with perspective.</span></div><div class="lp-preview-tabs" role="tablist" aria-label="Business workflow preview">${Object.keys(previews).map((key, i) => `<button type="button" id="lp-preview-${key}" role="tab" aria-controls="lp-preview-panel" aria-selected="${i === 0}" tabindex="${i === 0 ? '0' : '-1'}" data-lp-preview="${key}">${key[0].toUpperCase() + key.slice(1)}</button>`).join('')}</div><div id="lp-preview-panel" role="tabpanel" aria-labelledby="lp-preview-enquiries" tabindex="0">${previewContent('enquiries')}</div></div></div></div><div class="lp-platform-copy"><p class="lp-kicker">THE BUSINESS BEHIND THE BRIGHTER FUTURE</p><h2 id="lp-platform-title">Less scattered.<br><em>More connected.</em></h2><p>Your customers, your team, your next move. Bring the everyday work of a solar business into one shared operating system.</p><ul><li>${icon('users')} Leads, enquiries & quotations</li><li>${icon('box')} Inventory & purchasing</li><li>${icon('tool')} Projects, field work & service</li><li>${icon('wallet')} Invoices & recorded collections</li></ul>${cta('/distributor', 'Explore the business platform', 'lp-button-gold')}<small>Access depends on your role, company setup and enabled features.</small></div></div><div class="lp-platform-end"><span>YOUR COMPANY. YOUR IDENTITY.</span><p>A shared platform. A storefront that feels like your business.</p>${link('/distributor/onboarding', 'Start with your company ' + arrow(), 'lp-text-link')}</div></div></section>
      <section class="lp-discovery lp-section" id="lp-discovery" aria-labelledby="lp-discovery-title"><div class="lp-wrap"><div class="lp-discovery-entry"><div class="lp-section-heading"><div><p class="lp-kicker">THE BUILDING BLOCKS OF BETTER ENERGY</p><h2 id="lp-discovery-title">A world of solar.<br><em>A clearer starting point.</em></h2></div>${link('/search', 'Browse the catalogue ' + arrow(), 'lp-text-link')}</div><form id="lp-catalogue-search" role="search" aria-label="Search solar products" action="/search" method="get">
            <div class="lp-search-controls">${icon('search')}<input type="search" name="search" aria-label="Search solar products" placeholder="Search solar products" maxlength="100"><button type="submit">Explore solar ${arrow()}</button></div>
          </form></div><div class="lp-category-tabs" role="tablist" aria-label="Explore energy categories">${categories.map((c, i) => `<button type="button" id="lp-category-${c.key}" role="tab" aria-selected="${i === 0}" aria-controls="lp-category-panel" tabindex="${i === 0 ? '0' : '-1'}" data-lp-category="${c.key}">${c.name}</button>`).join('')}</div><div id="lp-category-panel" class="lp-category-panel" role="tabpanel" aria-labelledby="lp-category-panels" tabindex="0">${categoryContent(categories[0])}</div></div></section>
      <div class="lp-intro-strip"><div class="lp-wrap"><span>CHOOSE SOLAR. BUILD POSSIBILITIES.</span><p>For homes. For businesses. <strong>For a brighter everyday.</strong></p>${icon('sun')}</div></div>
      <section class="lp-section lp-audiences" id="lp-audiences" aria-labelledby="lp-audiences-title"><div class="lp-wrap"><div class="lp-section-heading" data-lp-reveal><div><p class="lp-kicker">YOUR PLACE IN THE BIGGER PICTURE</p><h2 id="lp-audiences-title">Different journeys.<br><em>One solar ecosystem.</em></h2></div><p>Whether you’re choosing solar or building a business around it, there’s a place for you here.</p></div>
        <div class="lp-audience-grid"><a href="#/customer" class="lp-audience lp-audience-customer" data-lp-reveal><div class="lp-audience-part" aria-hidden="true">${equipment('panels','lp-home-array')}</div><div class="lp-audience-top"><span>01 / FOR CUSTOMERS</span><span class="lp-circle-arrow">${arrow()}</span></div><div class="lp-audience-bottom"><h3>A new outlook<br>starts at home.</h3><p>Explore products, connect with distributors and compare quotations.</p><span>Start your solar journey ${arrow()}</span></div></a>
        <a href="#/distributor" class="lp-audience lp-audience-installer" data-lp-reveal><div class="lp-audience-top"><span>02 / FOR INSTALLERS & EPCs</span><span class="lp-circle-arrow">${arrow()}</span></div><div class="lp-audience-part" aria-hidden="true">${equipment('mounting')}</div><div class="lp-audience-bottom"><h3>Good work.<br>Better connected.</h3><p>Bring projects, field tasks and installation milestones into one workspace.</p><span>Explore the business platform ${arrow()}</span></div></a>
        <a href="#/distributor/onboarding" class="lp-audience lp-audience-dealer" data-lp-reveal><div class="lp-audience-top"><span>03 / FOR DEALERS</span><span class="lp-circle-arrow">${arrow()}</span></div><div class="lp-audience-part" aria-hidden="true">${equipment('batteries')}</div><div class="lp-audience-bottom"><h3>Make room<br>for growth.</h3><p>Connect your offers, enquiries and customer conversations.</p><span>Set up your business ${arrow()}</span></div></a>
        <a href="#/distributor" class="lp-audience lp-audience-distributor" data-lp-reveal><div class="lp-audience-top"><span>04 / FOR DISTRIBUTORS</span><span class="lp-circle-arrow">${arrow()}</span></div><div class="lp-audience-part" aria-hidden="true">${equipment('inverters')}</div><div class="lp-audience-bottom"><h3>See the whole<br>business.</h3><p>Keep your team, stock and operations moving together.</p><span>Find your workspace ${arrow()}</span></div></a></div>
      </div></section>
      <section class="lp-section lp-journey" id="lp-journey" aria-labelledby="lp-journey-title"><div class="lp-wrap"><div class="lp-section-heading" data-lp-reveal><div><p class="lp-kicker">A LITTLE CLARITY. AT EVERY STEP.</p><h2 id="lp-journey-title">Big possibilities.<br><em>Simple next steps.</em></h2></div><p>You bring the questions. MY SOLAR helps you find the next conversation.</p></div><ol class="lp-steps">${[['Discover', 'Explore solar products and learn what to ask.', 'sun'], ['Find your people', 'Browse distributors and their declared service areas.', 'pin'], ['Ask & compare', 'Send enquiries and compare the quotations you receive.', 'compare'], ['Move forward', 'Choose your vendor and follow recorded order and installation updates.', 'check']].map(([title, text, symbol], i) => `<li data-lp-reveal><span class="lp-step-number">0${i + 1}</span><div class="lp-step-icon">${icon(symbol)}</div><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>${cta('/vendors', 'Find a distributor', 'lp-button-outline')}</div></section>
      <section class="lp-sia lp-section" id="lp-sia" aria-labelledby="lp-sia-title"><div class="lp-sia-inner lp-wrap"><div class="lp-sia-orbit" data-lp-reveal><div class="lp-orbit-ring"></div><div class="lp-orbit-ring lp-orbit-ring-two"></div><span class="lp-orbit-label lp-orbit-label-one">A clearer question</span><div class="lp-sia-core">${avatar('large')}<strong>SIA</strong><span>by AIRA Labs</span></div><span class="lp-orbit-label lp-orbit-label-two">A better next step</span><small>Replaceable avatar placeholder</small></div><div class="lp-sia-copy" data-lp-reveal><p class="lp-kicker">A LITTLE MORE PERSPECTIVE</p><h2 id="lp-sia-title">Meet SIA.<br><em>Clarity, in your corner.</em></h2><p>Ask better solar questions. Understand the quotation details you have. Bring relevant business activity into focus.</p><div class="lp-sia-options"><div>${icon('sun')}<span><strong>For your solar journey</strong><small>Product guidance, quotation questions and your recorded updates.</small></span></div><div>${icon('spark')}<span><strong>For your business</strong><small>Role-aware summaries and proposals that need your approval.</small></span></div></div><p class="lp-sia-disclosure">AI provider is not currently enabled. SIA can offer rule-based assistance from available, authorized application data. It cannot fill in missing facts.</p><div class="lp-inline-actions">${cta('/customer/sia', 'Meet your purchase assistant', 'lp-button-outline')}${link('/sia', 'Open Virtual CEO ' + arrow(), 'lp-text-link')}</div></div></div></section>
      <section class="lp-finale"><div class="lp-wrap" data-lp-reveal><p class="lp-kicker">YOUR NEXT CHAPTER STARTS HERE</p><h2>Let’s make room<br>for <em>what’s possible.</em></h2><p>A solar decision. A growing business. A brighter everyday.</p><div class="lp-inline-actions">${cta('/search', 'Explore solar solutions', 'lp-button-gold')}${cta('/distributor', 'Grow with MY SOLAR', 'lp-button-glass')}</div></div></section>
    </div>`;
  }

  function cleanup() {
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
    controller = new AbortController();
    const { signal } = controller;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const grid = page.querySelector('.lp-value-grid');
    const cards = [...grid.querySelectorAll('.lp-feature')];
    const status = page.querySelector('#lp-feature-status');
    let selected = 0;
    function activateFeature(index, announce = false, position = null) {
      selected = (index + cards.length) % cards.length;
      grid.dataset.current = String(selected);
      grid.toggleAttribute('data-scrubbing', position !== null);
      cards.forEach((card, i) => {
        card.toggleAttribute('data-current', i === selected);
        if (position === null) {
          card.style.removeProperty('--lp-fill');
        } else {
          // Hold each card open to read, then share the reveal with its neighbour.
          const t = Math.max(0, Math.min(1, (.875 - Math.abs(position - i)) / .75));
          const fill = (t * t * (3 - 2 * t)).toFixed(3);
          if (card.style.getPropertyValue('--lp-fill') !== fill) card.style.setProperty('--lp-fill', fill);
        }
      });
      if (announce) status.textContent = cards[selected].textContent.trim().replace(/\s+/g, ' ');
    }
    cards.forEach((card, index) => {
      card.addEventListener('pointermove', event => {
        if (event.pointerType !== 'touch' && (index !== selected || grid.hasAttribute('data-scrubbing'))) activateFeature(index);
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
        const unmount = mountLandingSearch(search.querySelector('.lp-search-controls'));
        const unmountFeatures = mountLandingFeatures(page, delta => activateFeature(selected + delta, true));
        signal.addEventListener('abort', unmountFeatures, {once:true});
        if (unmount) signal.addEventListener('abort', unmount, {once:true});
      }).catch(() => {}); // The native search form also works while scripts are unavailable.
    }
    let effects;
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
          effects = mountLandingMotion(page, position => {
            if (!grid.contains(document.activeElement)) activateFeature(Math.round(position), false, position);
          });
        }
      } catch (error) {
        if (!signal.aborted) console.warn('Landing animation could not load.', error);
      }
    }
    signal.addEventListener('abort', stopEffects, {once:true});
    motion.addEventListener('change', updateMotion, {signal});
    void updateMotion();
    const select = (button, selector, panelId, content) => {
      if (button.getAttribute('aria-selected') === 'true') return;
      document.querySelectorAll(selector).forEach(tab => {
        const active = tab === button;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
      });
      const panel = document.getElementById(panelId);
      panel.innerHTML = content;
      panel.setAttribute('aria-labelledby', button.id);
      effects?.showPanel(panel);
    };
    document.addEventListener('click', event => {
      const anchor = event.target.closest('a[href^="#/?section="]');
      if (anchor && (anchor.dataset.lpScroll || anchor.hash === routeLocation.hash) &&
          !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        document.querySelector('.lp-menu')?.removeAttribute('open');
        scrollToSection(anchor.dataset.lpScroll || new URLSearchParams(anchor.hash.split('?')[1]).get('section'));
      }
      const category = event.target.closest('[data-lp-category]');
      if (category) select(category, '[data-lp-category]', 'lp-category-panel', categoryContent(categories.find(c => c.key === category.dataset.lpCategory)));
      const preview = event.target.closest('[data-lp-preview]');
      if (preview) select(preview, '[data-lp-preview]', 'lp-preview-panel', previewContent(preview.dataset.lpPreview));
    }, { signal });
    document.addEventListener('keydown', event => {
      const menu = document.querySelector('.lp-menu[open]');
      if (event.key === 'Escape' && menu) { menu.open = false; menu.querySelector('summary').focus(); }
      const tab = event.target.closest('.lp-page [role="tab"]');
      if (!tab || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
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
