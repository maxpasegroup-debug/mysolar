'use client';

import NextLink from 'next/link';
import { Search } from 'lucide-react';
import { Button, Card, CardBody, HeroUIProvider, Input, Link, Skeleton } from '@heroui/react';

export function MarketplaceProvider({ children }) {
  return <HeroUIProvider className="mp-frame">{children}</HeroUIProvider>;
}

function nativeLink(href) {
  return /^\/(?:catalogue|products|companies)(?:[/?]|$)/.test(href) ? { as: NextLink, prefetch: false } : { as: 'a' };
}

export function ActionLink({ href, children, className = 'mp-cta', ...props }) {
  const navigation = nativeLink(href);
  return <Button {...navigation} {...props} href={href} className={className}>{children}</Button>;
}

export function ListingLink({ href, children, className }) {
  const navigation = nativeLink(href);
  return <Link {...navigation} href={href} className={className}>{children}</Link>;
}

export function ListingCard({ children }) {
  return <Card as="article" shadow="none" className="mp-card">
    <CardBody className="mp-card-body">{children}</CardBody>
  </Card>;
}

export function SearchForm({ path, keyword, label }) {
  if (path === '/catalogue') return <form action={path} method="get" className="mp-catalogue-search" role="search">
    <Input name="search" type="search" maxLength={120} aria-label={label} placeholder={label} defaultValue={keyword}
      isClearable startContent={<Search size={20} aria-hidden="true" />} variant="flat" className="mp-search-field" />
    <Button type="submit" className="resource-action">Search</Button>
  </form>;
  return <form action={path} method="get" className="mp-search" role="search">
    <Input name="search" type="search" maxLength={120} label={label} defaultValue={keyword} isClearable
      labelPlacement="inside" variant="flat" className="mp-search-field" />
    <Button type="submit" className="mp-cta">Search</Button>
  </form>;
}

export function GridSkeleton() {
  return <div className="mp-grid" role="status" aria-label="Loading listings">
    {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="mp-placeholder"/>)}
  </div>;
}
