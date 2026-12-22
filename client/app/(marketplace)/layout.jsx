import {
  ActionLink,
  ListingLink,
  MarketplaceProvider,
} from "../../components/marketplace/controls";
import { publicResources } from "../../../shared/public-resources";
import { SiteLogo } from "../../components/site-logo";
import { SiteDocument } from "../../components/site-document";
import "../../styles/marketplace.css";

export { metadata } from "../../components/site-document";
export const viewport = { themeColor: "#232729", viewportFit: "cover" };
export const dynamic = "force-dynamic";

export default function MarketplaceLayout({ children }) {
  return (
    <SiteDocument className="public-marketplace" stylesheets={["/site-logo.css", "/energy-public.css", "/resources.css"]}>
      <MarketplaceProvider>
        <a className="mp-skip" href="#main">
          Skip to content
        </a>
        <header className="mp-header resource-header">
          <ListingLink href="/" className="mp-brand">
            <SiteLogo />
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
        <footer className="resource-footer">
          <ListingLink className="resource-home" href="/"><SiteLogo reverse /></ListingLink>
          <nav aria-label="Footer resources">
            {publicResources.map(([href, label]) => (
              <ListingLink key={href} href={href}>{label}</ListingLink>
            ))}
          </nav>
        </footer>
      </MarketplaceProvider>
    </SiteDocument>
  );
}
