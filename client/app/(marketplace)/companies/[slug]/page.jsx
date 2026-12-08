import Image from "next/image";
import {
  ActionLink,
  ListingCard,
  ListingLink,
} from "../../../../components/marketplace/controls";
import { CompanyDirections } from "../../../../components/marketplace/company-directions";
import { publishedListing } from "../../../../components/marketplace/listing-query";

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { vendor } = await publishedListing("/public/vendors", slug);
  return {
    title: vendor.name,
    description: vendor.description || "Published solar business profile.",
    alternates: { canonical: "/companies/" + slug },
  };
}

export default async function Company({ params }) {
  const { slug } = await params;
  const { vendor: company } = await publishedListing("/public/vendors", slug);
  return (
    <>
      <ListingLink className="mp-back" href="/companies">
        Solar businesses
      </ListingLink>
      <div className="mp-section">
        <header className="energy-masthead mp-row">
          {company.logo_url && (
            <Image
              className="mp-logo"
              src={company.logo_url}
              width={52}
              height={52}
              alt=""
            />
          )}
          <div>
            <h1>{company.name}</h1>
            {company.city && <p>{company.city}</p>}
          </div>
        </header>
        {company.description && <p className="mp-description">{company.description}</p>}
        <div className="mp-grid">
          {!!company.services?.length && (
            <ListingCard>
              <h2>Declared services</h2>
              <p>
                {company.services
                  .map((service) => service.replaceAll("_", " "))
                  .join(", ")}
              </p>
            </ListingCard>
          )}
          {!!company.service_areas?.length && (
            <ListingCard>
              <h2>Service area</h2>
              <p>{company.service_areas.join(" · ")}</p>
            </ListingCard>
          )}
          {(company.public_email || company.public_phone) && (
            <ListingCard>
              <h2>Published contact</h2>
              {company.public_email && <span>{company.public_email}</span>}
              {company.public_phone && <span>{company.public_phone}</span>}
            </ListingCard>
          )}
        </div>
        <p className="mp-footnote">
          Confirm coverage, quotation terms and technical suitability directly
          with this business.
        </p>
        <div className="mp-row">
          <CompanyDirections company={company} />
          <ActionLink href={"/storefront/" + company.id}>
            View offers and enquire
          </ActionLink>
        </div>
      </div>
    </>
  );
}
