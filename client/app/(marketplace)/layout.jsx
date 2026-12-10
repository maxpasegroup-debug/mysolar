import {
  ActionLink,
  ListingLink,
  MarketplaceProvider,
} from "../../components/marketplace/controls";
import { SiteDocument } from "../../components/site-document";
import "../../styles/marketplace.css";

export { metadata } from "../../components/site-document";
export const viewport = { themeColor: "#232729", viewportFit: "cover" };
export const dynamic = "force-dynamic";

export default function MarketplaceLayout({ children }) {
  return (
    <SiteDocument className="public-marketplace" stylesheets={["/energy-public.css"]}>
      <MarketplaceProvider>
        <a className="mp-skip" href="#main">
          Skip to content
        </a>
        <header className="mp-header">
          <ListingLink href="/" className="mp-brand">
            <span className="energy-brand-mark" aria-hidden="true" />
            MY SOLAR
          </ListingLink>
          <nav aria-label="Main navigation">
            <ListingLink href="/catalogue">Products</ListingLink>
            <ListingLink href="/companies">Solar businesses</ListingLink>
            <ActionLink className="mp-login" href="/distributor/login">
              Business login
            </ActionLink>
          </nav>
        </header>
        <main id="main" tabIndex={-1} className="mp-main">
          {children}
        </main>
        <footer className="mp-footer">
          <nav aria-label="Help and legal">
            <ListingLink href="/solar-basics">Learn solar</ListingLink>
            <ListingLink href="/support">Support</ListingLink>
            <ListingLink href="/privacy">Privacy</ListingLink>
            <ListingLink href="/terms">Terms</ListingLink>
          </nav>
        </footer>
      </MarketplaceProvider>
    </SiteDocument>
  );
}
