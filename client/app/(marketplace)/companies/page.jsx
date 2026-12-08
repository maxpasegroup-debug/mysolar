import { Suspense } from "react";
import {
  GridSkeleton,
  ListingCard,
  ListingLink,
  SearchForm,
} from "../../../components/marketplace/controls";
import { CompanyDirections } from "../../../components/marketplace/company-directions";
import { ListingPages } from "../../../components/marketplace/listing-pages";
import { listingPage } from "../../../components/marketplace/listing-query";

export const metadata = {
  title: "Find solar businesses",
  alternates: { canonical: "/companies" },
  description:
    "Browse published solar distributors and installation companies.",
};

export default function Companies({ searchParams }) {
  return (
    <Suspense fallback={<GridSkeleton />}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}

async function Results({ searchParams }) {
  const { data, page, pages, search } = await listingPage(
    "/public/vendors",
    "/companies",
    searchParams,
  );
  return (
    <>
      <header className="energy-masthead mp-intro">
        <h1>Find solar businesses</h1>
        <p>Browse published solar distributors and installation companies.</p>
      </header>
      <SearchForm path="/companies" keyword={search} label="Search companies" />
      <div className="mp-row mp-results-bar">
        <strong>
          {data.total} {data.total === 1 ? "company" : "companies"}
        </strong>
        <ListingLink href="/vendors">Search by service area</ListingLink>
      </div>
      <div className="mp-grid">
        {data.items.map((company) => (
          <ListingCard key={company.id}>
            <h2>
              <ListingLink
                className="mp-listing-title"
                href={"/companies/" + company.id}
              >
                {company.name}
              </ListingLink>
            </h2>
            {company.city && <span className="mp-muted">{company.city}</span>}
            {company.description && <p>{company.description}</p>}
            <CompanyDirections company={company} />
          </ListingCard>
        ))}
      </div>
      {data.total === 0 && <p>No published businesses match this search.</p>}
      <ListingPages
        path="/companies"
        page={page}
        pages={pages}
        search={search}
      />
    </>
  );
}
