import { ActionLink } from './controls';
import { publicPageHref } from './listing-query';

export function ListingPages({ path, page, pages, search }) {
  if (pages === 1) return null;
  return <nav aria-label="Listing pages" className="mp-navigation">
    {page > 1 && <ActionLink className="mp-button" href={publicPageHref(path, page - 1, search)}>Previous</ActionLink>}
    <span aria-current="page">Page {page} of {pages}</span>
    {page < pages && <ActionLink className="mp-button" href={publicPageHref(path, page + 1, search)}>Next</ActionLink>}
  </nav>;
}
