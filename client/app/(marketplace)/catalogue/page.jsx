import { ArrowUpRight, SearchX, PackageOpen } from "lucide-react";
import { Suspense } from "react";
import { ProductPicture } from "../../../components/ui/product-gallery";
import {
  GridSkeleton,
  ListingCard,
  ListingLink,
  SearchForm,
} from "../../../components/marketplace/controls";
import { ListingPages } from "../../../components/marketplace/listing-pages";
import { listingPage } from "../../../components/marketplace/listing-query";

export const metadata = {
  title: "Solar products and equipment",
  alternates: { canonical: "/catalogue" },
  description:
    "Browse published solar product specifications and seller listings.",
};

export default function Catalogue({ searchParams }) {
  return (
    <Suspense fallback={<GridSkeleton />}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}

async function Results({ searchParams }) {
  const { data, page, pages, search } = await listingPage(
    "/public/products",
    "/catalogue",
    searchParams,
  );
  const categories = new Map(
    data.categories.map((category) => [category.id, category]),
  );
  return (
    <div className="mp-catalogue">
      <header className="resource-hero resource-catalogue">
        <div className="resource-intro">
          <span className="resource-label">Public catalogue</span>
          <h1>Solar products and equipment</h1>
          <p>Confirm supplied specifications and quotation scope with the distributor.</p>
          <SearchForm key={search} path="/catalogue" keyword={search} label="Search products" />
        </div>
        <div className="resource-art" aria-hidden="true" />
      </header>
      <div className="mp-row mp-results-bar">
        <strong>
          {data.total} {data.total === 1 ? "product" : "products"}
        </strong>
        <ListingLink href="/search">Explore categories <ArrowUpRight size={18} aria-hidden="true" /></ListingLink>
      </div>
      <div className="mp-grid">
        {data.items.map((product) => (
          <ListingCard key={product.id}>
            <div className="cd-shop-photo mp-product-preview">
              <ProductPicture
                product={product}
                category={categories.get(product.category_id)}
              />
            </div>
            {product.brand && <span className="mp-muted">{product.brand}</span>}
            <h2>
              <ListingLink
                className="mp-listing-title"
                href={"/products/" + product.id}
              >
                {product.name}
                <ArrowUpRight size={20} aria-hidden="true" />
              </ListingLink>
            </h2>
            {product.description && <p>{product.description}</p>}
          </ListingCard>
        ))}
      </div>
      {data.total === 0 && (
        <section className="mp-empty">
          {search ? <SearchX size={32} aria-hidden="true" /> : <PackageOpen size={32} aria-hidden="true" />}
          <h2>{search ? "No published products match this search." : "No published products are available."}</h2>
          {search ? (
            <ListingLink href="/catalogue">Clear search</ListingLink>
          ) : (
            <ListingLink href="/solar-basics">Learn solar</ListingLink>
          )}
        </section>
      )}
      <ListingPages
        path="/catalogue"
        page={page}
        pages={pages}
        search={search}
      />
    </div>
  );
}
