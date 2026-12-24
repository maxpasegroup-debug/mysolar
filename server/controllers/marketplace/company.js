import { randomUUID } from 'node:crypto';
import { withCompany } from '../../tenancy/context.js';
import { audit } from '../../db/pool.js';
import { markChanged, expectRevision, editable } from '../../setup/service.js';
import {
  Bindings,
  paged,
  publishedProduct,
  eligibleCompany,
  offerHistory
} from '../../marketplace/service.js';
import * as v from '../../validation.js';
import * as input from '../../marketplace/validation.js';
import { HttpError } from '../../errors.js';
import { reviewedCoverage } from '../../marketplace/coverage.js';

export async function getOfferTemplate(req, res) {
  v.body(req.query, ['productId']);
  const id = v.uuid(req.query.productId);
  res.json(
    await withCompany(req, 'offers.manage', async (db, ctx) => ({
      product: await publishedProduct(db, id),
      areas: (
        await db.query(
          'SELECT label FROM company_service_areas WHERE company_id=$1 ORDER BY label LIMIT 20',
          [ctx.companyId]
        )
      ).rows.map((a) => a.label),
      units: input.units,
      permissions: ctx.permissions
    }))
  );
}

export async function getOffers(req, res) {
  const filters = ['status', 'productIds'];
  v.body(req.query, ['search', 'page', ...filters], []);
  const q = input.query(req.query, filters);
  const status = req.query.status === undefined ? null :
    v.choice(req.query.status, ['draft', 'pending', 'approved', 'rejected', 'inactive', 'live'], 'offer status');
  // Match one catalogue page to this company's offers without a request per item.
  let productIds;
  if (req.query.productIds !== undefined) {
    const ids = req.query.productIds;
    if (typeof ids !== 'string' || ids.length > 739 || ids.split(',').length > 20)
      throw new HttpError(400, 'INVALID_INPUT', 'Choose up to 20 product IDs.');
    productIds = ids.split(',').map(id => v.uuid(id));
  }
  res.json(
    await withCompany(req, 'offers.read', async (db, ctx) => {
      const bind = new Bindings(),
        conditions = [`o.company_id=${bind.add(ctx.companyId)}`];
      const live = 'EXISTS (SELECT 1 FROM marketplace_offers m WHERE m.id=o.id AND m.company_id=o.company_id)';
      if (productIds) conditions.push(`o.product_id=ANY(${bind.add(productIds)}::uuid[])`);
      if (status === 'live') conditions.push(live);
      else if (status) conditions.push(`o.status=${bind.add(status)}`);
      if (q.search)
        conditions.push(`p.search_document @@ websearch_to_tsquery('simple',${bind.add(q.search)})`);
      const result = await paged(
        db,
        `o.id,o.product_id,o.distributor_sku,o.price_mode,o.price_paise,o.currency,o.price_unit,o.estimated,o.availability,o.status,o.published,o.revision,o.approved_product_revision,p.name AS product_name,p.brand,p.model,p.revision AS product_revision,p.status AS product_status,${live} AS live`,
        'FROM distributor_offers o JOIN catalogue_products p ON p.id=o.product_id',
        conditions.join(' AND '),
        bind,
        q.page,
        'o.updated_at DESC,o.id'
      );
      return { ...result, permissions: ctx.permissions, lifecycle: ctx.lifecycle };
    })
  );
}

export async function getOffersById(req, res) {
  const id = v.uuid(req.params.id);
  res.json(
    await withCompany(req, 'offers.read', async (db, ctx) => {
      const result = await db.query(
        'SELECT o.*,p.name AS product_name,p.unit AS product_unit,p.revision AS product_revision FROM distributor_offers o JOIN catalogue_products p ON p.id=o.product_id WHERE o.id=$1 AND o.company_id=$2',
        [id, ctx.companyId]
      );
      if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Offer not found.');
      const offer = result.rows[0];
      if (!ctx.permissions.includes('offers.manage')) delete offer.private_notes;
      const areas = (
        await db.query(
          'SELECT label FROM company_service_areas WHERE company_id=$1 ORDER BY label LIMIT 20',
          [ctx.companyId]
        )
      ).rows.map((a) => a.label);
      return {
        offer,
        areas,
        history: await offerHistory(db, ctx.companyId, id),
        permissions: ctx.permissions
      };
    })
  );
}
async function save(req, res, create) {
  const data = input.offer(req.body),
    id = create ? randomUUID() : v.uuid(req.params.id);
  if (data.taxRate !== null) input.decimal(data.taxRate, 'tax rate', 2, 0, 100);
  if (data.minimumOrder !== null) input.decimal(data.minimumOrder, 'minimum order', 3, 0.001, 999999999);
  res.status(create ? 201 : 200).json(
    await withCompany(req, 'offers.manage', async (db, ctx) => {
      if (
        create &&
        (
          await db.query('SELECT id FROM distributor_offers WHERE company_id=$1 AND product_id=$2', [
            ctx.companyId,
            data.productId
          ])
        ).rowCount
      )
        throw new HttpError(
          409,
          'OFFER_EXISTS',
          'Your company already has an offer for this definition. Open My offers to edit it.'
        );
      const old = create
        ? null
        : (
            await db.query('SELECT * FROM distributor_offers WHERE id=$1 AND company_id=$2 FOR UPDATE', [
              id,
              ctx.companyId
            ])
          ).rows[0];
      if (!create && !old) throw new HttpError(404, 'NOT_FOUND', 'Offer not found.');
      if (old) {
        expectRevision(old, data.revision);
        if (old.product_id !== data.productId)
          throw new HttpError(400, 'PRODUCT_IMMUTABLE', 'Create a separate offer to change the product.');
      }
      await db.query('SELECT id FROM catalogue_products WHERE id=$1 FOR SHARE', [data.productId]);
      if (create) await publishedProduct(db, data.productId);
      const areas = (
        await db.query('SELECT label FROM company_service_areas WHERE company_id=$1', [ctx.companyId])
      ).rows.map((a) => a.label);
      if (data.coverage.some((label) => !areas.includes(label)))
        throw new HttpError(
          400,
          'INVALID_COVERAGE',
          'Choose coverage from your company’s saved service areas.'
        );
      const values = [
        data.sku,
        data.priceMode,
        data.pricePaise,
        data.currency,
        data.priceUnit,
        data.estimated,
        data.taxMode,
        data.taxRate,
        data.availability,
        data.stockMaintained,
        data.stockQuantity,
        data.minimumOrder,
        data.coverage,
        data.terms,
        data.termsConfirmed,
        data.privateNotes
      ];
      if (create)
        await db.query(
          `INSERT INTO distributor_offers(distributor_sku,price_mode,price_paise,currency,price_unit,estimated,tax_mode,tax_rate,availability,stock_maintained,stock_quantity,minimum_order,coverage_labels,public_terms,terms_confirmed,private_notes,id,company_id,product_id,created_by) VALUES(${Array.from({ length: 20 }, (_, i) => `$${i + 1}`).join(',')})`,
          [...values, id, ctx.companyId, data.productId, ctx.userId]
        );
      else
        await db.query(
          `UPDATE distributor_offers SET distributor_sku=$1,price_mode=$2,price_paise=$3,currency=$4,price_unit=$5,estimated=$6,tax_mode=$7,tax_rate=$8,availability=$9,stock_maintained=$10,stock_quantity=$11,minimum_order=$12,coverage_labels=$13,public_terms=$14,terms_confirmed=$15,private_notes=$16,status='draft',published=false,approved_revision=NULL,approved_product_revision=NULL,reviewed_by=NULL,reviewed_at=NULL,revision=revision+1,updated_at=now() WHERE id=$17 AND company_id=$18`,
          [...values, id, ctx.companyId]
        );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: create ? 'offer.created' : 'offer.edited_unpublished',
        target: id,
        metadata: { productId: data.productId, revision: old ? old.revision + 1 : 1 }
      });
      return { id, message: 'Offer saved privately. Submit it for review before publication.' };
    })
  );
}

export async function postOffers(req, res) {
  return save(req, res, true);
}

export async function putOffersById(req, res) {
  return save(req, res, false);
}

export async function postOffersByIdActions(req, res) {
  const id = v.uuid(req.params.id);
  v.body(req.body, ['revision', 'action']);
  const revision = input.revision(req.body.revision),
    action = v.choice(req.body.action, ['submit', 'publish', 'unpublish', 'deactivate'], 'offer action');
  const permissions = {
    submit: 'offers.submit',
    publish: 'offers.publish',
    unpublish: 'offers.deactivate',
    deactivate: 'offers.deactivate'
  };
  res.json(
    await withCompany(req, permissions[action], async (db, ctx) => {
      const result = await db.query(
        'SELECT * FROM distributor_offers WHERE id=$1 AND company_id=$2 FOR UPDATE',
        [id, ctx.companyId]
      );
      if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Offer not found.');
      const offer = result.rows[0];
      expectRevision(offer, revision);
      if (['submit', 'publish'].includes(action)) {
        await eligibleCompany(db, ctx.companyId);
        await db.query('SELECT id FROM catalogue_products WHERE id=$1 FOR SHARE', [offer.product_id]);
        await publishedProduct(db, offer.product_id);
      }
      if (action === 'submit') {
        if (offer.status === 'pending')
          throw new HttpError(409, 'REVIEW_PENDING', 'This offer is already awaiting review.');
        await db.query(
          "UPDATE distributor_offers SET status='pending',published=false,approved_revision=NULL,approved_product_revision=NULL,reviewed_by=NULL,reviewed_at=NULL,revision=revision+1,updated_at=now() WHERE id=$1 AND company_id=$2",
          [id, ctx.companyId]
        );
      }
      if (action === 'publish') {
        const product = await publishedProduct(db, offer.product_id);
        if (
          offer.status !== 'approved' ||
          offer.approved_revision !== offer.revision ||
          offer.approved_product_revision !== product.revision
        )
          throw new HttpError(
            409,
            'OFFER_NOT_APPROVED',
            'This offer or its product needs a current review before publishing.'
          );
        await db.query(
          'UPDATE distributor_offers SET published=true,updated_at=now() WHERE id=$1 AND company_id=$2',
          [id, ctx.companyId]
        );
      }
      if (action === 'unpublish')
        await db.query(
          'UPDATE distributor_offers SET published=false,updated_at=now() WHERE id=$1 AND company_id=$2',
          [id, ctx.companyId]
        );
      if (action === 'deactivate')
        await db.query(
          "UPDATE distributor_offers SET status='inactive',published=false,revision=revision+1,approved_revision=NULL,approved_product_revision=NULL,updated_at=now() WHERE id=$1 AND company_id=$2",
          [id, ctx.companyId]
        );
      await audit(db, {
        actor: ctx.userId,
        company: ctx.companyId,
        action: `offer.${action}`,
        target: id,
        metadata: { previous: offer.status, published: action === 'publish', revision }
      });
      return { message: 'Offer state updated.' };
    })
  );
}

export async function getServiceAreas(req, res) {
  return res.json(
    await withCompany(req, 'company.setup.read', async (db, ctx) => {
      const company = (
        await db.query('SELECT revision,lifecycle FROM companies WHERE id=$1', [ctx.companyId])
      ).rows[0];
      const areas = (
        await db.query(
          'SELECT id,scope,label,state,district,pin,locality FROM company_service_areas WHERE company_id=$1 ORDER BY label LIMIT 20',
          [ctx.companyId]
        )
      ).rows;
      return { company, areas };
    })
  );
}

export async function putServiceAreas(req, res) {
  const data = input.areas(req.body);
  res.json(
    await withCompany(req, 'service_areas.manage', async (db, ctx) => {
      const company = (await db.query('SELECT * FROM companies WHERE id=$1', [ctx.companyId])).rows[0];
      expectRevision(company, data.revision);
      editable(company);
      const saved = (
        await db.query(
          'SELECT id,scope,label,state,district,pin,locality FROM company_service_areas WHERE company_id=$1 FOR UPDATE',
          [ctx.companyId]
        )
      ).rows;
      const byId = new Map(saved.map((row) => [row.id, row])),
        fields = ['scope', 'label', 'state', 'district', 'pin', 'locality'],
        changed = [];
      for (const area of data.areas) {
        const old = area.id ? byId.get(area.id) : null;
        if (area.id && !old)
          throw new HttpError(
            400,
            'INVALID_COVERAGE',
            'Choose only service areas belonging to your company.'
          );
        if (!old || fields.some((field) => old[field] !== area[field])) changed.push(area);
      }
      if (ctx.role !== 'owner' && changed.some((area) => area.scope === 'district'))
        throw new HttpError(
          403,
          'OWNER_REQUIRED',
          'Only the company owner can declare whole-district coverage.'
        );
      if (changed.some((area) => area.scope === 'district' && !area.confirmEntireDistrict))
        throw new HttpError(
          400,
          'DISTRICT_CONFIRMATION_REQUIRED',
          'Confirm that your company serves the entire district before saving this declaration.'
        );
      const validated = await reviewedCoverage(db, changed),
        retained = data.areas.filter((a) => a.id).map((a) => a.id);
      await db.query('DELETE FROM company_service_areas WHERE company_id=$1 AND NOT (id=ANY($2::uuid[]))', [
        ctx.companyId,
        retained
      ]);
      for (const a of validated) {
        const values = [
          a.scope,
          a.label,
          a.state,
          a.district,
          a.pin,
          a.locality,
          input.normalize(a.state),
          input.normalize(a.district),
          input.normalize(a.locality),
          a.localityReferenceId
        ];
        if (a.id)
          await db.query(
            'UPDATE company_service_areas SET scope=$1,label=$2,state=$3,district=$4,pin=$5,locality=$6,state_key=$7,district_key=$8,locality_key=$9,locality_reference_id=$10 WHERE id=$11 AND company_id=$12',
            [...values, a.id, ctx.companyId]
          );
        else
          await db.query(
            'INSERT INTO company_service_areas(scope,label,state,district,pin,locality,state_key,district_key,locality_key,locality_reference_id,id,company_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
            [...values, randomUUID(), ctx.companyId]
          );
      }
      await db.query(
        'UPDATE company_business_profiles SET service_areas=$1,updated_at=now() WHERE company_id=$2',
        [data.areas.map((a) => a.label), ctx.companyId]
      );
      await markChanged(db, ctx, company, 'company.service_areas_saved');
      return { message: 'Coverage saved. Company publication requires renewed marketplace review.' };
    })
  );
}
