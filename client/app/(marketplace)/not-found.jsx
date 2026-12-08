import { ActionLink } from '../../components/marketplace/controls';

export default function NotFound() {
  return <section className="mp-section">
    <header className="energy-masthead"><h1>Listing unavailable</h1>
    <p>This listing could not be found in the published marketplace.</p></header>
    <div className="mp-row"><ActionLink href="/catalogue">Products</ActionLink><ActionLink href="/companies">Solar businesses</ActionLink></div>
  </section>;
}
