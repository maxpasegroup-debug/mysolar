import { quote } from '../server/purchase/validation.js';
import { milestoneCodes } from '../server/operations/project-coordination.js';
import { definitionId } from './local-marketplace-seed.mjs';

// Stage counts stop at planning. A confirmed installation window needs an active field crew.
const sites = [
  { name: 'Courtyard home', area: 'Kakkanad', kw: 3, stage: 3 },
  { name: 'Apartment common lighting', area: 'Edappally', kw: 5, stage: 2 },
  { name: 'Workshop roof', area: 'Kalamassery', kw: 8, stage: 1 },
  { name: 'Garden cottage', area: 'Thrippunithura', kw: 2, stage: 0 },
  { name: 'Corner shop', area: 'Aluva', kw: 4, stage: 2, hold: 'Awaiting the updated equipment layout.' },
  { name: 'Community reading room', area: 'Fort Kochi', kw: 3, stage: 1 },
  { name: 'Terrace extension', area: 'Palarivattom', kw: 2, stage: 0, pending: true },
  { name: 'Office annex', area: 'Vyttila', kw: 6, stage: 3 },
  { name: 'Daytime retail unit', area: 'Maradu', kw: 5, stage: 0, pending: true },
  { name: 'Riverside residence', area: 'Thevara', kw: 4, stage: 1, hold: 'Awaiting the revised roof drawing.' }
];
const day = 86_400_000;
const hour = day / 24;
const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const provenance = { source: 'local_customer_operations_seed' };
const progressNotes = [
  'The demo survey records the proposed array location.',
  'The demo project has a provisional array and inverter layout.',
  'The demo material list is documented under an external supply agreement.'
];

function orderTerms(site, reference, supplier, issuedAt) {
  const newLine = (description, quantity, unit, unitPrice) => ({
    productId: '', description, brand: '', model: '', specifications: '',
    quantity: String(quantity), unit, unitPrice: String(unitPrice), discount: '0', taxRate: '5'
  });
  const agreed = quote({
    revision: 1, reference, validUntil: localDate.format(issuedAt), estimated: false, taxMode: 'inclusive',
    items: [newLine('500 W photovoltaic module', site.kw * 2, 'panel', 10500),
      newLine(site.kw + ' kW grid-tied inverter', 1, 'unit', 11800 + 4200 * site.kw),
      newLine('Mounting, installation and handover', 1, 'project', 8000 + 2000 * site.kw)],
    delivery: '0', installation: '0', chargesTaxRate: '5',
    included: 'Supply of the listed modules, inverter and mounting kit.',
    excluded: 'Roof repairs and utility connection charges.',
    warranty: 'Demo workmanship cover for one year after handover.',
    timeframe: 'Installation window to be agreed after the site survey.',
    paymentTerms: 'See the linked sample invoice for the amount and due date.',
    assumptions: 'Fictional project for the local demonstration customer.',
    installationScope: 'Layout, mounting and commissioning for a ' + site.kw + ' kW rooftop system.'
  });
  const items = agreed.items.map(line => ({
    product_id: null, offer_id: null, offer_revision: null, product_snapshot: {}, offer_snapshot: {},
    description: line.description, brand: line.brand, model: line.model, specifications: line.specifications,
    quantity: line.quantity, unit: line.unit, unit_price_paise: line.unitPricePaise,
    discount_paise: line.discountPaise, tax_rate: line.taxRate, amounts: line.amounts
  }));
  return { source: 'agreed_line_items', items, quote: {
    id: null, reference, version: 1, tax_mode: agreed.taxMode, total_paise: agreed.totalPaise, totals: agreed.totals,
    delivery_paise: agreed.deliveryPaise, installation_paise: agreed.installationPaise, charges_tax_rate: agreed.chargesTaxRate,
    included: agreed.included, excluded: agreed.excluded, warranty: agreed.warranty, timeframe: agreed.timeframe,
    payment_terms: agreed.paymentTerms, assumptions: agreed.assumptions, installation_scope: agreed.installationScope,
    issuer_snapshot: { name: supplier }
  } };
}

async function addOrder(db, ctx, chain, site) {
  const { companyId, actorId, contactId, companyName } = ctx;
  const { key, suffix, orderId, start, address, expected } = chain;
  const reference = 'DEMO-ORD-' + suffix;
  const terms = orderTerms(site, reference, companyName, start);
  const { rowCount } = await db.query(`INSERT INTO business_orders
    (id,company_id,contact_id,reference,terms,total_paise,billing_address,service_address,expected_date,owner_id,
     status,acceptance_mode,agreement_reference,agreement_notes,confirmed_by,confirmed_at,revision,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,'external',$11,$12,$9,$13,$14,$15)`, [
    orderId, companyId, contactId, reference, terms, terms.quote.total_paise, address, expected, actorId,
    site.pending ? 'confirmed' : 'processing', 'DEMO-AGREEMENT-' + suffix,
    'Fictional offline agreement recorded for the local sample order.', new Date(start + 2 * hour),
    site.pending ? 3 : 4, new Date(start)
  ]);
  for (const [index, item] of terms.items.entries()) {
    await db.query(`INSERT INTO business_order_items
      (id,order_id,company_id,position,description,quantity_milli,unit,snapshot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [definitionId(key + '/item/' + index), orderId, companyId, index, item.description, Number(item.quantity) * 1000, item.unit, item]);
  }
  return { added: rowCount === 1, terms };
}

async function addProject(db, ctx, chain, site, terms) {
  const { companyId, actorId, contactId } = ctx;
  const { key, suffix, orderId, projectId, start, address, expected } = chain;
  const created = start + day;
  const status = site.pending ? 'pending' : site.hold ? 'on_hold' : 'active';
  const revision = site.pending ? 1 : 3 + site.stage + (site.hold ? 1 : 0);
  const scope = [terms.quote.installation_scope, terms.quote.included, 'Excludes: ' + terms.quote.excluded].join('\n');
  const equipment = terms.items.map(item => item.quantity + ' × ' + item.description).join('\n');
  const { rowCount } = await db.query(`INSERT INTO installation_projects
    (id,company_id,contact_id,order_id,reference,name,location,scope,equipment,capacity,manager_id,
     scheduled_date,status,revision,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
  [projectId, companyId, contactId, orderId, 'DEMO-PRJ-' + suffix, site.name + ' solar installation (demo)', address,
    scope, equipment, site.kw + ' kW', actorId, expected, status, revision, new Date(created)]);
  await db.query('INSERT INTO project_assignments(project_id,company_id,user_id) VALUES ($1,$2,$3)', [projectId, companyId, actorId]);

  if (site.stage >= 1) {
    const surveyId = definitionId(key + '/survey');
    await db.query(`INSERT INTO site_surveys
      (id,company_id,project_id,assessed_on,roof_type,usable_area,shading,roof_condition,electrical_notes,recorded_by,created_at)
      VALUES ($1,$2,$3,$4,'Concrete terrace',$5,'Light morning shading','Sample site observations recorded',
        'Proposed inverter location is beside the meter room.',$6,$7)`, [surveyId, companyId, projectId,
      localDate.format(created + day), site.kw * 8 + ' m² (demo)', actorId, new Date(created + day)]);
  }
  if (site.stage >= 3) {
    await db.query(`UPDATE project_installation_controls SET materials_mode='external',materials_reference=$1
      WHERE project_id=$2 AND company_id=$3`, ['DEMO-SUPPLY-' + suffix, projectId, companyId]);
  }
  for (const [index, code] of milestoneCodes.entries()) {
    const done = index < site.stage;
    const current = !site.pending && index === site.stage;
    const status = done ? 'done' : current ? (site.hold ? 'blocked' : 'in_progress') : 'pending';
    const updated = done || current ? new Date(created + (index + 1) * day + hour) : null;
    const notes = done ? progressNotes[index] : current ? (site.hold || 'Planning this stage with the demo supplier.') : '';
    await db.query(`INSERT INTO project_milestones (project_id,company_id,code,title,position,status,notes,evidence_reference,
        updated_by,updated_at,completed_at,blocker_reason,evidence_required,field_editable)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, [
      projectId, companyId, code, code[0].toUpperCase() + code.slice(1), (index + 1) * 10, status, notes,
      done ? 'DEMO-' + code.toUpperCase() + '-' + suffix : '', updated ? actorId : null, updated, done ? updated : null,
      current && site.hold ? site.hold : '', ['inspection','commissioning','handover'].includes(code), ['survey','installation'].includes(code)
    ]);
  }
  return rowCount === 1;
}

async function addHistory(db, ctx, chain, site) {
  const { orderId, projectId, start } = chain;
  const events = [
    [orderId, 'orders', 'drafted', start, 'Demo commercial terms recorded.', false],
    [orderId, 'orders', 'request_confirmation', start + hour, 'Sample order prepared for agreement review.', true],
    [orderId, 'orders', 'confirm', start + 2 * hour, 'Fictional external agreement recorded.', true],
    [projectId, 'projects', 'created', start + day, 'Sample installation project opened.', false]
  ];
  if (!site.pending) {
    events.push([orderId, 'orders', 'processing', start + 3 * hour, 'Preparing the sample equipment order.', true],
      [projectId, 'projects', 'active', start + day + hour, 'Planning the sample installation.', true]);
  }
  if (site.hold) events.push([projectId, 'projects', 'on_hold', start + (site.stage + 2) * day + 2 * hour, site.hold, true]);
  for (const [id, kind, action, at, notes, visible] of events) {
    await db.query(`INSERT INTO operations_events(company_id,record_type,record_id,action,actor_id,notes,customer_visible,metadata,created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [ctx.companyId, kind, id, action, ctx.actorId, notes, visible, provenance, new Date(at)]);
  }
}

export async function seedOrdersAndProjects(db, ctx) {
  const { customer, companyId, contactId, city } = ctx;
  const { rows: [{ as_of: asOf }] } = await db.query('SELECT now() AS as_of');
  const chains = [];
  for (let index = 0; index < (ctx.siteCount ?? sites.length); index++) {
    const site = sites[index % sites.length];
    const number = index + 1;
    const key = 'customer-operations/' + customer.id + '/' + companyId + '/' + number;
    const orderId = definitionId(key + '/order'), projectId = definitionId(key + '/project');
    const { rows: [existing] } = await db.query(`SELECT p.id AS project_id FROM business_orders o
      LEFT JOIN installation_projects p ON p.order_id=o.id AND p.company_id=o.company_id AND p.contact_id=o.contact_id
      WHERE o.id=$1 AND o.company_id=$2 AND o.contact_id=$3 AND EXISTS
        (SELECT 1 FROM operations_events ev WHERE ev.company_id=o.company_id AND ev.record_id=o.id
          AND ev.record_type='orders' AND ev.action='drafted' AND ev.metadata=$4)`, [orderId, companyId, contactId, provenance]);
    if (existing) {
      if (existing.project_id !== projectId) throw new Error('The existing demo order has a different installation project.');
      chains.push({ number, orderId, projectId, orderAdded:false, projectAdded:false });
      continue;
    }
    const chain = { key, orderId, projectId, suffix:String(number).padStart(3, '0'),
      start:asOf.getTime() - (15 + number) * day,
      expected:localDate.format(asOf.getTime() + (site.pending ? 30 : 14) * day),
      address:site.name + ' (demo), ' + site.area + ', ' + city + ', Ernakulam, Kerala' };
    const order = await addOrder(db, ctx, chain, site);
    const projectAdded = await addProject(db, ctx, chain, site, order.terms);
    await addHistory(db, ctx, chain, site);
    chains.push({ number, orderId, projectId, orderAdded:order.added, projectAdded });
  }
  return chains;
}
