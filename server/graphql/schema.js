import { buildSchema } from "graphql";
import * as discovery from "../models/discovery.js";
import { deliveryPinAt } from "../marketplace/delivery-pin-lookup.js";

export const schema = buildSchema(`
  scalar JSON
  input Filters {
    search: String, category: ID, brand: String, price: String, kind: String,
    state: String, district: String, pin: String, area: String, service: String,
    page: Int, availability: String, sellers: String
  }
  input NearbyInput { latitude: Float!, longitude: Float!, search: String, service: String, page: Int }
  type Region { state: String!, district: String! }
  type ServiceArea { scope: String, label: String!, state: String, district: String, pin: String, locality: String }
  type Category {
    id: ID!, name: String!, slug: String, parent_id: ID, kind: String,
    description: String, discovery_key: String, attribute_schema: JSON,
    localized_names: JSON, localized_descriptions: JSON, display_order: Int
  }
  type Categories { categories: [Category!]!, page: Int!, pageSize: Int! }
  type Company {
    id: ID!, name: String!, city: String, business_type: String, description: String,
    logo_url: String, primary_color: String, secondary_color: String, accent_color: String,
    accent_text: String, appearance: String, welcome_text: String, preferred_contact: String,
    public_email: String, public_phone: String, services: [String!], service_areas: [String!],
    rooftop_available: Boolean, offered_categories: [Category!], canonical_path: String,
    distanceKm: Float, matchType: String, public_latitude: Float, public_longitude: Float
  }
  type CompanyPage {
    items: [Company!]!, total: Int!, page: Int!, pageSize: Int!,
    categories: [Category!], locationMatch: String, location: Region
  }
  type Product {
    id: ID!, name: String!, brand: String, model: String, description: String, kind: String,
    category_id: ID, subcategory_id: ID, category_name: String, category_discovery_key: String,
    image_urls: [String!], attributes: JSON, unit: String, warranty: String,
    demo_price_paise: Float, offer_count: Int, offer_previews: [Offer!]
  }
  type Offer {
    id: ID, company_id: ID, product_id: ID, product_name: String, seller_name: String,
    vendor_name: String, vendor_logo: String, price_mode: String, price_paise: Float,
    price_unit: String, currency: String, estimated: Boolean, tax_mode: String,
    availability: String, coverage_labels: [String!], minimum_order: Float, public_terms: String
  }
  type OfferPage { items: [Offer!]!, total: Int!, page: Int!, pageSize: Int! }
  type ProductPage {
    items: [Product!]!, total: Int!, page: Int!, pageSize: Int!,
    categories: [Category!]!, locationFiltered: Boolean!
  }
  type ProductDetails { product: Product!, offers: OfferPage!, relatedProducts: [Product!]!, listedOffer: Offer }
  type QuotationCoverage { verified: Boolean!, message: String! }
  type CompanyDetails {
    vendor: Company!, areas: [ServiceArea!]!, offers: OfferPage!,
    quotationCoverage: QuotationCoverage!, categories: [Category!]!
  }
  type Query {
    categories(page: Int): Categories!
    products(filters: Filters, pageSize: Int, ids: [ID!]): ProductPage!
    product(id: ID!, filters: Filters): ProductDetails!
    companies(filters: Filters): CompanyPage!
    company(id: ID!, filters: Filters): CompanyDetails!
    nearbyCompanies(input: NearbyInput!): CompanyPage!
    deliveryPin(latitude: Float!, longitude: Float!): String
    """Original response for the directory's browser location search."""
    nearby(input: NearbyInput!): JSON!
    """Existing JSON workspace queries with their domain permission and tenant checks."""
    read(path: String!): JSON!
  }
`);

// Explicit null is an omitted optional GraphQL filter, just like an absent URL parameter.
function params(filters) {
  return Object.fromEntries(
    Object.entries(filters ?? {}).filter(([, value]) => value != null),
  );
}

export const queries = {
  categories: ({ page }) => discovery.findCategories(params({ page })),
  products: ({ filters, pageSize, ids }) =>
    discovery.findProducts(
      params({ ...filters, pageSize, ids: ids?.join(",") }),
    ),
  product: ({ id, filters }) => discovery.findProduct(id, params(filters)),
  companies: ({ filters }) => discovery.findCompanies(params(filters)),
  company: ({ id, filters }) => discovery.findCompany(id, params(filters)),
  nearbyCompanies: ({ input }) => discovery.findNearbyCompanies(params(input)),
  deliveryPin: ({ latitude, longitude }) => deliveryPinAt(latitude, longitude),
  nearby: ({ input }) => discovery.findNearbyCompanies(params(input)),
  read: ({ path }, context) => context.read(path),
};
