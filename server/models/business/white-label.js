import { config } from '../../config.js';
import { publicBrand } from '../../marketplace/presentation.js';
import { escapeHtml as e } from '../../utils/html.js';

export function renderWebsite(row, { preview = false, canonicalPath = null } = {}) {
  const b = publicBrand({
      ...row,
      ...(row.content.brand || {}),
      name: row.content.brand?.public_name || row.public_name
    }),
    content = row.content;
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    e(content.title) +
    ' · ' +
    e(b.name) +
    '</title><meta name="description" content="' +
    e(content.introduction) +
    '">' +
    (preview
      ? '<meta name="robots" content="noindex,nofollow">'
      : '<link rel="canonical" href="' + e(config.origin + canonicalPath) + '">') +
    '<link rel="stylesheet" href="' +
    e(config.origin) +
    '/styles.css"><link rel="stylesheet" href="' +
    e(config.origin) +
    '/organization.css"></head><body><main class="public-document brand-live-preview ' +
    e(row.template) +
    '" style="--preview-primary:' +
    e(b.primary_color) +
    ';--preview-secondary:' +
    e(b.secondary_color) +
    ';--preview-accent:' +
    e(b.accent_color) +
    '">' +
    (preview ? '<p class="pill">PRIVATE PREVIEW · NOT PUBLICATION OR DOMAIN ACTIVATION</p>' : '') +
    (b.logo_url
      ? '<img class="org-logo" src="' +
        e(b.logo_url) +
        '" alt="' +
        e(b.name) +
        ' logo" referrerpolicy="no-referrer">'
      : '') +
    '<p>' +
    e(b.name) +
    '</p><h1>' +
    e(content.title) +
    '</h1><p>' +
    e(content.introduction) +
    '</p><h2>About our company</h2><p>' +
    e(content.about) +
    '</p><h2>Contact</h2><p>' +
    e(b.public_email) +
    ' ' +
    e(b.public_phone) +
    '</p><a class="btn primary" href="' +
    e(config.origin) +
    '/#/storefront?company=' +
    e(row.company_id) +
    '">Check published marketplace profile</a><p>Company-provided information. A marketplace profile is available only when separately approved and published.</p><a href="' +
    e(config.origin) +
    '/#/distributor/login">Sign in to the secure MY Solar business workspace</a><p>Technology by AIRA Labs · Powered by MY Solar Solutions</p></main></body></html>'
  );
}
