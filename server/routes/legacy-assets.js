import {fileURLToPath} from 'node:url';
import {Router} from 'express';
import {productFamilyArt} from '../../shared/product-family-art.js';
import {clientFile} from '../../client/legacy/feature-files.mjs';
export const legacyAssets = Router();
// Explicit asset allowlist. Never expose .env, server source, migrations or dependency directories.
const root=new URL('../../',import.meta.url);
const shell=fileURLToPath(new URL('../../client/legacy/index.html',import.meta.url));
// A sandboxed printable record has an opaque origin. Its public styles and control script can be embedded there.
const printAssets = new Set(['src/print-record.js','styles.css','organization.css']);
const uiChunks = fileURLToPath(new URL('../../client/public/dist/ui/chunks/', import.meta.url));
// esbuild emits dependencies of screens.js here with a content hash in the filename.
legacyAssets.get(/^\/dist\/ui\/chunks\/([\w][\w.-]*-[A-Z0-9]{8}\.js)$/, (req, res) => {
  res.sendFile(req.params[0], {root: uiChunks, maxAge: '1y', immutable: true});
});
const modelPosters = ['panels','inverters','batteries','mounting','equipment'].map(key => 'assets/solar-models/' + key + '.webp');
const brandArtwork = ['header','mark','icon','reverse'].map(name => 'assets/my-solar-' + name + '.svg');
const audienceArtwork = [
  'assets/ummukulsu.png',
  'assets/ummukulsu-empty.png',
  'assets/ummukulsu-front.png',
  'assets/solar-customer-rooftop.webp',
  'assets/solar-installer-toolkit.webp',
  'assets/solar-dealer-showroom.webp',
  'assets/solar-distributor-stock.webp',
];
for(const asset of [...productFamilyArt.values(),...modelPosters,...brandArtwork,...audienceArtwork,'resources.css','dist/ui/legal-centre.js','dist/ui/legal-centre.css','site-logo.css','energy-public.css','assets/location-data.html','assets/solar-energy-landscape.svg','assets/solar-energy-meadow.svg','dist/ui/screens.js','dist/ui/site-scroll.js','dist/ui/landing-motion.js','dist/ui/screens.css','src/api-client.js','src/sia-orb.js','sia-orb.css','src/welcome.js','src/legal-center.js','business-access.css','src/business-access.js','business-onboarding.css','src/business-onboarding.js','sia-company-setup.css','src/sia-company-setup.js','boss-dashboard.css','business-navigation.css','src/boss-dashboard.js','src/india-geography.js','src/company-location.js','src/solar-marketplace.js','src/customer-dashboard-chrome.js','src/customer-locale.js','src/customer-dashboard.js','customer-dashboard.css','customer-assistant.css','src/private-download.js','src/release-tools.js','src/print-record.js','src/account-security.js','src/login-dialog.js','src/automation.js','src/workspace.js','solar-discovery.css','solar-model-viewer.css','assets/solar-coast-sketch.webp','assets/discover-solar-landscape.webp','assets/solar-systems-guide.webp','assets/solar-lane-paper.webp','assets/solar-business-storefront.webp','assets/solar-site-planning.webp','src/solar-discovery.js','onboarding.css','src/onboarding.js','public-header.css','src/public-header.js','assets/solar-lighting-pumps.svg','assets/dashboard-support-agent.webp','assets/dashboard-category-illustrations.webp','assets/solar-product-studio.webp','assets/solar-company-finder.jpg','assets/customer-rooftop-installer.jpg','assets/customer-home-landscape.png','assets/customer-home-solar.webp','assets/customer-home-solar.mp4','assets/dashboard-solar-home.webp','assets/my-solar-solutions-logo.png','assets/my-solar-logo.webp','landing.css','src/landing.js','assets/landing-solar-960.webp','index.html','styles.css','accounts.css','organization.css','marketplace.css','purchase.css','operations.css','experience.css','sia.css','src/sia.js','commercial.css','src/commercial.js','manifest.webmanifest','sw.js','offline.html','offline.css','dist/ui/offline.js','assets/offline-hills.svg','favicon.ico','assets/fonts/instrument-serif-latin.woff2','assets/fonts/instrument-serif-OFL.txt','assets/fonts/dm-sans-latin.woff2','assets/fonts/dm-sans-OFL.txt','assets/fonts/noto-sans-telugu.woff2','assets/fonts/noto-sans-telugu-OFL.txt','assets/app-mark.png','assets/app-192.png','assets/app-512.png','assets/apple-touch-icon.png','src/locale.js','src/journey.js','src/pwa.js','src/experience.js','src/app.js','src/account.js','src/growth.js','src/organization.js','src/marketplace.js','src/purchase.js','src/operations.js']) {
  legacyAssets.get(`/${asset}`,(req,res)=>{res.set('Cache-Control','no-cache');if(printAssets.has(asset))res.set('Cross-Origin-Resource-Policy','cross-origin');if(asset==='manifest.webmanifest')res.type('application/manifest+json');if(asset==='sw.js')res.set('Service-Worker-Allowed','/');res.sendFile(asset==='index.html'?shell:fileURLToPath(new URL(clientFile(asset),root)));});
}
legacyAssets.get('/',(req,res)=>res.set('Cache-Control','no-cache').sendFile(shell));
