import 'server-only';

const companies = 'query Directory($filters:Filters!){ listing:companies(filters:$filters){ total page pageSize items { id name city description public_latitude public_longitude } } }';
const products = 'query Catalogue($filters:Filters!){ listing:products(filters:$filters){ total page pageSize categories { id discovery_key } items { id name brand description image_urls category_id category_name } } }';
const company = 'query Company($id:ID!){ listing:company(id:$id){ vendor { id name logo_url city description services service_areas public_email public_phone public_latitude public_longitude } } }';
const product = 'query Product($id:ID!){ listing:product(id:$id){ product { id name brand model description image_urls attributes category_name category_discovery_key } } }';

export function marketplaceQuery(path) {
  const [route, search] = path.split('?');
  const match = /^\/public\/(vendors|products)(?:\/([a-f\d-]{36}))?$/.exec(route);
  if (!match) throw new Error('Unknown public marketplace resource.');
  const [, type, id] = match;
  if (id) return {query:type === 'vendors' ? company : product, variables:{id}};
  const params = new URLSearchParams(search);
  const filters = {page:Number(params.get('page') || 1)};
  if (params.has('search')) filters.search = params.get('search');
  return {query:type === 'vendors' ? companies : products, variables:{filters}};
}
