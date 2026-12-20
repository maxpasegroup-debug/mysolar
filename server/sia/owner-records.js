import {workListViews} from '../models/operations/work-list-views.js';
import {Bindings,definitions,has,readPermission,scope} from '../operations/core.js';
import {employeePage} from '../team/directory.js';
import {setupData} from '../setup/service.js';
import {setupGuide} from '../setup/guide.js';
import {privateRegistrationProgress} from '../auth/setup-draft.js';
import {employeeReview,guideReply,registrationReply,setupPromptReply,ownerResources,recordActions} from '../../shared/vceo-owner.js';

const columns = {
  contacts:'r.kind', leads:'r.stage AS status,r.priority,r.follow_up', tasks:'r.status,r.priority,r.due_date',
  projects:'r.reference,r.status,r.scheduled_date', service:'r.status,r.priority,r.follow_up',
  funding:'r.status,r.follow_up', orders:'r.status,r.expected_date', purchases:'r.status,r.expected_date',
  inventory:`r.sku,r.warehouse,r.unit,(SELECT coalesce(sum(m.on_hand_delta-m.reserved_delta),0)/1000.0
    FROM inventory_movements m WHERE m.company_id=r.company_id AND m.item_id=r.id) AS available`,
  suppliers:'r.contact', invoices:`r.status,r.due_date,(SELECT outstanding/100.0 FROM invoice_financial_balances f
    WHERE f.company_id=r.company_id AND f.id=r.id) AS balance`, bills:'r.due_date'
};

// A narrow, tenant-scoped snapshot for chat. Fetch the full record again in the
// signed-in review form so private addresses and edit payloads stay out of history.
async function lookup(db,ctx,{resource:kind,value:query,status,recordId,priority,due}) {
  if (kind==='employees') {
    const filter=['active','inactive','pending'].includes(status)?{status}:{};
    const {employees,total} = await employeePage(db,ctx,{search:query,pageSize:'5',...filter});
    return {items:employees.map(({id,name,employeeId,status})=>({id,label:name,reference:employeeId,status})),total};
  }
  readPermission(ctx,kind);
  const [table,,,title] = definitions[kind];
  const b = new Bindings(), where = scope(ctx,kind,b);
  if (recordId) where.push('r.id='+b.add(recordId));
  if (priority) where.push('r.priority='+b.add(priority));
  if (due && Object.hasOwn(workListViews[kind]||{},due)) where.push(workListViews[kind][due]);
  if (status && Object.hasOwn(workListViews[kind]||{},status)) {
    where.push(workListViews[kind][status]);
  } else if (status && status!=='overdue') {
    const column=kind==='leads'?'stage':'status';
    if (status==='open' && kind==='leads') where.push("r.stage NOT IN ('won','lost')");
    else where.push('r.'+column+'='+b.add(status));
  }
  if (query) {
    const term = b.add(query);
    const names = [title,...(kind==='projects'?['reference']:kind==='inventory'?['sku']:kind==='contacts'?['phone','email']:[])];
    where.push('('+names.map(column=>'strpos(lower(r.'+column+'),lower('+term+'))>0').join(' OR ')+')');
  }
  const {rows} = await db.query('SELECT r.id,r.'+title+' AS label,'+columns[kind]+',count(*) OVER() AS total FROM '+
    table+' r WHERE '+where.join(' AND ')+' ORDER BY label,r.id LIMIT 5',b.values);
  return {items:rows,total:Number(rows[0]?.total||0)};
}

const sectionQueries = {
  '/distributor/quotations':['quotations.read',`SELECT reference||' · v'||version AS label,status,count(*) OVER() AS total
    FROM quotation_versions WHERE company_id=$1 ORDER BY created_at DESC,id LIMIT 5`],
  '/distributor/leads':['leads.read',`SELECT e.title AS label,e.status,count(*) OVER() AS total
    FROM enquiry_recipients w JOIN customer_enquiries e ON e.id=w.enquiry_id
    WHERE w.company_id=$1 ORDER BY w.created_at DESC,e.id LIMIT 5`],
  '/distributor/offers':['offers.read',`SELECT p.name AS label,o.status,count(*) OVER() AS total
    FROM distributor_offers o JOIN catalogue_products p ON p.id=o.product_id
    WHERE o.company_id=$1 ORDER BY o.updated_at DESC,o.id LIMIT 5`]
};

async function sectionReply(db,ctx,{label,path}) {
  const actions=[{label,path}];
  const query=sectionQueries[path];
  if (!query) return {text:'Open '+label+' to review the current details and available actions.',actions};
  if (!has(ctx,query[0])) return {text:'Your workspace does not allow reading these records.'};
  const {rows}=await db.query(query[1],[ctx.companyId]);
  const total=Number(rows[0]?.total||0);
  const heading=(path==='/distributor/quotations'?'Quotation versions':label)+' · '+total+(total>rows.length?' (latest five shown)':'');
  return {source:'Company records',text:[heading,...rows.map(r=>r.label+' · '+r.status.replaceAll('_',' '))].join('\n'),actions};
}

// A company awaiting activation can use its setup guide and prepare an
// employee form. Operational record lookups stay in the active workspace.
export async function companySetupReply(db,ctx,prompt,intent) {
  const tip = setupPromptReply(prompt);
  if (tip) return tip;
  if (['add','draft'].includes(intent.kind) && has(ctx,'members.manage'))
    return {text:'Review the employee details and access before saving.',review:employeeReview(ctx.companyId,intent)};
  return setupStatus(db,ctx,intent.kind==='setup' ? intent.change : undefined);
}

async function setupStatus(db,ctx,change) {
  if (!has(ctx,'company.setup.read')) return {text:'Company setup access is required.'};
  const data = await setupData(db,ctx.companyId);
  return guideReply({company:data.company,guide:await setupGuide(db,ctx,data)},change);
}

export async function ownerReply(db,ctx,intent) {
  if (ctx.channel==='setup') {
    const draft = await privateRegistrationProgress(db,ctx.userId);
    return registrationReply(draft,intent);
  }
  if (ctx.role!=='owner' || ctx.channel!=='company') return {text:'Select an owner workspace to continue.'};
  if (intent.kind==='capabilities') return {
    text:'I can look up records, prepare changes and open dashboard pages. Try “Add customer Anjali”, “List overdue tasks”, “Adjust stock Panel by 3” or “Record payment for invoice INV-12”. On a dashboard page, ask “What can I do here?” to see the fields and actions. Review changes before saving.',
    actions:[{label:'Company setup',path:'/distributor/setup'},{label:'Dashboard',path:'/distributor/dashboard'}]};
  if (intent.kind==='setup') return setupStatus(db,ctx,intent.change);
  if (intent.kind==='section') return sectionReply(db,ctx,intent);

  const {resource,operation,value,verb} = intent;
  const [label,route] = ownerResources[resource];
  const employee = resource==='employees';
  const [,read,write] = employee ? [null,'members.read','members.manage'] : definitions[resource];
  if (!has(ctx,read)) return {text:'Your workspace does not allow reading these records.'};
  const list = {label:'View '+route.replaceAll('-',' '),path:'/distributor/'+route};
  const actions = [list];
  const reply = {source:'Company records',actions};
  const review = {companyId:ctx.companyId,resource,operation,value,verb};
  const special=recordActions[operation];
  if (operation!=='read' && !has(ctx,special?.[2] || write)) return {...reply,text:'Your role doesn’t allow this change.'};
  if (operation==='create') {
    actions.unshift({label:'Full '+label.toLowerCase()+' form',path:employee?'/distributor/team?view=add':'/distributor/new?kind='+resource});
    return {...reply,text:'Review the new '+label.toLowerCase()+' for this company before saving.',review};
  }
  const {items,total} = await lookup(db,ctx,intent);
  const text = [total ? (total>items.length?'Showing '+items.length+' of ':'')+total+' matching '+(total===1?'record.':'records.')
    : 'No matching '+label.toLowerCase()+' records found.'];
  for (const row of items) {
    const date = row.due_date || row.follow_up || row.scheduled_date || row.expected_date;
    text.push([row.label,row.reference,row.sku,row.warehouse,row.status?.replaceAll('_',' '),row.kind,
      row.available!=null && Number(row.available)+' '+row.unit+' available',
      row.balance!=null && row.status==='issued' && Number(row.balance).toLocaleString('en-IN',{style:'currency',currency:'INR'})+' outstanding',
      row.priority && row.priority+' priority',date && String(date).slice(0,10)].filter(Boolean).join(' · '));
  }
  if (!employee && items.length===1) {
    const row=items[0];
    actions.unshift({label:'Open record',path:'/distributor/record?kind='+resource+'&id='+row.id});
    reply.match={resource,id:row.id};
    if (intent.recordId || value && !['remove','deleteFile'].includes(operation))
      review.target={id:row.id,label:row.label,status:row.status};
  }
  if (intent.recordId && !total) return {...reply,text:'That record is no longer available. Find it again before making a change.'};
  if (special) {
    text.push('Review “'+special[1]+'” before saving.');
    reply.review=review;
  } else if (operation==='remove' && resource==='contacts') {
    text.push('Only unused contacts can be deleted. Select the contact and confirm permanent deletion.');
    reply.review=review;
  } else if (operation==='remove') {
    const alternate = {tasks:'Cancel task',projects:'Cancel project',employees:'Archive employee',purchases:'Cancel purchase',
      invoices:'Void invoice',orders:'Cancel order',funding:'Withdraw application'}[resource];
    text.push(alternate ? 'History is retained. Review “'+alternate+'” to continue.' : 'This type of record has no delete action in MY SOLAR.');
    if (alternate) reply.review=review;
  } else if (operation==='deleteFile' && !['projects','service','funding','invoices','orders'].includes(resource)) {
    text.push('This record type does not support file deletion.');
  } else if (employee && operation==='note' || operation==='update' &&
      (['bills','suppliers'].includes(resource) || resource==='purchases' && verb!=='approve')) {
    text.push('Use the full record to review the available actions.');
  } else if (operation!=='read') reply.review=review;
  return {...reply,text:text.join('\n')};
}
