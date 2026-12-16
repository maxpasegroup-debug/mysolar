import { pool, transaction } from '../db/pool.js';
import * as v from '../validation.js';
import * as input from '../marketplace/validation.js';
import {
  Bindings,
  areaMatch,
  districtAreaMatch,
  directoryAreaMatch,
  hasLocation,
  productFilter,
  paged,
  publishedProduct,
  filterCategories
} from '../marketplace/service.js';
import { HttpError } from '../errors.js';
import { publicBrand } from '../marketplace/presentation.js';
import { cityDistanceKm } from '../marketplace/city-distance.js';
import { districtAt } from '../marketplace/district-lookup.js';
import '../../shared/india-geography.js';
const productCardFields = 'p.*,raw.demo_price_paise,listing.offer_count,listing.offer_previews';
function productCardSource(bind, q) {
  const offer = ['o.product_id=p.id'];
  if (hasLocation(q)) offer.push(areaMatch(bind, q, 'o.company_id', 'o.coverage_labels'));
  if (q.price) offer.push(`o.price_mode=${bind.add(q.price)}`);
  if (q.availability) offer.push(`o.availability=${bind.add(q.availability)}`);
  if (q.service) offer.push(`${bind.add(q.service)}=ANY(v.services)`);
  return `FROM marketplace_products p JOIN catalogue_products raw ON raw.id=p.id CROSS JOIN LATERAL (
    SELECT count(*)::int AS offer_count,coalesce(jsonb_agg(preview ORDER BY preview->>'id') FILTER(WHERE n<=3),'[]') AS offer_previews FROM (
      SELECT jsonb_build_object('id',o.id,'company_id',o.company_id,'seller_name',v.name,'price_mode',o.price_mode,'price_paise',o.price_paise,'currency',o.currency,'price_unit',o.price_unit,'estimated',o.estimated,'tax_mode',o.tax_mode,'availability',o.availability,'updated_at',o.updated_at) AS preview,row_number() OVER(ORDER BY (o.price_mode='price_available') DESC,o.id) AS n
      FROM marketplace_offers o JOIN marketplace_vendors v ON v.id=o.company_id WHERE ${offer.join(' AND ')}
    ) eligible) listing`;
}

async function relatedProducts(db, product, { state, district, pin, area }) {
  if (product.kind !== 'product') return [];
  const bind = new Bindings(),
    location = { state, district, pin, area };
  const source = productCardSource(bind, location);
  const where = [`p.category_id=${bind.add(product.category_id)}`, `p.id<>${bind.add(product.id)}`];
  if (hasLocation(location)) where.push('listing.offer_count>0');
  const order = product.subcategory_id
    ? `(p.subcategory_id IS NOT DISTINCT FROM ${bind.add(product.subcategory_id)}) DESC,`
    : '';
  const { rows } = await db.query(
    `SELECT ${productCardFields} ${source}
    WHERE ${where.join(' AND ')} ORDER BY ${order}p.name,p.id LIMIT 4`,
    bind.values
  );
  return rows.map((item) => ({ ...item, category_discovery_key: product.category_discovery_key }));
}

// Availability is catalogue-wide, independent of the current results page.
// A published item also makes its parent and legacy discovery group browsable.
async function discoveryCategories(db, {page = 1, forProducts = false, selected = null} = {}) {
  const {rows} = await db.query(
    `WITH available AS (
       SELECT DISTINCT listed.id
       FROM marketplace_products p
       JOIN catalogue_categories source ON source.id=p.category_id
       CROSS JOIN LATERAL unnest(ARRAY[p.category_id,p.subcategory_id,source.discovery_category_id]) listed(id)
       WHERE listed.id IS NOT NULL
     )
     SELECT c.id,c.parent_id,c.slug,c.name,c.kind,c.attribute_schema,c.discovery_key,c.description,
            c.localized_names,c.localized_descriptions,c.display_order,available.id IS NOT NULL AS has_products
     FROM catalogue_categories c
     LEFT JOIN catalogue_categories parent ON parent.id=c.parent_id
     LEFT JOIN available ON available.id=c.id
     WHERE c.active AND (c.parent_id IS NULL OR parent.active)
       AND (NOT $1 OR c.parent_id IS NULL OR available.id IS NOT NULL OR c.id=$2)
     ORDER BY coalesce(parent.display_order,c.display_order),coalesce(parent.name,c.name),
              coalesce(c.parent_id,c.id),c.parent_id NULLS FIRST,c.display_order,c.name,c.id
     LIMIT 200 OFFSET $3`,
    [forProducts, selected, (page - 1) * 200]
  );
  return rows;
}

export async function findCategories(query = {}) {
  v.body(query, ['page'], []);
  const page = query.page === undefined ? 1 : input.integer(Number(query.page), 'page', 1, 10000);
  return { categories: await discoveryCategories(pool, {page}), page, pageSize: 200 };
}
export async function findProducts(query = {}) {
  const { pageSize = 20, ids, ...filters } = query;
  const size = input.integer(Number(pageSize), 'page size', 1, 20);
  const q = input.query(filters);
  if (ids !== undefined) {
    const values = v.text(ids, 'product ID list', 20 * 36 + 19).split(',');
    if (values.length > 20) throw new HttpError(400, 'PRODUCT_ID_LIMIT', 'Choose up to 20 products.');
    q.ids = values.map((value) => v.uuid(value.trim()).toLowerCase());
    if (new Set(q.ids).size !== q.ids.length)
      throw new HttpError(400, 'DUPLICATE_PRODUCT_ID', 'Choose different products.');
  }
  return transaction(async (db) => {
    const bind = new Bindings();
    const where = productFilter(bind, q);
    const result = await paged(
      db,
      productCardFields,
      productCardSource(bind, q),
      where,
      bind,
      q.page,
      undefined,
      size
    );
    const categories = await discoveryCategories(db, {forProducts:true, selected:q.category});
    return { ...result, categories, locationFiltered: hasLocation(q) };
  });
}
export async function findProductBrands(query = {}) {
  const { brand, ...filters } = input.query(query);
  const bind = new Bindings();
  const where = productFilter(bind, filters);
  // A partial brand is a literal substring here. Applying the filter still uses an exact match.
  const term = bind.add(input.normalize(brand));
  const { rows } = await pool.query(
    `SELECT min(btrim(p.brand)) AS brand
       FROM marketplace_products p JOIN catalogue_products raw ON raw.id=p.id
      WHERE ${where} AND btrim(p.brand) <> ''
        AND strpos(lower(btrim(p.brand)), ${term}) > 0
      GROUP BY lower(btrim(p.brand))
      ORDER BY strpos(lower(btrim(p.brand)), ${term}) = 1 DESC, lower(btrim(p.brand))
      LIMIT 8`,
    bind.values
  );
  return { brands: rows.map(row => row.brand) };
}

export async function compareProducts(query) {
  v.body(query, ['ids', 'state', 'district', 'pin', 'area'], ['ids']);
  const q = input.query(query, ['ids']),
    raw = query.ids.split(',');
  if (raw.length < 2 || raw.length > 3)
    throw new HttpError(400, 'COMPARE_LIMIT', 'Choose two or three products to compare.');
  const ids = raw.map((value) => v.uuid(value));
  if (new Set(ids).size !== ids.length)
    throw new HttpError(400, 'COMPARE_DUPLICATE', 'Choose different products to compare.');
  return transaction(async (db) => {
    const products = [];
    for (const id of ids) {
      const product = await publishedProduct(db, id);
      if (product.kind !== 'product')
        throw new HttpError(404, 'NOT_FOUND', 'Product comparison is available for published products only.');
      const bind = new Bindings(),
        where = [`o.product_id=${bind.add(id)}`];
      if (hasLocation(q)) where.push(areaMatch(bind, q, 'v.id', 'o.coverage_labels'));
      const offers = (
        await db.query(
          `SELECT o.*,v.name AS vendor_name FROM marketplace_offers o JOIN marketplace_vendors v ON v.id=o.company_id WHERE ${where.join(' AND ')} ORDER BY v.name,o.id LIMIT 20`,
          bind.values
        )
      ).rows;
      products.push({ product, offers });
    }
    return {
      products,
      locationFiltered: hasLocation(q),
      notice:
        'Product information and seller offers are supplied by their publishers. Prices are listing information, not a binding quotation; compare units, tax, coverage and included work.'
    };
  });
}
export async function findProduct(productId, query = {}) {
  const id = v.uuid(productId);
  const q = input.query(query);
  const page = q.page;
  return transaction(async (db) => {
    const product = await publishedProduct(db, id);
    const bind = new Bindings();
    const where = [`o.product_id=${bind.add(id)}`];
    if (hasLocation(q)) where.push(areaMatch(bind, q, 'v.id', 'o.coverage_labels'));
    const offers = await paged(
      db,
      'o.*,v.name AS vendor_name,v.logo_url AS vendor_logo',
      'FROM marketplace_offers o JOIN marketplace_vendors v ON v.id=o.company_id',
      where.join(' AND '),
      bind,
      page,
      'v.name,o.id'
    );
    let listedOffer;
    if (offers.total > offers.pageSize) {
      listedOffer = (
        await db.query(
          `SELECT o.price_paise,o.price_unit,o.currency,o.estimated,v.name AS vendor_name
        FROM marketplace_offers o JOIN marketplace_vendors v ON v.id=o.company_id
        WHERE ${where.join(' AND ')} AND o.price_mode='price_available' ORDER BY o.id LIMIT 1`,
          bind.values
        )
      ).rows[0];
    } else {
      listedOffer = offers.items
        .filter((offer) => offer.price_mode === 'price_available')
        .sort((a, b) => a.id.localeCompare(b.id))[0];
    }
    return {
      product,
      offers,
      relatedProducts: await relatedProducts(db, product, q),
      listedOffer: listedOffer
        ? {
            price_paise: listedOffer.price_paise,
            price_unit: listedOffer.price_unit,
            currency: listedOffer.currency,
            estimated: listedOffer.estimated,
            vendor_name: listedOffer.vendor_name
          }
        : null
    };
  });
}
const companyFields = 'v.*,b.public_latitude,b.public_longitude';
const directorySource = 'FROM marketplace_vendors v JOIN company_branding b ON b.company_id=v.id';
const directoryFields = `${companyFields},(SELECT coalesce(json_agg(x),'[]') FROM (SELECT DISTINCT p.category_id AS id,p.category_name AS name FROM marketplace_offers o JOIN marketplace_products p ON p.id=o.product_id WHERE o.company_id=v.id LIMIT 30) x) AS offered_categories`;
function companySearch(bind, q) {
  const conditions = ['true'];
  if (q.search) {
    const text = bind.add(q.search);
    conditions.push(`(v.name ILIKE '%'||${text}||'%' OR v.description ILIKE '%'||${text}||'%')`);
  }
  if (q.service) conditions.push(`${bind.add(q.service)}=ANY(v.services)`);
  return conditions;
}
export async function findCompanies(query = {}) {
  const q = input.query(query);
  if (q.state && q.district) {
    const state = Object.keys(globalThis.IndiaGeography).find((name) => input.normalize(name) === q.state);
    if (!state || !globalThis.IndiaGeography[state].some((name) => input.normalize(name) === q.district))
      throw new HttpError(400, 'INVALID_LOCATION', 'Choose a valid State and its District.');
  }
  return transaction(async (db) => {
    const bind = new Bindings(),
      conditions = companySearch(bind, q);
    if (hasLocation(q)) conditions.push(directoryAreaMatch(bind, q));
    if (q.category || q.brand || q.price || q.kind || q.availability || q.sellers) {
      const offer = ['o.company_id=v.id'];
      if (q.category) {
        const key = bind.add(q.category);
        offer.push(
          `(p.category_id=${key} OR p.subcategory_id=${key} OR p.category_id IN (SELECT id FROM catalogue_categories WHERE discovery_category_id=${key} AND EXISTS(SELECT 1 FROM catalogue_categories root WHERE root.id=${key} AND root.active)))`
        );
      }
      if (q.brand) offer.push(`lower(p.brand)=${bind.add(input.normalize(q.brand))}`);
      if (q.price) offer.push(`o.price_mode=${bind.add(q.price)}`);
      if (q.availability) offer.push(`o.availability=${bind.add(q.availability)}`);
      if (q.kind) offer.push(`p.kind=${bind.add(q.kind)}`);
      if (hasLocation(q)) offer.push(directoryAreaMatch(bind, q, 'v.id', 'o.coverage_labels'));
      conditions.push(
        `EXISTS(SELECT 1 FROM marketplace_offers o JOIN marketplace_products p ON p.id=o.product_id WHERE ${offer.join(' AND ')})`
      );
    }
    const result = await paged(
      db,
      directoryFields,
      directorySource,
      conditions.join(' AND '),
      bind,
      q.page,
      'v.name,v.id'
    );
    return {
      ...result,
      items: result.items.map(publicBrand),
      categories: await filterCategories(db),
      locationMatch:
        hasLocation(q) && !q.pin && !(q.state && q.district)
          ? 'declared_only'
          : 'eligibility_requires_enquiry'
    };
  });
}
// The visitor’s coordinates are transient. Proximity uses city centres, independently of each company’s public map pin.
export async function findNearbyCompanies(body) {
  v.body(body, ['latitude', 'longitude', 'search', 'service', 'page'], ['latitude', 'longitude']);
  const { latitude, longitude, ...filters } = body;
  input.number(latitude, 'latitude', -90, 90);
  input.number(longitude, 'longitude', -180, 180);
  const q = input.query(filters),
    pageSize = 20;
  const location = districtAt(latitude, longitude);
  const output = { location, items: [], total: 0, page: q.page, pageSize };
  if (!location) return output;

  return transaction(async (db) => {
    const bind = new Bindings(),
      conditions = companySearch(bind, q);
    let coverage = 'false';
    if (location.state) {
      const state = bind.add(input.normalize(location.state));
      const scopes = ["(a.scope='state' AND a.district_key='')"];
      if (location.district)
        scopes.push(
          `(a.scope='district' AND a.district_key=${bind.add(input.normalize(location.district))})`
        );
      coverage = `EXISTS(SELECT 1 FROM company_service_areas a WHERE a.company_id=v.id AND a.state_key=${state} AND a.pin='' AND a.locality_key='' AND a.locality_reference_id IS NULL AND (${scopes.join(' OR ')}))`;
    }
    // Rank every published candidate before pagination. Fetch full branding and
    // product categories only for the twenty companies to be displayed.
    const { rows } = await db.query(
      `SELECT v.id,v.city,profile.state,profile.district,${coverage} AS covers
      FROM marketplace_vendors v JOIN company_profiles profile ON profile.company_id=v.id
      WHERE ${conditions.join(' AND ')} ORDER BY v.name,v.id`,
      bind.values
    );
    const ranked = [];
    for (const row of rows) {
      const distanceKm = cityDistanceKm(row, latitude, longitude);
      if (distanceKm !== null || row.covers) ranked.push({ id: row.id, distanceKm });
    }
    // SQL name/id order is retained for equal distances and coverage-only ties.
    ranked.sort((a, b) => (a.distanceKm ?? Number.MAX_VALUE) - (b.distanceKm ?? Number.MAX_VALUE));
    const page = ranked.slice((q.page - 1) * pageSize, q.page * pageSize);
    if (!page.length) return { ...output, total: ranked.length };
    const details = await db.query(
      `SELECT ${directoryFields} ${directorySource} WHERE v.id=ANY($1::uuid[])`,
      [page.map((row) => row.id)]
    );
    const byId = new Map(details.rows.map((row) => [row.id, row]));
    const items = [];
    for (const { id, distanceKm } of page) {
      if (byId.has(id))
        items.push({
          ...publicBrand(byId.get(id)),
          matchType: distanceKm === null ? 'coverage' : 'city',
          distanceKm: distanceKm === null ? null : Math.round(distanceKm * 10) / 10
        });
    }
    return { ...output, total: ranked.length, items };
  });
}
export async function findCompany(companyId, query = {}) {
  const id = v.uuid(companyId);
  v.body(query, ['page', 'search', 'category', 'state', 'district', 'pin', 'area'], []);
  const q = input.query(query),
    page = q.page;
  return transaction(async (db) => {
    const result = await db.query(`SELECT ${companyFields} ${directorySource} WHERE v.id=$1`, [id]);
    if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Published distributor profile not found.');
    const areas = await db.query(
      'SELECT scope,label,state,district,pin,locality FROM company_service_areas WHERE company_id=$1 ORDER BY label LIMIT 20',
      [id]
    );
    const bind = new Bindings(),
      where = [`o.company_id=${bind.add(id)}`];
    if (hasLocation(q)) where.push(areaMatch(bind, q, 'o.company_id', 'o.coverage_labels'));
    if (q.search) {
      const key = bind.add(q.search);
      where.push(
        `(p.name ILIKE '%'||${key}||'%' OR p.brand ILIKE '%'||${key}||'%' OR p.model ILIKE '%'||${key}||'%')`
      );
    }
    if (q.category) {
      const key = bind.add(q.category);
      where.push(`(p.category_id=${key} OR p.subcategory_id=${key})`);
    }
    const offers = await paged(
      db,
      'o.*,p.name AS product_name,p.brand,p.model,p.image_urls,p.kind,p.category_name',
      'FROM marketplace_offers o JOIN marketplace_products p ON p.id=o.product_id',
      where.join(' AND '),
      bind,
      page,
      'p.name,o.id'
    );
    // Reuse routing rules for declared areas; never run the owner-save validator on a public read.
    let verified = false;
    for (const area of areas.rows) {
      const b = new Bindings(),
        match = districtAreaMatch(
          b,
          { state: input.normalize(area.state), district: input.normalize(area.district) },
          'v.id',
          b.add([area.label]) + '::text[]'
        );
      if (
        (await db.query(`SELECT 1 FROM marketplace_vendors v WHERE v.id=${b.add(id)} AND ${match}`, b.values))
          .rowCount
      ) {
        verified = true;
        break;
      }
    }
    const quotationCoverage = {
      verified,
      message: verified
        ? 'Installation coverage will be checked before your request is sent.'
        : 'This company has not confirmed verified service coverage yet. Enter your installation location to check eligibility; a request is sent only if the match is verified.'
    };
    return {
      vendor: publicBrand(result.rows[0]),
      areas: areas.rows,
      quotationCoverage,
      offers,
      categories: await filterCategories(db)
    };
  });
}
