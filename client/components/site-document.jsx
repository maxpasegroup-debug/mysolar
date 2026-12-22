import {SiteScroll} from './ui/site-scroll.jsx';

export const metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN || 'http://localhost:3000'),
  applicationName: 'MY SOLAR',
  title: { default: 'MY SOLAR · Powering every possibility, together', template: '%s · MY SOLAR' },
  description: 'Explore solar products, find distributors and compare quotations. MY SOLAR connects your solar journey with the tools to run a solar business.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      { url: '/assets/app-mark.png', type: 'image/png', sizes: '192x192' },
      { url: '/assets/my-solar-icon.svg', type: 'image/svg+xml', sizes: 'any' }
    ],
    apple: [{ url: '/assets/apple-touch-icon.png', sizes: '180x180' }]
  },
  appleWebApp: { capable: true, title: 'MY SOLAR', statusBarStyle: 'default' }
};

export function SiteDocument({ children, stylesheets = [], className }) {
  return <html lang="en" data-scroll-behavior="smooth">
    <head>{stylesheets.map(href => <link key={href} rel="stylesheet" href={href}/>)}</head>
    <body className={className}><SiteScroll/>{children}</body>
  </html>;
}
