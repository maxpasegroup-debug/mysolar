import {publicCatalogue} from './legal/catalogue.js';
import {Router} from 'express';
import {learnSolar, support, legalCentre, policyPage, resourceFooter, resourceHero} from './resource-pages.js';
import {pool} from './db/pool.js';
import {config} from './config.js';
import {escapeHtml as e} from './html.js';
import {publicBrand} from './marketplace/presentation.js';
export const publicPages=Router();
function page(res,{title,description,path,body,noindex=false,scripts=[],resource}){
 res.set('Cache-Control','no-store');
 if(noindex)res.set('X-Robots-Tag','noindex, nofollow');
 return res.type('html').send(`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)} · MY Solar Solutions</title><meta name="description" content="${e(description)}">
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"><link rel="icon" href="/assets/app-mark.png" type="image/png" sizes="192x192">
<link rel="icon" href="/assets/my-solar-icon.svg" type="image/svg+xml" sizes="any">
<link rel="canonical" href="${e(config.origin+path)}"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(description)}"><meta property="og:url" content="${e(config.origin+path)}">
${resource ? '' : '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/organization.css">'}
<link rel="stylesheet" href="/site-logo.css"><link rel="stylesheet" href="/energy-public.css">
${path==='/legal' ? '<link rel="stylesheet" href="/dist/ui/legal-centre.css">' : ''}
${resource ? '<link rel="stylesheet" href="/resources.css">' : ''}
<script type="module" src="/dist/ui/site-scroll.js"></script>
${scripts.map(src=>`<script defer src="${e(src)}"></script>`).join('')}
${path==='/legal' ? '<script type="module" src="/dist/ui/legal-centre.js"></script>' : ''}</head>
<body class="solar-public-document${resource ? ' resource-page' : ''}"><a class="skip-link" href="#main">Skip to content</a>
<header class="doc-navigation${resource ? ' resource-header' : ''}"><a class="doc-brand" href="/"><span class="ms-logo" dir="ltr" translate="no" role="img" aria-label="MY SOLAR SOLUTIONS"><img class="site-mark" src="/assets/my-solar-mark.svg" width="387" height="244" alt="" decoding="async"><span class="ms-logo-copy"><span>MY SOLAR</span><span>SOLUTIONS</span></span></span></a><nav aria-label="Main navigation"><a href="/catalogue">Products</a><a href="/companies">Solar businesses</a><a href="/#/distributor/login">Business login</a></nav></header>
<main id="main" class="public-document" tabindex="-1">
${resource
   ? resourceHero({title,description,resource}) + body
   : `<header class="energy-masthead"><h1>${e(title)}</h1><p>${e(description)}</p></header><div class="doc-copy">${body}</div>`}
</main>
${resource ? resourceFooter(path) : '<footer class="doc-navigation"><nav aria-label="Help and legal"><a href="/solar-basics">Learn solar</a><a href="/support">Support</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></footer>'}
</body></html>`);
}
publicPages.get('/catalogue',async(req,res)=>{
 const {rows}=await pool.query('SELECT id,name,brand,description FROM marketplace_products ORDER BY updated_at DESC,id LIMIT 100');
 return page(res,{
   title:'Solar products and equipment',
   description:'Published product information. Confirm supplied specifications and quotation scope with the distributor.',
   path:'/catalogue',
   resource:{kind:'catalogue',label:'Public catalogue',action:'<a class="resource-action" href="/#/search">Explore categories</a>'},
   body:rows.length ? `<div class="resource-lessons">${rows.map(p=>
     `<article><h2><a href="/products/${e(p.id)}">${e(p.name)}</a></h2><p>${e(p.brand)}</p><p>${e(p.description)}</p></article>`
   ).join('')}</div>` : '<p>No published products are available.</p>'
 });
});
publicPages.get('/companies',async(req,res)=>{const rows=(await pool.query('SELECT id,name,city,description FROM marketplace_vendors ORDER BY name,id LIMIT 100')).rows;return page(res,{title:'Find solar businesses',description:'Published distributor and installation company information. Publication does not mean independent technical verification.',path:'/companies',body:rows.length?rows.map(p=>`<article class="panel facility-card"><h2><a href="/companies/${e(p.id)}">${e(p.name)}</a></h2><p>${e(p.city)}</p><p>${e(p.description)}</p></article>`).join(''):'<p>No published businesses are available. <a href="/#/vendors">Search by service area</a>.</p>'});});
publicPages.get('/products/:id',async(req,res,next)=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return next();const p=(await pool.query('SELECT * FROM marketplace_products WHERE id=$1',[req.params.id])).rows[0];if(!p)return res.status(404).set('X-Robots-Tag','noindex').send('Published product not found.');return page(res,{title:p.name,description:p.description||'Published product information supplied to MY Solar.',path:'/products/'+p.id,body:`<p>${e(p.brand)} ${e(p.model)}</p><h2>Supplied specifications</h2><dl>${Object.entries(p.attributes||{}).map(([k,v])=>`<dt>${e(k)}</dt><dd>${e(typeof v==='object'?JSON.stringify(v):v)}</dd>`).join('')}</dl><p>Specifications and warranty statements are supplied information; suitability and availability are not independently established.</p><a class="btn primary" href="/#/product?id=${e(p.id)}">See offers and request a quotation</a>`});});
publicPages.get('/companies/:id',async(req,res,next)=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return next();const row=(await pool.query('SELECT * FROM marketplace_vendors WHERE id=$1',[req.params.id])).rows[0];if(!row)return res.status(404).set('X-Robots-Tag','noindex').send('Published company not found.');const p=publicBrand(row);return page(res,{title:p.name,description:p.description||'Published solar business profile.',path:'/companies/'+p.id,body:`<p>${e(p.city)}</p><h2>Declared services</h2><p>${e((p.services||[]).join(', ').replaceAll('_',' '))}</p><h2>Published contact</h2><p>${e(p.public_email)} ${e(p.public_phone)}</p><p>Confirm coverage, quotation terms and technical suitability directly with this business.</p><a class="btn primary" href="/#/storefront?company=${e(p.id)}">View offers and enquire</a>`});});
publicPages.get('/solar-basics',(req,res)=>page(res,learnSolar));
publicPages.get('/support',(req,res)=>page(res,support));
publicPages.get('/legal',(req,res)=>page(res,legalCentre(publicCatalogue())));
for(const definition of publicCatalogue().documents)publicPages.get(definition.path,(req,res)=>{
 const catalogue=publicCatalogue();
 const d=catalogue.documents.find(d=>d.key===definition.key);
 if(req.query.digest!==undefined&&req.query.digest!==d.digest)return res.status(404).set('X-Robots-Tag','noindex').send('This policy version is unavailable. Contact support with your receipt reference.');
 return page(res,policyPage(d,catalogue.grievance));
});
publicPages.get('/robots.txt',(req,res)=>res.type('text').send('User-agent: *\nDisallow: /api/\nDisallow: /privacy\nDisallow: /terms\nSitemap: '+config.origin+'/sitemap.xml\n'));
publicPages.get('/sitemap.xml',async(req,res)=>{const products=(await pool.query('SELECT id FROM marketplace_products ORDER BY id LIMIT 10000')).rows,companies=(await pool.query('SELECT id FROM marketplace_vendors ORDER BY id LIMIT 10000')).rows;const sites=(await pool.query("SELECT w.company_id FROM company_websites w JOIN companies c ON c.id=w.company_id WHERE w.published_version_id IS NOT NULL AND c.status='active' AND c.lifecycle='active' AND commercial_public_allowed(c.id,'white_label') ORDER BY w.company_id LIMIT 10000")).rows;const paths=['/','/catalogue','/companies','/solar-basics','/support',...products.map(x=>'/products/'+x.id),...companies.map(x=>'/companies/'+x.id),...sites.map(x=>'/sites/'+x.company_id)];res.set('Cache-Control','no-store').type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(path=>'<url><loc>'+e(config.origin+path)+'</loc></url>').join('')+'</urlset>');});
