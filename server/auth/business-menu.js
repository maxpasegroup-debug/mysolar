import {sampleValues} from './private-demo.js';

const {person, project, part, company, city} = sampleValues;
const cycle = (...values) => i => values[i % values.length];
const task = cycle('Site survey', 'Review quotation', 'Check mounting rails', 'Contact customer', 'Test inverter');
const event = cycle('Quotation sent', 'Order confirmed', 'Stock received', 'Visit scheduled', 'Invoice paid');
const role = cycle('Installer', 'Sales adviser', 'Electrician', 'Accountant', 'Service lead');
const report = cycle('Installation progress', 'Project review', 'Service summary', 'Team performance');
const web = cycle('Quote request', 'Product visit', 'Callback request', 'Contact form');
const quote = ['QTN', project, person, ['Sent','Accepted','In review','Expired'],125000];

// A section uses a reference prefix, two descriptive fields, statuses and
// optionally an INR amount. Nothing here identifies a real person or order.
const definitions = {
  customers: ['CUS', person, project, ['New','Active','Returning']],
  crm: ['CRM', person, project, ['Scheduled','Contacted','Converted','Overdue']],
  leads: ['ENQ', project, person, ['New','Replied','Qualified','Closed']],
  'marketplace-leads': ['WEB', person, project, ['Received','Contacted','Won']],
  import: ['IMP', i => 'Customer batch ' + (i+1), company, ['Imported','In review','Duplicates']],
  'quotation/new': quote,
  quotations: quote,
  templates: ['TPL', project, company, ['Draft','Published','Archived']],
  orders: ['ORD', project, person, ['Confirmed','Processing','Delivered'],148000],
  'sales-booster': ['BST', person, cycle('Referral','Search','Campaign'), ['New','Followed up','Converted']],
  inventory: ['SKU', part, i => (i * 17 % 60) + ' units', ['Available','Reserved','On order']],
  catalogue: ['PRD', part, company, ['Listed','Draft','Archived'],1800],
  offers: ['OFF', part, company, ['Active','Scheduled','Expired'],1540],
  procurement: ['PUR', part, company, ['Ordered','In transit','Received'],32500],
  suppliers: ['SUP', company, part, ['New','Preferred','Active']],
  tasks: ['TSK', task, person, ['To do','In progress','Completed']],
  field: ['FLD', task, person, ['Assigned','On site','Completed']],
  'work-reports': ['UPD', report, person, ['Draft','Submitted','Reviewed']],
  projects: ['PRJ', project, person, ['Survey','Scheduled','Installing','Completed']],
  equipment: ['EQP', part, project, ['Installed','In service','Replaced']],
  service: ['SRV', cycle('Panel cleaning','Inverter check','Inspection'), person, ['Open','Scheduled','Resolved']],
  'service-contracts': ['AMC', project, person, ['Active','Renewal due','Expired'],3600],
  automation: ['REM', task, person, ['Scheduled','Sent','Completed']],
  team: ['EMP', person, role, ['Active','On leave','Invited']],
  'public-profile': ['PRO', web, project, ['New','Contacted','Closed']],
  'service-areas': ['LOC', city, project, ['Covered','Planned','Under review']],
  accounts: ['INV', person, project, ['Paid','Due','Overdue'],126000],
  payables: ['BIL', company, part, ['Paid','Due','Overdue'],38000],
  reports: ['RPT', report, person, ['Draft','Ready','Reviewed']],
  audit: ['LOG', event, person, ['Sales','Operations','Finance']],
  partners: ['B2B', company, project, ['Pending','Active','Paused']],
  funding: ['FIN', person, cycle('Rooftop subsidy','Installation loan'), ['Filed','Under review','Approved'],42000],
  branding: ['BRD', cycle('Logo revision','Cover photo','Quotation header'), company, ['Draft','Approved','Published']],
  website: ['SITE', web, project, ['New','Replied','Closed']],
  'white-label': ['WHT', company, cycle('Custom domain','Landing page','Brand setup'), ['Requested','In progress','Ready']],
  notifications: ['NTF', event, company, ['New','Read','Archived']]
};

export const menuStatuses = menu => definitions[menu][3];

export function menuSamples(menu, daily) {
  const [prefix, title, detail, statuses, price] = definitions[menu];
  return daily.map(({date}, i) => {
    const index = (i * 47) % 181;
    return {
      date, ref: prefix + '-' + (1001 + i), title: title(index), detail: detail(index), city: city(index + 3),
      status: statuses[Math.floor((index / 181) ** 1.35 * statuses.length)],
      amount: price ? Math.round(price * (1 + index % 13 / 10)) : null
    };
  });
}

// Project the same dated samples shown in each menu. The overview only needs
// counts and rupee amounts, so it can omit customer names and record details.
export const menuMetrics = {
  customers: ({status}) => ({
    new: Number(status==='New'), active: Number(status==='Active'), returning: Number(status==='Returning')
  }),
  quotations: ({status,amount}) => ({quoted:amount, accepted:status==='Accepted' ? amount : 0}),
  orders: ({status,amount}) => ({
    delivered:status==='Delivered' ? amount : 0, pending:status==='Delivered' ? 0 : amount
  }),
  procurement: ({status,amount}) => ({
    ordered:status==='Ordered' ? amount : 0, transit:status==='In transit' ? amount : 0,
    received:status==='Received' ? amount : 0
  }),
  service: ({status}) => ({
    resolved: Number(status==='Resolved'), scheduled: Number(status==='Scheduled'), open: Number(status==='Open')
  }),
  payables: ({status,amount}) => ({
    unpaid:status==='Paid' ? 0 : amount, paid:status==='Paid' ? amount : 0
  })
};
