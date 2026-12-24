import { randomUUID, createHash } from "node:crypto";
import { movement } from "../server/operations/core.js";
import { items } from "../server/purchase/service.js";
import { reminders } from "../server/automation/catalogue.js";
import { audit } from "../server/db/pool.js";

export async function seedSalesExamples(db, companyId, ownerId) {
  const ctx = { companyId, userId: ownerId };
  for (const kind of Object.keys(reminders)) {
    await db.query(
      `INSERT INTO automation_rules(id,company_id,kind,enabled,customers,hour_ist,lead_days,reason)
      VALUES ($1,$2,$3,false,false,10,0,'Local demo rule')`,
      [randomUUID(), companyId, kind],
    );
  }
  const { rows } = await db.query(
    `SELECT DISTINCT ON (quotation_id) id,reference,tax_mode,delivery_paise,installation_paise,charges_tax_rate,
    included,excluded,warranty,timeframe,payment_terms,assumptions,installation_scope,estimated
    FROM quotation_versions WHERE company_id=$1 ORDER BY quotation_id,version DESC`,
    [companyId],
  );
  for (const { id, reference, ...quote } of rows) {
    await db.query(
      "INSERT INTO quotation_templates(id,company_id,name,quote,items,created_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        randomUUID(),
        companyId,
        "Solar specification " + reference,
        quote,
        JSON.stringify(await items(db, id)),
        ownerId,
      ],
    );
    const message = "Sales Booster request: Demo campaign " + reference;
    await db.query(
      `INSERT INTO white_label_requests(id,company_id,user_id,operation_key,fingerprint,message,contact_preference,request_kind)
      VALUES ($1,$2,$3,$4,$5,$6,'email','sales_booster')`,
      [
        randomUUID(),
        companyId,
        ownerId,
        randomUUID(),
        createHash("sha256")
          .update(JSON.stringify([message, "email", ownerId]))
          .digest("hex"),
        message,
      ],
    );
  }
  const stock = await db.query(
    "SELECT id,sku FROM inventory_items WHERE company_id=$1 ORDER BY sku",
    [companyId],
  );
  for (const [index, item] of stock.rows.entries()) {
    await movement(db, ctx, {
      itemId: item.id,
      key: randomUUID(),
      kind: "opening",
      onHand: BigInt(10 + index) * 1000n,
      reason: "Local demo opening count",
      costReference: "Demo opening sheet " + item.sku,
    });
  }
  await db.query(
    `INSERT INTO automation_jobs(id,company_id,rule_id,rule_revision,kind,record_id,recipient_id,audience,occurrence,source_date,status,available_at,finished_at)
    SELECT gen_random_uuid(),t.company_id,r.id,r.revision,'task',t.id,t.assignee_id,'staff',t.due_date,t.due_date,'cancelled',now(),now()
    FROM business_tasks t JOIN automation_rules r ON r.company_id=t.company_id AND r.kind='task' WHERE t.company_id=$1`,
    [companyId],
  );
  await db.query(
    `INSERT INTO import_batches(id,company_id,user_id,kind,digest,rows)
    SELECT gen_random_uuid(),company_id,$2,'contacts',md5(id::text),jsonb_build_array(jsonb_build_object(
      'row',2,'status','ready','message','Demo import preview','data',jsonb_build_object('kind','business',
      'operationKey',gen_random_uuid(),'name','Extension of '||name,'email','extension-'||id||'@harbour-demo.example.invalid',
      'phone','','billingAddress','','serviceAddress',service_address)))
    FROM company_contacts WHERE company_id=$1 AND user_id IS NULL`,
    [companyId, ownerId],
  );
  const version = randomUUID();
  await db.query(
    `INSERT INTO website_versions(id,company_id,template,content,created_by)
    SELECT $1,$2,'clean',jsonb_build_object('title','Harbour Solar Studio','introduction','Solar installations in Kochi.',
    'about','Local demonstration storefront.','brand',to_jsonb(b)),$3 FROM company_branding b WHERE company_id=$2`,
    [version, companyId, ownerId],
  );
  await db.query(
    "INSERT INTO company_websites(company_id,draft_version_id) VALUES ($1,$2)",
    [companyId, version],
  );
  await audit(db, {
    actor: ownerId,
    company: companyId,
    target: companyId,
    action: "demo.role_showcase_sales_seeded",
  });
}
