import { connection } from 'next/server';
import { SiteDocument } from '../../components/site-document';
import { stylesheets } from '../../components/workspace/workspace-assets';
import { WorkspaceRuntime } from '../../components/workspace/workspace-runtime';

export { metadata } from '../../components/site-document';
export const viewport = { themeColor: '#232729', viewportFit: 'cover' };

export default async function WorkspaceLayout({ children }) {
  // Next supplies fresh CSP nonces on each document response.
  await connection();
  return <SiteDocument stylesheets={stylesheets}>
    <a className="skip-link" href="#main">Skip to content</a>
    <div id="app"></div>
    <div id="announcer" className="sr-only" role="status" aria-live="polite"></div>
    <noscript><p>Enable JavaScript to sign in. You can also browse <a href="/catalogue">solar products</a> and <a href="/companies">solar companies</a>.</p></noscript>
    <WorkspaceRuntime/>
    {children}
  </SiteDocument>;
}
