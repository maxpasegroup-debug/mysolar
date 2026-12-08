import { definitionId, ensureDemoUser, ensureSeedPublisher, insertDemoCompany, requireLocalDatabase } from './local-marketplace-seed.mjs';
import { audit, pool, transaction } from '../server/db/pool.js';

import { features } from '../server/commercial/policy.js';
import { publishable, terms } from '../server/commercial/validation.js';

// Generic reference configurations for the local demo catalogue.
// The final value is a synthetic INR rate per W, kW, Ah or other sizing measure.
const families = [
  ['solar-panels', 'Monocrystalline solar panel', 'W', [100,150,200,250,300,350,400,450], 'panel', 22],
  ['solar-panels', 'Bifacial solar panel', 'W', [400,420,440,460,480,500,550,600], 'panel', 27],
  ['inverters', 'Grid-tied string inverter', 'kW', [1,2,3,4,5,6,8,10], 'unit', 11800],
  ['inverters', 'Hybrid solar inverter', 'kW', [1,2,3,4,5,6,8,10], 'unit', 18600],
  ['batteries', '12 V deep-cycle AGM battery', 'Ah', [18,26,35,50,65,100,150,200], 'unit', 125],
  ['batteries', '12.8 V lithium iron phosphate battery', 'Ah', [20,30,40,50,75,100,150,200], 'unit', 205],
  ['complete-solar-systems', 'Grid-tied rooftop solar kit', 'kW', [1,2,3,4,5,6,8,10], 'set', 48500],
  ['complete-solar-systems', 'Hybrid rooftop solar kit', 'kW', [1,2,3,4,5,6,8,10], 'set', 72750],
  ['solar-water-heating', 'Evacuated-tube solar water heater', 'L', [100,125,150,200,250,300,400,500], 'set', 127],
  ['solar-water-heating', 'Flat-plate solar water heater', 'L', [100,125,150,200,250,300,400,500], 'set', 178],
  ['mounting', 'Aluminium module mounting rail', 'm', [1,1.2,1.5,1.8,2,2.4,3,4], 'unit', 390],
  ['mounting', 'Solar module end-clamp set', 'mm frame', [25,28,30,32,35,38,40,45], 'set', 6],
  ['cables-protection', 'Red solar DC cable', 'mm²', [2.5,4,6,10,16,25,35,50], 'metre', 17],
  ['cables-protection', 'Black solar DC cable', 'mm²', [2.5,4,6,10,16,25,35,50], 'metre', 17],
  ['solar-pumps', 'Submersible solar water pump', 'hp', [0.5,1,1.5,2,3,5,7.5,10], 'unit', 21500],
  ['solar-pumps', 'Surface solar water pump', 'hp', [0.5,1,1.5,2,3,5,7.5,10], 'unit', 17200],
];

const sellerId = definitionId('demo-distributor');
const ownerId = definitionId('demo-distributor-owner');
const demoName = 'MY SOLAR Demo Distributor';
const coverage = 'Ernakulam district, Kerala (demo)';
const demoReason = 'Local catalogue demo data. Fictional supplier and estimated prices.';

async function createDemoSeller(db, actor) {
  const email = 'demo-seller@seed.invalid';
  await ensureDemoUser(db,ownerId,email,demoName,'business');
  const created = await insertDemoCompany(db,actor,ownerId,{
    id:sellerId,name:demoName,city:'Kochi',state:'Kerala',district:'Ernakulam',email,
    description:demoReason,type:'distributor',services:[],coverage,reason:demoReason,
    membershipId:definitionId('demo-distributor-membership'),areaId:definitionId('demo-coverage')
  });
  if (!created) return;

  // Create only a local, zero-cost catalogue entitlement. Its plan is retired in
  // this transaction so it never appears among the plans available to customers.
  const plan = definitionId('demo-catalogue-plan'), version = definitionId('demo-catalogue-plan-version');
  const subscription = definitionId('demo-catalogue-subscription');
  const planTerms = terms({
    name:'Local demo catalogue',description:demoReason,price:'0',currency:'INR',taxMode:'exempt',taxRate:'0',
    interval:'annual',trialDays:0,effectiveFrom:new Date().toISOString(),effectiveTo:null,support:'',
    features:Object.fromEntries(Object.keys(features).map(key=>[key,['storefront','catalogue','crm','quotations'].includes(key)])),
    limits:{team:1,publishedOffers:null,siaDaily:0,siaMonthly:0}
  });
  publishable(planTerms);
  await db.query(`INSERT INTO commercial_plans(id,code,created_by) VALUES ($1,'local-catalogue-demo',$2)`,[plan,actor]);
  await db.query(`INSERT INTO commercial_plan_versions(id,plan_id,version,terms,created_by,reason)
    VALUES ($1,$2,1,$3,$4,$5)`,[version,plan,planTerms,actor,demoReason]);
  await db.query(`UPDATE commercial_plans SET current_version_id=$2,status='active' WHERE id=$1`,[plan,version]);
  await db.query(`INSERT INTO company_subscriptions
    (id,company_id,plan_id,plan_version_id,terms,setup_terms,settings_version_id,status,start_at,end_at,created_by,reason)
    SELECT $1,$2,$3,$4,$5,data->'setupFee',id,'active',now(),now()+interval '10 years',$6,$7
    FROM commercial_settings_versions WHERE effective_at<=now() ORDER BY effective_at DESC,id DESC LIMIT 1`,
    [subscription,sellerId,plan,version,planTerms,actor,demoReason]);
  await db.query('INSERT INTO company_commercial_state(company_id,current_subscription_id) VALUES ($1,$2)',[sellerId,subscription]);
  await db.query(`INSERT INTO commercial_subscription_events(company_id,subscription_id,actor_id,action,new_values,reason)
    VALUES ($1,$2,$3,'assigned','{"status":"active","activationSource":"manual_administration"}',$4)`,[sellerId,subscription,actor,demoReason]);
  await db.query(`UPDATE commercial_plans SET status='inactive',revision=revision+1 WHERE id=$1`,[plan]);
}

async function addDemoOffers(db, actor, productIds) {
  await createDemoSeller(db,actor);
  const offerIds = productIds.map(id=>definitionId('demo-offer/'+id));
  const inserted = await db.query(`INSERT INTO distributor_offers
    (id,company_id,product_id,price_mode,price_paise,price_unit,estimated,availability,minimum_order,
     coverage_labels,public_terms,terms_confirmed,status,published,approved_revision,approved_product_revision,
     reviewed_by,reviewed_at,created_by)
    SELECT seed.offer_id,$3,p.id,'price_available',p.demo_price_paise,p.unit,true,'on_request',1,
           ARRAY[$4::text],$5,true,'approved',true,1,p.revision,$6,now(),$7
      FROM unnest($1::uuid[],$2::uuid[]) AS seed(product_id,offer_id)
      JOIN catalogue_products p ON p.id=seed.product_id AND p.created_by=$6 AND p.demo_price_paise IS NOT NULL
      JOIN marketplace_products published ON published.id=p.id
     WHERE commercial_public_allowed($3,'catalogue') AND EXISTS (SELECT 1 FROM marketplace_vendors WHERE id=$3)
    ON CONFLICT(company_id,product_id) DO NOTHING RETURNING id,approved_product_revision`,
    [productIds,offerIds,sellerId,coverage,demoReason,actor,ownerId]);

  for (const row of inserted.rows) {
    await db.query(`INSERT INTO offer_reviews(offer_id,company_id,actor_user_id,previous_state,new_state,reason,offer_revision,product_revision)
      VALUES ($1,$2,$3,'pending','approved',$4,1,$5)`,[row.id,sellerId,actor,demoReason,row.approved_product_revision]);
    await audit(db,{actor:ownerId,company:sellerId,action:'offer.publish',target:row.id,metadata:{revision:1,source:'local_catalogue_seed'}});
  }
  return inserted.rowCount;
}

try {
  requireLocalDatabase();
  const inserted = await transaction(async db => {
    const actor = await ensureSeedPublisher(db);
    const categories = new Map((await db.query(`SELECT id,slug,revision FROM catalogue_categories
      WHERE active AND kind='product' AND parent_id IS NULL FOR SHARE`)).rows.map(category=>[category.slug,category]));
    const productIds = [];
    let count = 0, priced = 0;
    for (const [slug,family,measure,sizes,unit,demoRate] of families) {
      const category = categories.get(slug);
      if (!category) throw new Error('Missing active catalogue category: ' + slug);
      for (const size of sizes) {
        const name = `${family} · ${size} ${measure}`;
        const id = definitionId(name);
        productIds.push(id);
        const attributes = slug==='solar-panels' ? {rated_watts:size} : slug==='inverters' ? {capacity_kw:size} : slug==='batteries' ? {capacity_ah:size} : {};
        const result = await db.query(`INSERT INTO catalogue_products
          (id,category_id,name,description,attributes,unit,source_note,status,public_visible,schema_revision,created_by,published_by,published_at)
          VALUES ($1,$2,$3,$4,$5,$6,'MY SOLAR generic reference catalogue','published',true,$7,$8,$8,now()) ON CONFLICT (id) DO NOTHING`,
          [id,category.id,name,`Generic ${size} ${measure} configuration of ${family.toLowerCase()}.`,attributes,unit,category.revision,actor]);
        const pricePaise = Math.round(size * demoRate * 100);
        const priceUpdate = await db.query(`UPDATE catalogue_products SET demo_price_paise=$2
          WHERE id=$1 AND created_by=$3 AND demo_price_paise IS DISTINCT FROM $2`, [id,pricePaise,actor]);
        priced += priceUpdate.rowCount;
        if (result.rowCount) {
          count++;
          await audit(db,{actor,action:'catalogue.definition_created',target:id,metadata:{status:'published',visible:true,revision:1}});
        }
      }
    }
    const offers = await addDemoOffers(db,actor,productIds);
    return {count,priced,offers};
  });
  console.log(`Added ${inserted.count} reference products and updated ${inserted.priced} demo prices. Added ${inserted.offers} local demo seller offers.`);
} finally {
  await pool.end();
}
