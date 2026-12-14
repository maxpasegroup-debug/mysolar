import { pathToFileURL } from 'node:url';
import { audit, pool, transaction } from '../server/db/pool.js';
import { normalize } from '../server/marketplace/validation.js';
import { insertItems } from '../server/models/purchase/company.js';
import { eligibleRecipients } from '../server/purchase/service.js';
import { quote } from '../server/purchase/validation.js';
import { demoCompanyLocations } from './demo-company-locations.mjs';
import { definitionId, requireLocalDatabase } from './local-marketplace-seed.mjs';

const cities = ['Kochi', 'Kozhikode', 'Thrissur', 'Kollam', 'Palakkad', 'Kottayam', 'Chennai',
  'Coimbatore', 'Madurai', 'Pune', 'Nagpur', 'Surat', 'Jaipur'];
const sites = ['Family home', 'Apartment common areas', 'Neighbourhood shop', 'Small workshop'];
const services = {
  solar_panels: ['Rooftop panel supply', '450 W mono solar module', 'panel', 8950, 'Module layout drawings', 1200],
  inverters: ['Inverter upgrade', '3 kW hybrid inverter', 'unit', 26400, 'Configuration and handover', 1800],
  batteries: ['Battery backup', '2.56 kWh lithium storage module', 'unit', 32900, 'Battery compatibility check', 950],
  rooftop_installation: ['Rooftop installation', 'Rooftop array mounting and fitting', 'kW', 5400, 'Commissioning and handover', 2400],
  maintenance: ['Preventive maintenance', 'Array inspection and cleaning', 'visit', 1600, 'Inverter performance report', 750],
  energy_consultation: ['Solar design consultation', 'Site and shading assessment', 'visit', 2200, 'Energy yield and sizing report', 1400]
};
const hour = 3_600_000;
const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

function line(description, unit, quantity, price) {
  return { productId: '', description, brand: '', model: '', specifications: '',
    quantity: String(quantity), unit, unitPrice: String(price), discount: '0', taxRate: '5' };
}

export async function seedRequest(db, customer, owner, vendor, place, siteIndex, number, asOf, site = sites[siteIndex]) {
  const key = 'customer-quotation/' + customer.id + '/' + place.city + '/' + site;
  const enquiryId = definitionId(key);
  const threadId = definitionId(key + '/thread');
  const versionCount = number % 6 === 0 ? 2 : 1;
  // This importer owns only new deterministic threads. Preserve subsequent customer or seller actions.
  if ((await db.query(`SELECT 1 FROM enquiry_quotations q JOIN customer_enquiries e ON e.id=q.enquiry_id
    WHERE q.id=$1 AND e.id=$2 AND e.customer_id=$3 AND q.company_id=$4`, [threadId, enquiryId, customer.id, vendor.id])).rowCount) return 0;

  const service = vendor.services[(number + siteIndex) % vendor.services.length];
  const [name, item, unit, price, extra, extraPrice] = services[service];
  const title = `${name} · ${site}, ${place.city} (demo)`;
  const quantity = ['panel', 'kW'].includes(unit) ? 2 + siteIndex * 2 : 1 + siteIndex % 2;
  const created = asOf - (2 + number % 18) * 24 * hour;
  const finalIssue = created + (versionCount === 2 ? 30 : 6) * hour;
  const location = { state: normalize(place.state), district: normalize(place.district) };
  const [recipient] = await eligibleRecipients(db, { companyIds: [vendor.id], service, location });
  const contactSnapshot = { name: customer.display_name, method: 'in_app' };
  const customerSnapshot = { name: customer.display_name, title, address: '', state: place.state,
    district: place.district, pin: '', requested_item: item };
  const issuer = { name: vendor.name, public_email: vendor.public_email, public_phone: vendor.public_phone };

  await db.query(`INSERT INTO customer_enquiries
    (id, customer_id, submission_key, title, requested_item, quantity, unit, project_type, requested_service,
      state, district, locality, address, requirements, contact_method, contact_snapshot, timeframe,
      distribution_mode, status, revision, created_at, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'',$13,'in_app',$14,'Within a month',
      'direct','quotation_received',$15,$16,$17)`, [
    enquiryId, customer.id, definitionId(key + '/submission'), title, item, quantity, unit,
    siteIndex < 2 ? 'rooftop_home' : 'commercial', service, place.state, place.district, place.city,
    'Sample project. Please itemize the work and include the handover terms.', contactSnapshot,
    1 + versionCount, new Date(created), new Date(finalIssue)
  ]);
  await db.query(`INSERT INTO enquiry_recipients (enquiry_id, company_id, vendor_snapshot, created_at, viewed_at)
    VALUES ($1,$2,$3,$4,$5)`, [enquiryId, vendor.id, recipient, new Date(created), new Date(created + hour)]);
  await db.query('INSERT INTO enquiry_quotations (id,enquiry_id,company_id,created_at) VALUES ($1,$2,$3,$4)',
    [threadId, enquiryId, vendor.id, new Date(created + 3 * hour)]);
  const events = [];
  function event(action, actor, at, versionId = null) {
    events.push({ action, actor, at: new Date(at), company: action === 'submitted' ? null : vendor.id,
      version: versionId, visible: action !== 'quotation_drafted' });
  }
  event('submitted', customer.id, created);
  event('distributed', customer.id, created);
  event('distributor_viewed', owner, created + hour);

  let previousId = null;
  for (let version = 1; version <= versionCount; version++) {
    const id = definitionId(key + '/version/' + version);
    const issued = created + (version === 1 ? 6 : 30) * hour;
    const validDays = number % 5 === 2 ? 3 : 30;
    const validUntil = indiaDate.format(issued + validDays * 24 * hour);
    const reference = 'DEMO-Q-' + String(number).padStart(3, '0');
    const value = quote({
      revision: 1, reference, validUntil, taxMode: 'inclusive', estimated: true,
      items: [line(item, unit, quantity, price), line(extra, 'project', 1, extraPrice + (version - 1) * 250)],
      delivery: '0', installation: '0', chargesTaxRate: '5',
      included: item + ' and ' + extra.toLowerCase() + '.', excluded: 'Structural work and additional equipment.',
      warranty: 'Sample terms include a workmanship check within 30 days of handover.',
      timeframe: 'Within two weeks of site confirmation.', paymentTerms: 'Terms to be agreed before placing an order.',
      assumptions: 'Fictional quotation for the local Solar Test Customer.',
      installationScope: version === 2 ? 'Updated scope includes an additional handover session.' : 'Work is limited to the two listed items.'
    });

    const latest = version === versionCount;
    const status = !latest ? 'superseded' : number % 7 === 0 ? 'withdrawn' : 'sent';
    const viewed = latest && number % 3 === 0;
    await db.query(`INSERT INTO quotation_versions
      (id, quotation_id, enquiry_id, company_id, version, previous_id, reference, quote_date, valid_until,
       tax_mode, issuer_snapshot, customer_snapshot, included, excluded, warranty, timeframe, payment_terms,
       assumptions, installation_scope, delivery_paise, installation_paise, charges_tax_rate, total_paise, totals,
       estimated, status, revision, sent_at, viewed_at, created_by, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,
        $25,$26,$27,$28,$29,$30,$31)`, [
      id, threadId, enquiryId, vendor.id, version, previousId, value.reference, indiaDate.format(issued), value.validUntil,
      value.taxMode, issuer, customerSnapshot, value.included, value.excluded, value.warranty, value.timeframe, value.paymentTerms,
      value.assumptions, value.installationScope, value.deliveryPaise, value.installationPaise, value.chargesTaxRate,
      value.totalPaise, value.totals, value.estimated, status, status === 'sent' ? 2 : 3,
      new Date(issued), viewed ? new Date(issued + hour) : null, owner, new Date(issued - 3 * hour)
    ]);
    await insertItems(db, { companyId: vendor.id }, id, value.items);
    event('quotation_drafted', owner, issued - 3 * hour, id);
    event(version === 1 ? 'quotation_issued' : 'quotation_revised', owner, issued, id);
    if (viewed) event('quotation_viewed', customer.id, issued + hour, id);
    if (status === 'withdrawn') event('quotation_withdrawn', owner, issued + 2 * hour, id);
    previousId = id;
  }
  await db.query(`INSERT INTO enquiry_events (enquiry_id,company_id,actor_id,action,customer_visible,version_id,created_at)
    SELECT $1,x.company,x.actor,x.action,x.visible,x.version,x.at FROM jsonb_to_recordset($2) AS
      x(company uuid,actor uuid,action text,visible boolean,version uuid,at timestamptz) ORDER BY x.at`, [enquiryId, JSON.stringify(events)]);
  await audit(db, { actor: owner, company: vendor.id, action: 'purchase.demo_quotation_seeded', target: threadId,
    metadata: { source: 'local_quotations_seed', versions: versionCount } });
  return versionCount;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    requireLocalDatabase();
    const count = await transaction(async db => {
      // Scope and serialize this fixture by the reserved local account, even when another user shares its name.
      const { rows: [customer] } = await db.query(`SELECT u.id,u.display_name,now() AS as_of FROM users u
        JOIN mobile_credentials m ON m.user_id=u.id WHERE m.mobile='+12025550164' AND u.display_name='Solar Test Customer'
        AND u.email LIKE '%@example.invalid' AND u.account_type='customer' AND u.status='active' FOR UPDATE OF u`);
      if (!customer) throw new Error('The local Solar Test Customer with the demo number ending in 0164 is required.');
      const owner = definitionId('directory/owner');
      let added = 0;
      for (const [index, city] of cities.entries()) {
        const place = demoCompanyLocations.find(location => location.city === city);
        const company = definitionId(`directory/company/${place.state}/${place.district}/${city}`);
        const { rows: [vendor] } = await db.query(`SELECT v.id,v.name,v.public_email,v.public_phone,v.services
          FROM marketplace_vendors v JOIN companies c ON c.id=v.id JOIN company_memberships m ON m.company_id=c.id
          JOIN users u ON u.id=m.user_id JOIN company_sales_controls p ON p.company_id=c.id
          WHERE c.id=$1 AND c.created_by=$2 AND u.id=$2 AND u.email='directory-owner@seed.invalid'
            AND u.status='disabled' AND m.role_id='owner' AND m.status='active'
            AND NOT p.qualification_required AND NOT p.require_review`, [company, owner]);
        if (!vendor) throw new Error('The local directory demo seller for ' + city + ' is required. Run npm run db:seed:companies first.');
        for (const siteIndex of sites.keys()) {
          added += await seedRequest(db, customer, owner, vendor, place, siteIndex,
            index * sites.length + siteIndex + 1, customer.as_of.getTime());
        }
      }
      return added;
    });
    console.log(`Added ${count} sample quotation versions to Solar Test Customer.`);
  } finally {
    await pool.end();
  }
}
