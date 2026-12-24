import {managedContactPredicate,restrictedScope} from '../../team/access.js';
import * as c from '../../operations/core.js';
import { receivedEnquiry } from '../../purchase/service.js';
import { salesPolicy } from '../../models/business/people-sales.js';
import { HttpError } from '../../errors.js';
import { duplicateContacts, createContact } from '../../models/operations/crm.js';

export async function getContactsDuplicates(req, res) {
  c.v.body(req.query, ['email', 'phone', 'name', 'excludeId'], []);
  res.json(
    await c.context(req, async (db, ctx) => {
      c.permit(ctx, 'customers.read');
      const email = req.query.email ? c.v.email(req.query.email) : '',
        phone = req.query.phone ? c.v.phone(req.query.phone) : '',
        name = c.plain(req.query.name ?? '', 'name', 150);
      return {
        items: await duplicateContacts(db, ctx, {
          email,
          phone,
          name,
          excludeId: req.query.excludeId ? c.v.uuid(req.query.excludeId) : null
        }),
        notice:
          'Possible matches in this company only. Review the existing customer; no records are merged or linked automatically.'
      };
    })
  );
}

export async function postLeadsByIdQualification(req, res) {
  c.v.body(req.body, ['revision', 'qualification', 'lostReason']);
  const d = req.body;
  c.v.body(d.qualification, ['requirement', 'siteAddress', 'capacity', 'budget', 'timeframe', 'notes']);
  const qualification = Object.fromEntries(
    Object.entries(d.qualification).map(([key, value]) => [key, c.plain(value, key, 500)])
  );
  res.json(
    await c.context(req, async (db, ctx) => {
      const lead = await c.record(db, ctx, 'leads', req.params.id, { lock: true, write: true });
      c.expect(lead, d.revision);
      await db.query(
        'UPDATE crm_leads SET qualification=$1,lost_reason=$2,revision=revision+1 WHERE id=$3 AND company_id=$4',
        [qualification, c.plain(d.lostReason, 'lost reason', 300), lead.id, ctx.companyId]
      );
      await c.event(db, ctx, 'leads', lead.id, 'qualification_saved');
      return {
        message:
          'Qualification saved. Capacity and budget are customer-supplied observations, not engineering or financial approval.'
      };
    })
  );
}

export async function postContactsByIdUpdate(req, res) {
  c.v.body(req.body, ['revision', 'kind', 'name', 'email', 'phone', 'billingAddress', 'serviceAddress']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, 'contacts', req.params.id, { lock: true, write: true });
      c.expect(row, d.revision);
      const email = d.email === '' ? '' : c.v.email(d.email),
        phone = c.v.phone(d.phone).replace(/\D/g, '');
      if ((await duplicateContacts(db, ctx, { email, phone, excludeId: row.id })).length)
        throw c.fail(
          'Another company customer already uses this email or mobile number. Review the existing record instead.'
        );
      await db.query(
        'UPDATE company_contacts SET kind=$1,name=$2,email=$3,phone=$4,billing_address=$5,service_address=$6,revision=revision+1 WHERE id=$7 AND company_id=$8',
        [
          c.v.choice(d.kind, ['individual', 'business'], 'customer type'),
          c.plain(d.name, 'customer name', 150, 1),
          email,
          phone,
          c.plain(d.billingAddress, 'billing address', 500),
          c.plain(d.serviceAddress, 'service address', 500),
          row.id,
          ctx.companyId
        ]
      );
      await c.event(db, ctx, 'contacts', row.id, 'details_updated');
      return { message: 'Customer details saved. Existing commercial snapshots are unchanged.' };
    })
  );
}

export async function deleteUnusedContact(req, res) {
  c.v.body(req.body, ['revision', 'confirm']);
  if (req.body.confirm !== true) throw c.badInput('Confirm customer deletion.');
  res.json(await c.context(req, async (db, ctx) => {
    if (ctx.role !== 'owner') throw new HttpError(403, 'OWNER_REQUIRED', 'Only the owner can delete a customer.');
    const row = await c.record(db, ctx, 'contacts', req.params.id, { lock: true, write: true });
    c.expect(row, req.body.revision);
    const linked = () => c.fail('Keep this customer because the contact has linked records or account history.');
    if (row.user_id || row.credit_hold || row.credit_limit_paise !== null) throw linked();
    // Notes, documents and notifications use polymorphic IDs. Other business
    // relationships have non-cascading foreign keys, checked by PostgreSQL.
    const params = [ctx.companyId, row.id];
    const history = await db.query(`
      SELECT 1 FROM operations_events WHERE company_id=$1 AND record_type='contacts' AND record_id=$2
        AND action NOT IN ('created','details_updated')
      UNION ALL SELECT 1 FROM operations_documents WHERE company_id=$1 AND record_type='contacts' AND record_id=$2
      UNION ALL SELECT 1 FROM operations_notifications WHERE company_id=$1 AND record_type='contacts' AND record_id=$2
      LIMIT 1`, params);
    if (history.rowCount) throw linked();
    try {
      await db.query('DELETE FROM company_contacts WHERE company_id=$1 AND id=$2', params);
    } catch (error) {
      if (error.code === '23503') throw linked();
      throw error;
    }
    await c.event(db, ctx, 'contacts', row.id, 'deleted');
    return { message: 'Unused customer contact deleted. The audit history is retained.' };
  }));
}

export async function postContacts(req, res) {
  c.v.body(req.body, ['operationKey', 'kind', 'name', 'email', 'phone', 'billingAddress', 'serviceAddress']);
  res.status(201).json(await c.context(req, (db, ctx) => createContact(db, ctx, req.body)));
}

export async function postContactsByIdLink(req, res) {
  c.v.body(req.body, ['revision', 'enquiryId']);
  res.json(
    await c.context(req, async (db, ctx) => {
      const contact = await c.record(db, ctx, 'contacts', req.params.id, { lock: true, write: true });
      c.expect(contact, req.body.revision);
      c.permit(ctx, 'crm.manage');
      const enquiry = await receivedEnquiry(db, ctx, c.v.uuid(req.body.enquiryId));
      const matches = Boolean(
        (contact.email &&
          enquiry.contact_snapshot.email &&
          contact.email.toLowerCase() === enquiry.contact_snapshot.email.toLowerCase()) ||
          (contact.phone &&
            enquiry.contact_snapshot.phone &&
            contact.phone === enquiry.contact_snapshot.phone.replace(/\D/g, ''))
      );
      if (!contact.user_id && !matches)
        throw c.fail(
          'Linking requires an exact match to an email or phone shared in the enquiry. Otherwise create its separate linked contact.'
        );
      if (
        !contact.user_id &&
        (
          await db.query(
            'SELECT 1 FROM business_orders WHERE company_id=$1 AND contact_id=$2 UNION ALL SELECT 1 FROM installation_projects WHERE company_id=$1 AND contact_id=$2 UNION ALL SELECT 1 FROM service_requests WHERE company_id=$1 AND contact_id=$2 LIMIT 1',
            [ctx.companyId, contact.id]
          )
        ).rowCount
      )
        throw c.fail(
          'This contact already has private business records. It cannot be retrospectively assigned to a registered customer.'
        );
      if (contact.user_id && contact.user_id !== enquiry.customer_id)
        throw c.fail('This contact is already linked to a different registered customer.');
      if (
        contact.email &&
        enquiry.contact_snapshot.email &&
        contact.email.toLowerCase() !== enquiry.contact_snapshot.email.toLowerCase()
      )
        throw c.fail('The email does not match the customer’s shared enquiry contact.');
      await db.query(
        'UPDATE company_contacts SET user_id=$1,revision=revision+1 WHERE id=$2 AND company_id=$3',
        [enquiry.customer_id, contact.id, ctx.companyId]
      );
      await c.event(db, ctx, 'contacts', contact.id, 'customer_linked');
      return { message: 'Contact linked to the existing enquiry customer. No new user was created.' };
    })
  );
}
export async function createLead(db, ctx, d) {
  if (ctx.lifecycle !== 'active') throw c.fail('Activate your company before using business operations.');
  c.permit(ctx, 'crm.manage');
  return c.once(db, ctx, d.operationKey, 'lead.create', d, async () => {
    let contact,
      enquiry = null;
    if (d.enquiryId) {
      c.permit(ctx, 'leads.read');
      enquiry = await receivedEnquiry(db, ctx, c.v.uuid(d.enquiryId), true);
      if((await db.query('SELECT 1 FROM crm_leads WHERE company_id=$1 AND enquiry_id=$2',[ctx.companyId,enquiry.id])).rowCount)
        throw c.fail('This enquiry is already in the CRM. Open the existing lead to continue.');
      if (['closed', 'cancelled'].includes(enquiry.status))
        throw c.fail('Create leads only from open received enquiries.');
      contact = await c.contactFromEnquiry(db, ctx, enquiry);
    } else {
      if (restrictedScope(ctx)) {
        const b=new c.Bindings(), row=c.v.uuid(d.contactId);
        if (!(await db.query(`SELECT 1 FROM company_contacts x WHERE x.company_id=${b.add(ctx.companyId)} AND x.id=${b.add(row)} AND ${managedContactPredicate(ctx,b,'x')}`,b.values)).rowCount) throw c.missing();
      }
      contact = await c.relation(db, ctx, 'contacts', c.v.uuid(d.contactId));
    }
    let assignee = null;
    if (restrictedScope(ctx)) {
      if (d.assigneeId && d.assigneeId !== ctx.userId) throw c.badInput('Create this lead under your own assignment.');
      assignee=ctx.userId;
    } else if (d.assigneeId) assignee = await c.employee(db, ctx, c.optionalId(d.assigneeId), ['crm.manage']);
    else {
      const policy = (
        await db.query(
          'SELECT lead_assignment_mode,last_auto_assignee_id FROM company_sales_controls WHERE company_id=$1 FOR UPDATE',
          [ctx.companyId]
        )
      ).rows[0];
      if (policy?.lead_assignment_mode === 'round_robin') {
        const candidates = (
          await db.query(
            `SELECT m.user_id::text AS user_id FROM company_memberships m JOIN users u ON u.id=m.user_id LEFT JOIN company_role_profiles rp ON rp.id=m.role_profile_id AND rp.company_id=m.company_id WHERE m.company_id=$1 AND m.role_id<>'owner' AND m.status='active' AND u.status='active' AND ((m.employee_scope IS NOT NULL AND 'crm.manage'=ANY(m.employee_permissions)) OR (m.role_profile_id IS NULL AND EXISTS(SELECT 1 FROM role_permissions p WHERE p.role_id=m.role_id AND p.permission_id='crm.manage')) OR (rp.active AND 'crm.manage'=ANY(rp.permissions))) ORDER BY m.user_id`,
            [ctx.companyId]
          )
        ).rows;
        if (!candidates.length)
          throw c.fail(
            'Round robin is on, but no active employee has permission to manage leads. Assign this lead manually or update team access.'
          );
        const ordered = [
          ...candidates.filter((x) => x.user_id > (policy.last_auto_assignee_id || '')),
          ...candidates.filter((x) => x.user_id <= (policy.last_auto_assignee_id || ''))
        ];
        for (const candidate of ordered) {
          try {
            assignee = await c.employee(db, ctx, candidate.user_id, ['crm.manage']);
            await db.query('UPDATE company_sales_controls SET last_auto_assignee_id=$1 WHERE company_id=$2', [
              assignee,
              ctx.companyId
            ]);
            break;
          } catch (error) {
            if (!(error instanceof HttpError) || error.code !== 'VALIDATION_ERROR') throw error;
          }
        }
        if (!assignee)
          throw c.fail(
            'No eligible, subscribed sales employee can receive this lead. Review team access and plan limits.'
          );
      }
    }
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO crm_leads(id,company_id,contact_id,enquiry_id,title,source,interest,location,assignee_id,priority,next_action,follow_up) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [
        id,
        ctx.companyId,
        contact.id,
        enquiry?.id || null,
        c.plain(d.title || enquiry?.title, 'lead title', 150, 1),
        enquiry ? 'marketplace_enquiry' : c.plain(d.source, 'lead source', 100, 1),
        c.plain(d.interest || enquiry?.requested_item, 'interest', 300, 1),
        c.plain(d.location || contact.service_address, 'location', 500, 1),
        assignee,
        c.priority(d.priority),
        c.plain(d.nextAction, 'next action', 300),
        c.optionalDate(d.followUp)
      ]
    );
    if(enquiry){
      // Capture campaign provenance on the same lead used by sales, reporting
      // and the assignment planner. No second contact or marketing lead.
      await db.query(`INSERT INTO lead_growth_records(lead_id,company_id,source_channel,campaign,updated_by)
        SELECT $1,r.company_id,CASE WHEN s.kind='channel' AND s.channel='website' THEN 'website'
          WHEN s.id IS NOT NULL THEN 'campaign' ELSE 'marketplace' END,coalesce(s.label,''),$2
        FROM enquiry_recipients r LEFT JOIN company_growth_links s ON s.id=r.growth_link_id AND s.company_id=r.company_id
        WHERE r.enquiry_id=$3 AND r.company_id=$4`,[id,ctx.userId,enquiry.id,ctx.companyId]);
    }
    await c.event(db, ctx, 'leads', id, 'created');
    await c.notify(db, ctx, 'leads', id, 'A lead was assigned.', { assignee });
    return {
      id,
      message: assignee
        ? 'Lead saved and assigned to a sales representative.'
        : 'Lead saved without an assignee. Choose a sales representative when ready.'
    };
  });
}

export async function postLeads(req, res) {
  c.v.body(req.body, [
    'operationKey',
    'enquiryId',
    'contactId',
    'title',
    'source',
    'interest',
    'location',
    'assigneeId',
    'priority',
    'nextAction',
    'followUp'
  ]);
  res.status(201).json(await c.context(req, (db, ctx) => createLead(db, ctx, req.body)));
}

export async function postLeadsByIdUpdate(req, res) {
  c.v.body(req.body, ['revision', 'stage', 'priority', 'assigneeId', 'nextAction', 'followUp', 'notes']);
  const d = req.body;
  res.json(
    await c.context(req, async (db, ctx) => {
      const row = await c.record(db, ctx, 'leads', req.params.id, { lock: true, write: true });
      c.expect(row, d.revision);
      const policy = await salesPolicy(db, ctx.companyId),
        step = policy.pipeline.find((x) => x.code === d.stage),
        current = policy.pipeline.find((x) => x.code === row.pipeline_step);
      if (!step || !current) throw c.fail('Refresh the configured sales pipeline.');
      if (step.code !== current.code && !current.next.includes(step.code))
        throw c.fail('Move the lead through an allowed next stage.');
      const stage = step.category;
      if (
        policy.qualification_required &&
        ['qualified', 'opportunity', 'won'].includes(stage) &&
        (!row.qualification.requirement || !row.qualification.siteAddress)
      )
        throw c.fail(
          'Save the customer requirement and site address under Lead qualification before advancing.'
        );
      if (stage === 'lost' && !row.lost_reason && !c.paragraph(d.notes))
        throw c.fail('Record why this lead was lost.');
      if (restrictedScope(ctx) && (d.assigneeId || null) !== row.assignee_id)
        throw new HttpError(403,'PERMISSION_DENIED','Ask your manager to reassign this lead.');
      const assignee = await c.employee(db, ctx, c.optionalId(d.assigneeId), ['crm.manage']);
      await db.query('UPDATE crm_leads SET pipeline_step=$1,lost_reason=$2 WHERE id=$3 AND company_id=$4', [
        step.code,
        stage === 'lost' ? row.lost_reason || c.paragraph(d.notes) : row.lost_reason,
        row.id,
        ctx.companyId
      ]);
      await db.query(
        'UPDATE crm_leads SET stage=$1,priority=$2,assignee_id=$3,next_action=$4,follow_up=$5,revision=revision+1 WHERE id=$6 AND company_id=$7',
        [
          stage,
          c.priority(d.priority),
          assignee,
          c.plain(d.nextAction, 'next action', 300),
          c.optionalDate(d.followUp),
          row.id,
          ctx.companyId
        ]
      );
      await c.event(db, ctx, 'leads', row.id, 'updated_' + stage, c.paragraph(d.notes));
      if (current.code !== step.code)
        await c.event(db, ctx, 'leads', row.id, 'pipeline_' + current.code + '_to_' + step.code);
      await c.notify(db, ctx, 'leads', row.id, 'Lead follow-up updated.', { assignee });
      return { message: 'Lead stage and follow-up saved.' };
    })
  );
}
