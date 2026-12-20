import {badInput, HttpError} from '../errors.js';
import {body, choice, text} from '../validation.js';

// The private workspace can also be opened by staff and customers. Choosing
// the owner view in the UI must never grant them write access.
export async function canManagePreview(db,user) {
  if (!user.email_verified_at || user.account_type!=='business') return false;
  const {rows}=await db.query(`SELECT company_id,role_id FROM company_memberships
    WHERE user_id=$1 AND status='active'`,[user.id]);
  return !rows.length || rows.some(row=>row.role_id==='owner' && row.company_id===user.active_company_id);
}

// Both callers hold lockedUser's transaction lock. Section names and status
// choices come from the server catalogue, never from the request body.
export async function changePreviewRecord(db,user,section,statuses,method,input) {
  if (!await canManagePreview(db,user)) {
    throw new HttpError(403,'OWNER_REQUIRED','Only the business owner can manage these records.');
  }
  const remove=method==='DELETE';
  const {ref,revision,changes}=body(input,remove ? ['ref','revision'] : ['ref','revision','changes']);
  if (!Number.isSafeInteger(revision) || revision<0) throw badInput();
  const reference=text(ref,'reference',32);
  const key=[user.id,section];
  const {rows}=await db.query(`SELECT records FROM private_demo_sections
    WHERE user_id=$1 AND view_name='owner' AND section=$2 FOR UPDATE`,key);
  const records=rows[0]?.records;
  const row=records?.find(item=>item.ref===reference);
  if (!row) throw new HttpError(404,'RECORD_MISSING','This record is no longer available. Refresh the page.');
  if ((row.revision??0)!==revision) {
    throw new HttpError(409,'PREVIEW_CHANGED','This record changed elsewhere. Refresh the page before editing it.');
  }
  if (remove) {
    records.splice(records.indexOf(row),1);
  } else {
    body(changes,['title','detail','city','amount','status'],[]);
    if (!Object.keys(changes).length) throw badInput();
    for (const field of ['title','detail','city']) {
      if (Object.hasOwn(changes,field)) row[field]=text(changes[field],field,field==='city'?60:100);
    }
    if (Object.hasOwn(changes,'status')) row.status=choice(changes.status,statuses,'status');
    if (Object.hasOwn(changes,'amount')) {
      const {amount}=changes;
      if (row.amount==null || !Number.isSafeInteger(amount) || amount<0 || amount>999999999) {
        throw badInput('Enter a valid amount in whole rupees.');
      }
      row.amount=amount;
    }
    row.revision=revision+1;
  }
  await db.query(`UPDATE private_demo_sections SET records=$3::jsonb
    WHERE user_id=$1 AND view_name='owner' AND section=$2`,[...key,JSON.stringify(records)]);
}
