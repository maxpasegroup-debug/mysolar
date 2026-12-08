import { Fragment } from 'react';
import { ProductGallery } from '../../../../components/ui/product-gallery';
import { ActionLink, ListingCard, ListingLink } from '../../../../components/marketplace/controls';
import { publishedListing } from '../../../../components/marketplace/listing-query';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { product } = await publishedListing('/public/products', slug);
  return { title: product.name, description: product.description || 'Published product information supplied to MY SOLAR.', alternates: { canonical: '/products/' + slug } };
}

export default async function Product({ params }) {
  const { slug } = await params;
  const { product } = await publishedListing('/public/products', slug);
  const attributes = Object.entries(product.attributes || {});
  return <>
    <ListingLink className="mp-back" href="/catalogue">Solar products and equipment</ListingLink>
    <div className="mp-section">
      <header className="energy-masthead">
        <h1>{product.name}</h1>
        {(product.brand || product.model) && <p>{[product.brand, product.model].filter(Boolean).join(' · ')}</p>}
      </header>
      {product.description && <p className="mp-description">{product.description}</p>}
      <ProductGallery product={product} language="en"/>
      {!!attributes.length && <ListingCard><h2>Supplied specifications</h2><dl className="mp-dl">
        {attributes.map(([key, value]) => <Fragment key={key}>
          <dt>{key.replaceAll('_', ' ')}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd>
        </Fragment>)}
      </dl></ListingCard>}
      <p className="mp-footnote">Specifications and warranty statements come from the publisher. Confirm suitability and availability with the distributor.</p>
      <div><ActionLink href={'/product?id=' + product.id}>See offers and request a quotation</ActionLink></div>
    </div>
  </>;
}
