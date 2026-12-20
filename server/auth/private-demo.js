import { HttpError } from '../errors.js';
import { choice } from '../validation.js';
import {canManagePreview, changePreviewRecord} from './preview-records.js';

const cities = ['Kochi','Kozhikode','Thrissur','Kottayam','Kollam','Kannur','Alappuzha','Palakkad','Munnar'];
const names = ['Sunleaf','Daybreak','Blue Horizon','Sunridge','Helio','Brightline','Everlight','Suncove','Rayfield','Solara','Lightwave','Sunrise'];
const products = ['3 kW rooftop system','5 kW hybrid installation','10 kW on-grid system','2 kW solar canopy','4 kW home system','6 kW commercial array'];
const parts = ['540 W solar panel','Hybrid inverter','Lithium battery','Mounting rail','DC cable','Smart meter'];
const people = ['Anu','Dev','Kiran','Nisha','Arun','Riya','Neha','Rohan','Meera','Vijay','Tara','Arjun'];
const pick = (list,i) => list[i % list.length];
const company = i => pick(names,i) + ' ' + pick(cities,i) + ' ' + pick(['Solar','Energy','Power'], Math.floor(i/36));
const person = i => pick(people,i) + ' ' + pick(['Das','Rao','Roy','Sen','Nair','Kumar','Paul','Bose','Shah'], i);
const project = i => pick(products,i);
const part = i => pick(parts,i);
export const sampleValues = {company, person, project, part, city: i => pick(cities,i)};
const section = (label, prefix, title, states, price = 0) => ({label,prefix,title,states,price});
const sales = {
  quotations: section('Quotations','QTN',project,['Sent','Accepted','Expired','In review'],125000),
  orders: section('Orders','ORD',project,['Confirmed','Processing','Delivered'],125000),
  projects: section('Projects','PRJ',project,['Site survey','Scheduled','Installing','Completed']),
  invoices: section('Invoices','INV',project,['Due','Paid','Overdue'],125000),
  service: section('Service requests','SRV',i=>pick(['Panel cleaning','Inverter check','Annual inspection','Battery service'],i),['Open','Scheduled','Resolved'])
};
const catalogue = {
  customer: {
    enquiries: section('Enquiries','ENQ',project,['New','Replied','Closed']),
    ...sales,
    notifications: section('Notifications','MSG',i=>pick(['Quotation received','Site visit scheduled','Order dispatched','Invoice available'],i),['Read','Unread'])
  },
  owner: {
    leads: section('Sales leads','LED',project,['New','Contacted','Qualified','Converted']),
    ...sales,
    inventory: section('Inventory','SKU',part,['In stock','Low stock','On order']),
    team: section('Employees','EMP',person,['Active','Invited','On leave'])
  },
  admin: {
    companies: section('Companies','ORG',company,['Pending','Approved','Returned','Rejected']),
    listings: section('Listings','LST',project,['Pending','Published','Returned']),
    products: section('Products','PRD',part,['Draft','Published','In review']),
    subscriptions: section('Subscriptions','SUB',company,['Trial','Active','Expired'],1499),
    reviews: section('Reviews','REV',company,['Pending','Approved','Rejected']),
    activity: section('Activity','LOG',i=>pick(['Listing submitted','Profile updated','Review completed','Product added'],i),['Recorded'])
  }
};
function snapshot(view, key, definition, now) {
  const {prefix,title,states,price} = definition;
  const records = Array.from({length:108}, (_,i) => ({
    ref: prefix + '-' + String(1001 + i),
    title: title(i),
    detail: key === 'team' ? pick(['Sales','Engineering','Service','Finance','Operations'],i)
      : title === company ? pick(['Distributor','Installer','Service provider'],i)
      : view === 'owner' && key !== 'inventory' ? person(i) : company(i),
    city: pick(cities,i),
    date: new Date(now - i * 86400000).toISOString().slice(0,10),
    status: pick(states,Math.floor(Math.pow(((i * 47) % 109)/109,1.5)*states.length)),
    amount: price ? price + (i % 6) * (price === 1499 ? 500 : 31500) : null
  }));
  return {view_name:view,section:key,records};
}

export async function readPrivateDemo(db,user,query) {
  if (!user.email_verified_at) throw new HttpError(403,'VERIFY_EMAIL','Verify your email to open the sample workspace.');
  const view = choice(query.view,Object.keys(catalogue),'dashboard');
  const definitions = catalogue[view];
  const keys = Object.keys(definitions);
  const section = choice(query.section ?? keys[0],keys,'section');
  const readSections = async () => (await db.query(`SELECT section,jsonb_array_length(records) AS count,
    CASE WHEN section=$3 THEN records END AS items FROM private_demo_sections
    WHERE user_id=$1 AND view_name=$2 AND section=ANY($4::text[])`, [user.id,view,section,keys])).rows;
  let rows = await readSections();
  // The route holds the signed-in user's row lock throughout this transaction.
  const existing = new Set(rows.map(row => row.section));
  const missing = keys.filter(key => !existing.has(key));
  if (missing.length) {
    const now = Date.now();
    const snapshots = missing.map(key => snapshot(view,key,definitions[key],now));
    await db.query(`INSERT INTO private_demo_sections(user_id,view_name,section,records)
      SELECT $1,view_name,section,records FROM jsonb_to_recordset($2::jsonb)
      AS r(view_name text,section text,records jsonb) ON CONFLICT DO NOTHING`, [user.id,JSON.stringify(snapshots)]);
    rows = await readSections();
  }
  const items = rows.find(row=>row.section===section)?.items;
  if (!items) throw new HttpError(409,'DEMO_REFRESH','Refresh the page to prepare your private demo.');
  return {view,section,items,statuses:definitions[section].states,canManage:view==='owner' && await canManagePreview(db,user),
    sections:keys.map(id=>({id,label:definitions[id].label,count:rows.find(row=>row.section===id)?.count ?? 0}))};
}

export async function changePrivateDemo(db,user,query,method,input) {
  choice(query.view,['owner'],'dashboard');
  const section=choice(query.section,Object.keys(catalogue.owner),'section');
  await changePreviewRecord(db,user,section,catalogue.owner[section].states,method,input);
  return readPrivateDemo(db,user,query);
}

const allowed = new Set([
  'GET /auth/session','GET /auth/private-demo','GET /auth/security',
  'PATCH /auth/private-demo','DELETE /auth/private-demo',
  ...['logout','logout-all','verification/request','verification/confirm','password/change',
    'mfa/setup','mfa/confirm','mfa/step-up','mfa/disable'].map(path=>'POST /auth/'+path)
]);
export function restrictPrivateDemo(req,res,next) {
  if (req.session?.private_demo && !allowed.has(req.method+' '+req.path)) {
    throw new HttpError(403,'PRIVATE_DEMO','This private demo only supports sample records.');
  }
  next();
}
