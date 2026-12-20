import {badInput, HttpError} from '../errors.js';
import {previewMenus} from '../../shared/business-preview.js';
import {menuMetrics, menuSamples, menuStatuses} from './business-menu.js';
import {canManagePreview, changePreviewRecord} from './preview-records.js';
import {indiaDay, shiftDay} from '../models/operations/work-reports.js';
import {requireBusiness} from './account-type.js';

const areas = ['sales', 'work', 'stock', 'team', 'booster', 'money'];
const prefix = 'overview-';
const days = 180;

// Generate the metrics together so, for example, web leads are a subset of
// leads and completed installations drive both dispatches and invoicing.
export function businessSamples(userId, endDay) {
  const series = Object.fromEntries(areas.map(area => [area, []]));
  let seed = parseInt(userId.slice(0, 8), 16);
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = (min, max) => min + Math.floor(random() * (max - min + 1));
  for (let i = 0; i < days; i++) {
    const date = shiftDay(endDay, i - days + 1);
    const weekday = new Date(date).getUTCDay();
    const demand = (weekday === 0 ? .48 : 1) * (1 + i / 460 + .19 * Math.sin(i / 6));
    const leads = Math.round(count(14, 27) * demand);
    const quotations = Math.round(leads * (.32 + random() * .34));
    const online = count(2, Math.ceil(leads * .62));
    const installations = count(1, Math.ceil(quotations / 2));
    const service = count(1, 6);
    const panels = installations * count(6, 11) + count(0, 5);
    const inverters = installations + count(0, 4);
    const batteries = count(1, installations * 2);
    series.sales.push({date, leads, quotations});
    series.work.push({date, installations, service});
    series.stock.push({date, panels, inverters, batteries});
    series.team.push({date, field: installations + service, sales: count(2, 8), support: count(1, 5)});
    series.booster.push({date, online, followups: count(1, online)});
    series.money.push({date,
      invoices: panels * 14500 + inverters * 25000 + batteries * 21000 + service * 1500,
      bills: panels * 10500 + inverters * 19000 + batteries * 15500
    });
  }
  return series;
}

// The caller holds the signed-in user's row lock. These snapshots share the
// isolated sample store, never company ledgers, employee or customer records.
export async function readBusinessPreview(db, user, menu) {
  requireBusiness(user);
  if (!user.email_verified_at) throw new HttpError(403, 'VERIFY_EMAIL', 'Verify your email to see sample charts.');
  if (menu !== undefined && (typeof menu !== 'string' || !Object.hasOwn(previewMenus, menu)))
    throw badInput('Choose a workspace preview.');
  const menus = menu ? [menu] : Object.keys(menuMetrics);
  const sections = [...areas.map(area => prefix + area), ...menus.map(key => 'menu-' + key)];
  const {rows} = await db.query(`SELECT section,records FROM private_demo_sections
    WHERE user_id=$1 AND view_name='owner' AND section=ANY($2::text[])`,
    [user.id, sections]);
  const saved = new Map(rows.map(row => [row.section, row.records]));
  const missing = [];
  if (areas.some(area => !saved.has(prefix + area))) {
    const endDay = rows[0]?.records.at(-1)?.date ?? (await indiaDay(db)).day;
    const samples = businessSamples(user.id, endDay);
    for (const area of areas) {
      const section = prefix + area;
      if (saved.has(section)) continue;
      saved.set(section, samples[area]);
      missing.push({section, records: samples[area]});
    }
  }
  const requested = menu ? [previewMenus[menu][1]] : areas;
  const series = Object.fromEntries(requested.map(area => [area, saved.get(prefix + area)]));
  for (const key of menus) {
    const section = 'menu-' + key;
    if (!saved.has(section)) {
      const records = menuSamples(key, series[previewMenus[key][1]]);
      saved.set(section, records);
      missing.push({section, records});
    }
    if (menuMetrics[key]) {
      // The daily axis stays fixed even when the owner removes a record.
      const daily = new Map(saved.get(section).map(row=>[row.date,menuMetrics[key](row)]));
      const empty = Object.fromEntries(Object.keys(menuMetrics[key]({amount:0})).map(field=>[field,0]));
      series[key] = series[previewMenus[key][1]].map(({date}) => ({date,...(daily.get(date) ?? empty)}));
    }
  }
  if (missing.length) {
    await db.query(`INSERT INTO private_demo_sections(user_id,view_name,section,records)
      SELECT $1,'owner',section,records FROM jsonb_to_recordset($2::jsonb)
      AS s(section text,records jsonb) ON CONFLICT DO NOTHING`, [user.id, JSON.stringify(missing)]);
  }
  if (!menu) return {sample:true,series};
  return {sample:true,series,records:saved.get('menu-' + menu),statuses:menuStatuses(menu),
    canManage:await canManagePreview(db,user)};
}

export async function changeBusinessPreview(db,user,menu,method,input) {
  if (typeof menu!=='string' || !Object.hasOwn(previewMenus,menu)) throw badInput('Choose a workspace preview.');
  await changePreviewRecord(db,user,'menu-'+menu,menuStatuses(menu),method,input);
  return readBusinessPreview(db,user,menu);
}
