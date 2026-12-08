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
    <>
      <header className="energy-masthead mp-intro">
        <h1>Solar products and equipment</h1>
        <p>
          Confirm supplied specifications and quotation scope with the
          distributor.
        </p>
      </header>
      <SearchForm path="/catalogue" keyword={search} label="Search products" />
      <div className="mp-row mp-results-bar">
        <strong>
          {data.total} {data.total === 1 ? "product" : "products"}
        </strong>
        <ListingLink href="/search">Explore categories</ListingLink>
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
            <h2>
              <ListingLink
                className="mp-listing-title"
                href={"/products/" + product.id}
              >
                {product.name}
              </ListingLink>
            </h2>
            {product.brand && <span className="mp-muted">{product.brand}</span>}
            {product.description && <p>{product.description}</p>}
          </ListingCard>
        ))}
      </div>
      {data.total === 0 && <p>No published products match this search.</p>}
      <ListingPages
        path="/catalogue"
        page={page}
        pages={pages}
        search={search}
      />
    </>
  );
}
