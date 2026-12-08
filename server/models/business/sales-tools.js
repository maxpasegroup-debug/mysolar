import { HttpError } from '../../errors.js';

export function csvRows(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 40000)
    throw new HttpError(400, 'IMPORT_LIMIT', 'Use a CSV file below 40 KB.');
  const rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted) quoted = false;
      else if (cell === '') quoted = true;
      else throw new HttpError(400, 'INVALID_CSV', 'Review CSV quoting.');
    } else if (ch === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
    if (cell.length > 1000 || rows.length > 101)
      throw new HttpError(400, 'IMPORT_LIMIT', 'Use up to 100 rows and shorter cells.');
  }
  if (quoted) throw new HttpError(400, 'INVALID_CSV', 'Close every quoted field.');
  row.push(cell);
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2 || rows.length > 101)
    throw new HttpError(400, 'IMPORT_LIMIT', 'Provide headings and 1–100 data rows.');
  const header = rows.shift().map((x) => x.replace(/^\uFEFF/, '').trim());
  if (new Set(header).size !== header.length)
    throw new HttpError(400, 'INVALID_CSV', 'Remove duplicate column headings.');
  return rows.map((row) => {
    if (row.length !== header.length)
      throw new HttpError(400, 'INVALID_CSV', 'Each row must match the headings.');
    return Object.fromEntries(header.map((key, i) => [key, row[i].trim()]));
  });
}

const relations = {
  contacts: [
    ['crm_leads','contact_id'], ['business_orders','contact_id'], ['installation_projects','contact_id'],
    ['service_requests','contact_id'], ['business_tasks','contact_id'], ['funding_applications','contact_id'],
    ['customer_access_invitations','contact_id'], ['lead_growth_records','referrer_contact_id']
  ],
  leads: [
    ['installation_projects','lead_id'], ['enquiry_quotations','manual_lead_id'],
    ['quotation_versions','source_lead_id'], ['lead_growth_records','lead_id']
  ]
};

// These are fixed schema names. Use identical history and relationship checks in the list and the locked mutation.
export function importedRecordHasWork(kind) {
  const related = relations[kind].map(([table, field]) =>
    `SELECT 1 FROM ${table} w WHERE w.company_id=r.company_id AND w.${field}=r.id`);
  related.push(`SELECT 1 FROM operations_documents w WHERE w.company_id=r.company_id AND w.record_type='${kind}' AND w.record_id=r.id`,
    `SELECT 1 FROM operations_events w WHERE w.company_id=r.company_id AND w.record_type='${kind}' AND w.record_id=r.id AND w.action<>'created'`);
  return `EXISTS (${related.join(' UNION ALL ')})`;
}

export async function recentImports(db, ctx) {
  const kinds = [];
  if (ctx.permissions.includes('customers.manage')) kinds.push('contacts');
  if (ctx.permissions.includes('crm.manage')) kinds.push('leads');
  const unchanged = (kind, table) => `EXISTS (SELECT 1 FROM ${table} r WHERE r.company_id=b.company_id
    AND r.id=(item->>'id')::uuid AND r.revision=1 ${kind === 'contacts' ? 'AND r.user_id IS NULL' : ''}
    AND NOT ${importedRecordHasWork(kind)})`;
  const { rows } = await db.query(`WITH batches AS (
    SELECT id,company_id,kind,status,rows,results,created_at FROM import_batches
    WHERE company_id=$1 AND user_id=$2 AND kind=ANY($3) AND status IN ('completed','rolled_back')
    ORDER BY created_at DESC,id DESC LIMIT 25
  ) SELECT b.id,b.kind,b.status,b.created_at,jsonb_array_length(b.results) AS imported,
    jsonb_array_length(b.rows)-jsonb_array_length(b.results) AS skipped,
    coalesce(b.rows->0->'data'->>'name',b.rows->0->'data'->>'title') AS first_record,
    b.status='completed' AND $4 AND jsonb_array_length(b.results)>0 AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(b.results) item WHERE NOT CASE WHEN b.kind='contacts'
        THEN ${unchanged('contacts','company_contacts')} ELSE ${unchanged('leads','crm_leads')} END
    ) AS can_rollback FROM batches b ORDER BY b.created_at DESC,b.id DESC`,
  [ctx.companyId, ctx.userId, kinds, kinds.includes('contacts')]);
  return rows;
}
