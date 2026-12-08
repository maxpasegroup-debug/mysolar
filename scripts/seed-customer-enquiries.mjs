import { audit, pool, transaction } from '../server/db/pool.js';
import { definitionId, requireLocalDatabase } from './local-marketplace-seed.mjs';

// A topic at each site makes 120 example enquiries with useful search and category filters.
const topics = [
  ['solar-panels', 'Rooftop panel layout', 'Monocrystalline roof panels', 'rooftop_home', 8, 'panel', 'Allow room for the roof access path in the layout.'],
  ['batteries', 'Backup storage sizing', 'Lithium iron phosphate battery', 'product_only', 1, 'unit', 'Size the battery for essential lighting and a refrigerator.'],
  ['inverters', 'Hybrid inverter options', 'Hybrid inverter with battery input', 'product_only', 1, 'unit', 'Include the input limits and compatible battery voltages.'],
  ['solar-water-heating', 'Hot water system sizing', 'Evacuated-tube solar water heater', 'rooftop_home', 1, 'set', 'Compare storage capacity and the morning hot water recovery time.'],
  ['cables-protection', 'DC cable route', 'Weather-resistant solar DC cable', 'product_only', 30, 'metre', 'Allow for the cable run from the roof array to the inverter.'],
  ['rooftop-services', 'Rooftop site survey', 'Installation survey for a sloping roof', 'rooftop_home', 1, 'visit', 'Check roof access and measure the usable area before quoting.'],
  ['solar-pumps', 'Irrigation pump selection', 'Solar water pump and controller', 'commercial', 1, 'set', 'Include the expected flow rate and the recommended pumping head.'],
  ['mounting', 'Module mounting hardware', 'Aluminium rails and end clamps', 'product_only', 2, 'set', 'Specify the mounting profile and corrosion protection.'],
  ['maintenance', 'Annual system inspection', 'Inverter and rooftop array service', 'service', 1, 'visit', 'Include cleaning access and a performance check in the service plan.'],
  ['complete-solar-systems', 'Grid-tied system planning', 'Grid-connected solar kit', 'commercial', 3, 'kW', 'Break down equipment, installation and commissioning.']
];

// Public postal localities only. No personal street addresses or contact details are used.
const locations = [
  ['Kerala', 'Ernakulam', 'Fort Kochi', '682001'],
  ['Kerala', 'Kozhikode', 'Kozhikode', '673001'],
  ['Tamil Nadu', 'Chennai', 'Chennai', '600001'],
  ['Maharashtra', 'Pune', 'Pune', '411001'],
  ['Kerala', 'Kottayam', 'Kottayam', '686001'],
  ['Tamil Nadu', 'Coimbatore', 'Coimbatore', '641001'],
  ['Kerala', 'Thiruvananthapuram', 'Thiruvananthapuram', '695001'],
  ['Karnataka', 'Mysuru', 'Mysuru', '570001'],
  ['Kerala', 'Palakkad', 'Palakkad', '678001'],
  ['Tamil Nadu', 'Madurai', 'Madurai', '625001'],
  ['Kerala', 'Thrissur', 'Thrissur', '680001'],
  ['Telangana', 'Hyderabad', 'Hyderabad', '500001']
];

try {
  requireLocalDatabase();
  const added = await transaction(async db => {
    // Two local customers can have the same display name. Match the reserved demo mobile
    // and test email domain as well, and serialize reruns against the same customer.
    const { rows: [customer] } = await db.query(`SELECT u.id, u.display_name FROM users u
      JOIN mobile_credentials m ON m.user_id = u.id
      WHERE m.mobile = '+12025550164' AND u.display_name = 'Solar Test Customer'
        AND u.email LIKE '%@example.invalid' AND u.account_type = 'customer' AND u.status = 'active'
      FOR UPDATE OF u`);
    if (!customer) throw new Error('The local Solar Test Customer with the demo number ending in 0164 is required.');

    const { rows } = await db.query('SELECT id, slug FROM catalogue_categories WHERE active AND parent_id IS NULL');
    const categories = new Map(rows.map(row => [row.slug, row.id]));
    const asOf = Date.now();
    let count = 0;
    for (let site = 0; site < locations.length; site++) {
      for (const [index, topic] of topics.entries()) {
        const [slug, subject, item, project, quantity, unit, brief] = topic;
        const categoryId = categories.get(slug);
        if (!categoryId) throw new Error('Missing active catalogue category: ' + slug);
        const [state, district, locality, pin] = locations[(site + index) % locations.length];
        const key = 'customer-enquiry/' + customer.id + '/' + slug + '/' + pin;
        const id = definitionId(key);
        const ordinal = site * topics.length + index;
        const created = new Date(asOf - (ordinal + 1) * 16 * 3600000);
        const phase = (site + index) % 5;
        const status = phase === 2 ? 'closed' : phase === 4 ? 'cancelled' : 'submitted';
        const updated = status === 'submitted' ? created : new Date(created.getTime() + 8 * 3600000);
        const inserted = await db.query(`INSERT INTO customer_enquiries
          (id, customer_id, submission_key, title, requested_item, category_id, project_type, quantity, unit,
           state, district, locality, pin, address, requirements, contact_method, contact_snapshot, timeframe,
           distribution_mode, status, revision, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, '', $14, 'in_app', $15, $16,
                  'direct', $17, $18, $19, $20)
          ON CONFLICT (customer_id, submission_key) DO NOTHING`, [
          id, customer.id, definitionId(key + '/submission'), `${subject} · ${locality} (demo)`, item, categoryId,
          project, quantity, unit, state, district, locality, pin, brief, {name:customer.display_name, method:'in_app'},
          ['Within a month', 'Flexible', 'This quarter'][ordinal % 3], status, status === 'submitted' ? 1 : 2, created, updated
        ]);
        if (!inserted.rowCount) continue;
        count++;
        const events = [['submitted', created]];
        if (status !== 'submitted') events.push([status === 'closed' ? 'close' : 'cancel', updated]);
        for (const [action, timestamp] of events) {
          await db.query(`INSERT INTO enquiry_events (enquiry_id, actor_id, action, created_at)
            VALUES ($1, $2, $3, $4)`, [id, customer.id, action, timestamp]);
        }
        await audit(db, {actor:customer.id, action:'purchase.demo_enquiry_seeded', target:id, metadata:{source:'local_enquiries_seed'}});
      }
    }
    return count;
  });
  console.log(`Added ${added} sample enquiries to Solar Test Customer.`);
} finally {
  await pool.end();
}
