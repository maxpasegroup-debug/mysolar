import * as c from '../../operations/core.js';

export async function duplicateContacts(db, ctx, { email = '', phone = '', name = '', excludeId = null }) {
  const digits = phone.replace(/\D/g, '');
  return (
    await db.query(
      `SELECT id,name,email,phone FROM company_contacts WHERE company_id=$1 AND ($2::uuid IS NULL OR id<>$2) AND (($3<>'' AND lower(email)=lower($3)) OR ($4<>'' AND (phone=$4 OR length($4)>=10 AND right(regexp_replace(phone,'[^0-9]','','g'),10)=right($4,10))) OR ($5<>'' AND lower(name)=lower($5))) ORDER BY name,id LIMIT 20`,
      [ctx.companyId, excludeId, email, digits, name]
    )
  ).rows;
}
export async function createContact(db, ctx, d) {
  if (ctx.lifecycle !== 'active') throw c.fail('Activate your company before using business operations.');
  c.permit(ctx, 'customers.manage');
  return c.once(db, ctx, d.operationKey, 'contact.create', d, async () => {
    const email = d.email === '' ? '' : c.v.email(d.email),
      phone = c.v.phone(d.phone).replace(/\D/g, '');
    const duplicate = (await duplicateContacts(db, ctx, { email, phone }))[0];
    if (duplicate)
      throw c.fail(
        'A contact with these details already exists: ' + duplicate.name + '. Select that customer instead.'
      );
    const id = c.randomUUID();
    await db.query(
      'INSERT INTO company_contacts(id,company_id,kind,name,email,phone,billing_address,service_address) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        id,
        ctx.companyId,
        c.v.choice(d.kind, ['individual', 'business'], 'customer type'),
        c.plain(d.name, 'name', 150, 1),
        email,
        phone,
        c.plain(d.billingAddress, 'billing address', 500),
        c.plain(d.serviceAddress, 'service address', 500)
      ]
    );
    await c.event(db, ctx, 'contacts', id, 'created');
    return { id, message: 'Company customer saved.' };
  });
}
