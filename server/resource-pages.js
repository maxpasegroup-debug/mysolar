import {publicResources} from '../shared/public-resources.js';
import {escapeHtml as e} from './html.js';
import {platformSupport} from './support.js';

const number = index => String(index + 1).padStart(2, '0');
const phoneLink = `<a href="tel:${e(platformSupport.phone)}">Call +91 8136906653</a>`;

export function resourceFooter(path) {
  return `<footer class="resource-footer">
    <a class="resource-home" href="/">
      <span class="ms-logo ms-logo-reverse" dir="ltr" translate="no" role="img" aria-label="MY SOLAR SOLUTIONS">
        <svg class="site-mark" viewBox="-12 -12 387 244" fill="currentColor" aria-hidden="true"><use href="/assets/my-solar-reverse.svg#solar-m"/></svg>
        <span class="ms-logo-copy"><span>MY SOLAR</span><span>SOLUTIONS</span></span>
      </span>
    </a>
    <nav aria-label="Footer resources">${publicResources.map(([href, label]) =>
      `<a href="${href}"${path === href ? ' aria-current="page"' : ''}>${e(label)}</a>`
    ).join('')}</nav>
  </footer>`;
}

export function resourceHero({title, description, resource}) {
  const {kind, label, action = ''} = resource;
  return `<header class="resource-hero resource-${kind}">
    <div class="resource-intro">
      <span class="resource-label">${e(label)}</span>
      <h1>${e(title)}</h1>
      <p>${e(description)}</p>
      ${action}
    </div>
    <div class="resource-art" aria-hidden="true"></div>
  </header>`;
}

const lessons = [
  ['solar-product-studio', 'What a solar system includes', 'Panels generate direct-current electricity. An inverter converts it for suitable electrical use. Batteries store energy where included in the design. Grid-connected, off-grid and hybrid systems have different arrangements and limitations.'],
  ['solar-installer-toolkit', 'Before comparing quotations', 'Ask which equipment, installation, protection equipment, approvals, transport, taxes and after-sales support are included. Confirm warranty conditions, service responsibility and payment milestones.'],
  ['solar-customer-rooftop', 'Your site matters', 'Ask for a site assessment covering usable roof space, shading, roof condition, electrical safety and your actual electricity use. A catalogue listing cannot establish a suitable system size, savings, payback or subsidy eligibility.'],
];

export const learnSolar = {
  path: '/solar-basics',
  title: 'Understand solar before requesting a quotation',
  description: 'General educational guidance, not a site-specific system design or financial estimate.',
  resource: {kind:'learn', label:'Learn solar', action:'<a class="resource-action" href="/#/search">Explore the published catalogue</a>'},
  body: `<div class="resource-lessons">${lessons.map(([image, title, copy], index) =>
    `<section><div class="lesson-art"><span aria-hidden="true">${number(index)}</span>
      <img src="/assets/${image}.webp" alt="" decoding="async"></div>
      <h2>${e(title)}</h2><p>${e(copy)}</p>
    </section>`
  ).join('')}</div>`,
};

export const support = {
  path: '/support',
  title: 'MY Solar support',
  description: 'Get help with account access, company setup or a platform problem.',
  resource: {
    kind: 'support', label: 'Support',
    action: `<div class="resource-actions"><a class="resource-action" target="_blank" rel="noopener noreferrer" href="${e(platformSupport.chatUrl)}">Open a WhatsApp support draft</a>${phoneLink}</div>
      <p class="resource-note">You must send the message yourself. Opening WhatsApp does not record a ticket or confirm receipt.</p>`
  },
  body: `<div class="resource-help">
    <section><h2>Before you send</h2>
      <p>For platform support, prepare your page URL, error reference and a short explanation.</p>
      <p><strong>Do not send passwords, OTPs, API keys or private invitation links.</strong></p>
    </section>
    <section><h2>Privacy requests</h2>
      <p>For grievances and privacy requests, <a href="/legal">open the Legal &amp; privacy centre</a>.</p>
    </section>
    <section><h2>Equipment &amp; service</h2>
      <p>For equipment, installation, warranty or supplier disputes, contact the responsible company and retain your agreed terms.</p>
    </section>
  </div>`,
};

function operatorInfo(operator) {
  return `<p><strong>${e(operator.name)}</strong><br>${e(operator.address)}</p>`;
}

export function legalCentre(catalogue) {
  return {
    path: '/legal',
    title: 'Legal & privacy centre',
    description: 'Read versioned policies, manage optional marketing email and record a platform grievance.',
    resource: {kind:'legal', label:'Legal & privacy', action:'<a class="resource-action" href="#preferences">Your preferences &amp; requests</a>'},
    noindex: true,
    scripts: ['/src/api-client.js','/src/legal-center.js'],
    body: `<div class="resource-columns">
      <aside class="resource-aside"><h2>Registered office</h2>${operatorInfo(catalogue.operator)}
        <p>Registered-office details supplied by the owner. GST status and professional approval are not yet confirmed.</p>
      </aside>
      <div>
        <section class="resource-sheet">
          <h2>Policies &amp; agreements</h2>
          <p>Draft documents are not approved contracts. No marketing permission is implied by creating an account or reading a policy.</p>
          <ul class="resource-policies">${catalogue.documents.map(d =>
            `<li><a href="${e(d.path)}?digest=${e(d.digest)}"><span>${e(d.title)}<small>Version ${e(d.version)}</small></span>
              <span class="resource-status" data-status="${e(d.status)}">${e(d.status)}</span></a></li>`
          ).join('')}</ul>
        </section>
        <section class="resource-sheet" id="preferences">
          <h2>Your preferences &amp; requests</h2>
          <p id="legal-feedback" role="status" tabindex="-1"></p>
          <div id="legal-centre"><p>Loading your legal preferences…</p></div>
          <div class="resource-actions"><a href="/support">Account access and support</a>${phoneLink}</div>
        </section>
      </div>
    </div>`,
  };
}

export function policyPage(d, grievance) {
  const reviewed = d.status === 'reviewed';
  return {
    path: d.path, title: d.title, noindex: !reviewed,
    description: reviewed ? 'Versioned policy information.' : 'Draft for operator and professional review. Not a compliance certification.',
    resource: {
      kind: 'policy', label: 'Legal & privacy',
      action: `<div class="resource-version"><strong class="resource-status" data-status="${e(d.status)}">${reviewed ? 'Reviewed version' : 'DRAFT — awaiting professional approval'}</strong>Version ${e(d.version)}</div>`
    },
    body: `<div class="resource-columns">
      <nav class="resource-aside resource-toc" aria-label="On this page">
        <h2>On this page</h2>
        ${d.sections.map(([title], index) =>
          `<a href="#section-${index+1}"><span aria-hidden="true">${number(index)}</span>${e(title)}</a>`
        ).join('')}
      </nav>
      <article class="resource-sheet resource-policy-text">
        ${d.sections.map(([title, text], index) =>
          `<section id="section-${index+1}" tabindex="-1"><h2><span aria-hidden="true">${number(index)}</span>${e(title)}</h2><p>${e(text)}</p></section>`
        ).join('')}
        <section><h2>Registered office</h2>${operatorInfo(d.operator)}
          ${grievance
            ? `<p>Grievance officer: ${e(grievance.name)} · ${e(grievance.designation)} · <a href="mailto:${e(grievance.email)}">${e(grievance.email)}</a></p>`
            : '<p>Grievance officer and direct email: appointment/confirmation pending.</p>'}
          <details><summary>Version reference</summary><p>${e(d.digest)}</p></details>
          <div class="resource-actions"><a href="/legal">Legal &amp; privacy centre</a><a href="/support">Contact support</a></div>
        </section>
      </article>
    </div>`,
  };
}
