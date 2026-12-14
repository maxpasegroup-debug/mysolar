import { chromiumExecutable, fixtureRequest, fixtureResponse } from './browser-fixtures.mjs';
import { spawn } from 'node:child_process';
import {setupCatalogue} from '../server/setup/sia-plan.js';
import { once } from 'node:events';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { unitEnvironment } from '../tests/helpers/env.mjs';
unitEnvironment();
const {app}=await import('../server/index.js'),{pool}=await import('../server/db/pool.js');
const output=resolve('.verification/browser');await mkdir(output,{recursive:true});
const executable=await chromiumExecutable();
const server=app.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port,profile=resolve(output,'profile-'+process.pid),checks=[],errors=[];
const diagnostics=[];
const browser=spawn(executable,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});browser.stderr.on('data',data=>{if(diagnostics.length<30)diagnostics.push(data.toString().slice(0,500));});
let businessEmailBlocked=false;let lastPeoplePayload=null;let holdFundingFiles=false,heldFundingFiles=null;
let ws,growthFixture=null,privatePrintContext=false,holdMarketplaceContext=false,heldMarketplaceContext=null,holdMarketplaceProducts=false,heldMarketplaceProducts=null;
const fixtureUser='20000000-0000-4000-8000-000000000001',fixtureCompany='10000000-0000-4000-8000-000000000001',fixtureStaff='20000000-0000-4000-8000-000000000002';
const exportPayloads = {
 html: {type:'text/html', disposition:'inline', content:'<!doctype html><title>Order summary</title><h1>Saved order</h1><button data-print>Print</button><script defer src="/src/print-record.js"></script>'},
 csv: {type:'text/csv', disposition:'attachment; filename="solar-order.csv"', content:'reference,total\nMS-1,120'},
 json: {type:'application/json', disposition:"attachment; filename=\"fallback.json\"; filename*=UTF-8''Solar%20order%20%E2%82%B9.json", content:'{"reference":"MS-1"}'}
};
const exportRequests = new Map();
function customerExportFixture(request) {
 const url = new URL(request.url);
 if (growthFixture !== 'customer-journey') return;
 const handover = url.pathname === '/api/customer/handover/'+fixtureCompany;
 if (!handover && url.pathname !== '/api/customer/experience/exports/orders/'+fixtureCompany) return;
 const format = handover ? 'handover' : url.searchParams.get('format');
 const headers = new Headers(request.headers);
 const authorized = request.method === 'GET' && !request.graphField && headers.get('X-CSRF-Token') === 'fixture-only' && headers.get('X-Account-ID') === fixtureUser && !headers.has('X-Company-ID');
 exportRequests.set(format, authorized);
 const record = handover ? {type:'text/html',content:'<!doctype html><h1>Customer handover record</h1><button data-print>Print</button><script defer src="/src/print-record.js"></script>'} : exportPayloads[format];
 if (!authorized || !record) return {responseCode:403, body:''};
 const responseHeaders = [{name:'Content-Type',value:record.type}];
 if (record.disposition) responseHeaders.push({name:'Content-Disposition',value:record.disposition});
 return {responseCode:200, responseHeaders, body:Buffer.from(record.content).toString('base64')};
}
const pinVerificationRequests=[];
function pinVerificationFixture(request) {
 if(growthFixture!=='pin-verification'||request.method!=='POST')return;
 const path=new URL(request.url).pathname;
 if(path!=='/api/auth/pin/reset/request')return;
 const input=JSON.parse(request.postData);
 pinVerificationRequests.push({path,input,csrf:new Headers(request.headers).get('X-CSRF-Token')});
 const payload={challenge:fixtureCompany,resendAfter:2,message:'If this account has a verified email, check your inbox.'};
 return {responseCode:202,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(payload)).toString('base64')};
}
function growthData(path,params=new URLSearchParams()){
 if(growthFixture==='quote-roundtrip'){
  const product={id:fixtureStaff,name:'[LOCAL FIXTURE] Solar equipment',category_id:'40000000-0000-4000-8000-000000000001',unit:'unit',kind:'product',category_name:'[LOCAL FIXTURE] Solar panels',image_urls:[],offer_count:1};
  const vendor={id:fixtureCompany,name:'[LOCAL FIXTURE] Eligible Solar',city:'[LOCAL FIXTURE] City',description:'[LOCAL FIXTURE] Published profile',canonical_path:'/storefront/'+fixtureCompany,services:['rooftop_installation'],primary_color:'#601c2b',secondary_color:'#292b29',accent_color:'#d8ab55'};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Customer',email:'customer@example.invalid'},companies:[],activeCompany:null,permissions:[],customerPermissions:['customer.profile','customer.enquiries.own','customer.quotations.own'],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/customer/enquiry-options')return {product:params.get('productId')===product.id?product:null,vendor:params.get('companyId')===vendor.id?vendor:null,discoverableProducts:[product],categories:[],profile:null,submissionKey:fixtureCompany};
  if(path==='/api/public/vendors')return {items:[{...vendor,service_areas:['[LOCAL FIXTURE] Whole Ernakulam'],offered_categories:[],business_type:'both'}],total:1,page:1,pageSize:20,categories:[],locationMatch:'declared_only'};
  if(path==='/api/public/vendors/'+fixtureCompany)return {vendor,areas:[{label:'[LOCAL FIXTURE] Harbour',state:'Kerala',district:'Ernakulam',pin:'673014'}],offers:{items:[],total:0,page:1,pageSize:20},categories:[],quotationCoverage:{verified:true}};
  if(path==='/api/public/locations/673014/localities')return {items:[{name:'[LOCAL FIXTURE] Harbour'},{name:'[LOCAL FIXTURE] Hills'}],notice:'[LOCAL FIXTURE] Reviewed locality'};
  if(path==='/api/public/locations/999999/localities')return {items:[],notice:'[LOCAL FIXTURE] No reviewed location'};
  return null;
 }
 if(growthFixture==='mobile-signin'&&path==='/api/auth/business-signup/status')return {state:'retry',message:'[LOCAL FIXTURE] Email delivery is retrying. No account has been created.'};
 if(growthFixture?.startsWith('trial-')){
  const status=growthFixture.slice(6),running=['active','day4','day5','day7'].includes(status),day=status==='day4'?4:status==='day5'?5:7;
  const access={managed:true,unlocked:running,hadAccess:running||status==='expired',status:running?'trial':status==='expired'?'expired_or_restricted':'subscription_required',trialStart:running?new Date(Date.now()-(day-1)*86400000).toISOString():null,trialEnd:running?new Date(Date.now()+(8-day)*86400000).toISOString():null,trialDay:running?day:null,renewalReminder:running&&day>=5};
  const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Trial company',role:'owner',role_label:'Owner',status:'active',lifecycle:'active',osAccess:access,brand:{}};
  const permissions=['workspace.read','company.setup.read','company.onboarding.manage','company.brand.manage','subscription.read','leads.read','crm.read','quotations.read','orders.read','inventory.read','finance.read','members.read'];
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner',email:'owner@example.invalid',accountType:'business'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/companies/current/os/plans')return {plans:[],contract:null,access,company,freeTrial:null,trialEligible:false,subscriptionEligible:!running,trial:status==='locked'?null:{start_at:access.trialStart||'2026-10-01T00:00:00Z',end_at:access.trialEnd||'2026-10-08T00:00:00Z'},billingAvailable:false,mode:'disabled',reminders:[],trialDays:7};
  if(path==='/api/companies/current/operations/dashboard')return {cards:[],priorities:[],boss:{},asOf:new Date().toISOString()};
  if(path==='/api/companies/current/os/leads')return {company:{...company,marketplace_status:'not_requested'},brand:{public_name:company.name},profile:{},business:{},published:false,enquiries:0,access,notice:'[LOCAL FIXTURE] Listing approval is separate; enquiries are not guaranteed.'};
  if(path==='/api/companies/current/setup')return {company:{...company,revision:1,marketplace_status:'not_requested',storefront_published:false},profile:{},brand:{},business:{services:[],service_areas:[]},onboarding:{profile_saved_at:'2026-10-29',brand_saved_at:'2026-10-29',business_saved_at:'2026-10-29'},history:[]};
  return null;
 }

 if(path==='/api/auth/setup-draft')return {catalogue:setupCatalogue,revision:null,draft:null};
 if(path==='/api/companies/setup-options')return {catalogue:setupCatalogue};
 if(path==='/api/companies/current/setup/sia-plan'&&growthFixture==='setup')return {catalogue:setupCatalogue,company:{id:fixtureCompany,name:'[LOCAL FIXTURE] Company',business_email:'user@example.invalid',phone:'+91 9000000000',lifecycle:'onboarding',revision:3},profile:{},plan:{website:'',emergencyContact:'+91 9000000000',whatsapp:'+91 9000000000',products:['solar_panels'],otherProducts:'',team:[{role:'telecaller',count:2}]}};
 if(growthFixture==='master-notifications'){
  const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Manual sales',role:'sales',role_label:'Sales',status:'active',lifecycle:'active',brand:{}};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Sales employee',accountType:'business'},companies:[company],activeCompany:company,permissions:['workspace.read','crm.read','quotations.read'],customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/companies/current/operations/notifications')return {items:[{id:fixtureStaff,source:'workflow',record_type:'enquiries',record_id:null,enquiry_id:null,version_id:fixtureCompany,message:'[LOCAL FIXTURE] Manual quotation follow-up',read_at:null,created_at:'2026-10-28T04:00:00Z'}],unread:1,total:1,page:1,pageSize:20};
  return null;
 }

 if(growthFixture==='final-os'){
  const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Solar OS',role:'owner',role_label:'Owner',status:'active',lifecycle:'active',business_type:'both',business_preset:'both',brand:{}},permissions=['workspace.read','company.read','company.setup.read','company.onboarding.manage','customers.read','customers.manage','crm.read','crm.manage','quotations.read','quotations.manage','quotations.send','orders.read','orders.manage','orders.confirm','inventory.read','inventory.manage','finance.read','finance.manage','tasks.own'];const page=items=>({items,total:items.length,page:1,pageSize:20});
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/companies/current/manual-leads/'+fixtureCompany)return {manual:true,leadId:fixtureCompany,contactId:fixtureStaff,title:'[LOCAL FIXTURE] Walk-in opportunity'};
  if(path==='/api/companies/current/quotations/templates')return {items:[]};
  if(path.startsWith('/api/companies/current/quotation-sources'))return {...page([]),notice:'[LOCAL FIXTURE] No eligible offers.'};
  if(path==='/api/companies/current/setup/delivery')return {setup:{completed:7,total:7},access:{mode:'pre_billing',status:'not_configured',writable:true,subscription:null},decision:'External release and pilot acceptance required',notice:'[LOCAL FIXTURE] Not production approval.',publicProfile:{published:false,url:null},support:{phone:'+918136906653'},gates:[{label:'Representative pilot',state:'Requires actual owner acceptance'},{label:'Custom domain delivery',state:'Provider unavailable; no DNS or TLS operation performed'}]};
  if(path.startsWith('/api/companies/current/operations/record/orders/'))return {record:{id:fixtureCompany,reference:'[LOCAL FIXTURE] Order',status:'processing',revision:1,total_paise:'11800',contact_id:fixtureStaff},items:[],fulfilment:[{id:fixtureStaff,description:'[LOCAL FIXTURE] Ordered equipment',quantity_milli:'1000',delivered_milli:'0',unit:'unit'}],deliveries:[],fulfilmentMovements:[],history:page([]),documents:page([]),links:[]};
  if(path.startsWith('/api/companies/current/operations/record/leads/'))return {record:{id:fixtureCompany,title:'[LOCAL FIXTURE] Manual lead',stage:'new',pipeline_step:'new',revision:1,enquiry_id:null,priority:'normal',qualification:{},contact_id:fixtureStaff},attribution:{source_channel:'referral',campaign:'[LOCAL FIXTURE] Introduction'},pipeline:[{code:'new',label:'New',category:'new',next:[]}],history:page([]),documents:page([]),links:[]};
  return null;
 }

 if(growthFixture?.startsWith('management-')){
  const type=growthFixture.slice(11),field=type==='field',list=items=>({items,total:items.length,page:1,pageSize:20}),company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:field?'field_engineer':'owner',lifecycle:'active',status:'active',brand:{}},permissions=field?['workspace.read','tasks.own','projects.assigned.read','projects.progress','service.assigned']:['workspace.read','crm.read','quotations.read','orders.read','tasks.own','tasks.manage','projects.read','finance.read','procurement.read','service.read','service.manage','automation.read','automation.manage'];
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Employee'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path.endsWith('/operations/reports'))return {report:type,title:'[LOCAL FIXTURE] '+type,available:['sales','workload','delays','aging','expenses','procurement','service'].map(id=>({id,label:id})),period:{from:'2026-10-01',to:'2026-10-24',timezone:'Asia/Kolkata'},asOf:'2026-10-24T10:00:00Z',notice:'[LOCAL FIXTURE] Snapshot and activity dates are distinct. Unknown tax is not zero.',scope:'[LOCAL FIXTURE] Permitted company records only.',summary:[{label:'[LOCAL FIXTURE] Matching records',value:'2',format:'count'},...(type==='expenses'?[{label:'[LOCAL FIXTURE] Signed gross expenses',value:'1234',format:'money'}]:[])],groups:[{label:'[LOCAL FIXTURE] Source groups',items:[{label:'[LOCAL FIXTURE] '+'Long-source-label-'.repeat(10),count:'2',...(type==='expenses'?{amount:'1234',net:null}:{}),...(type==='procurement'?{quantity_milli:'1250'}:{})}]}],records:list([{id:fixtureCompany,kind:'tasks',label:'[LOCAL FIXTURE] Source task',status:'blocked',due:'2026-10-23',blocker_reason:'[LOCAL FIXTURE] Recorded blocker'}])};
  if(path.endsWith('/operations/field'))return {...list([{id:fixtureCompany,title:'[LOCAL FIXTURE] Assigned site task',status:'blocked',priority:'urgent',due_date:'2026-10-23',blocker_reason:'[LOCAL FIXTURE] Site access pending',overdue:true,checklist_remaining:2,prerequisites_remaining:1,evidence_required:true}]),view:'open',notice:'[LOCAL FIXTURE] Only current assigned work. Offline writes unavailable.'};
  return null;
 }

 if(growthFixture?.startsWith('retention')){
  const customer=growthFixture.includes('customer'),field=growthFixture==='retention-field',closed=growthFixture==='retention-customer-closed',permissions=customer?[]:['workspace.read','company.read',...(field?['service.assigned']:['service.read','service.manage'])],company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:field?'field_engineer':'owner',lifecycle:'active',status:'active',brand:{}},list=items=>({items,total:items.length,page:1,pageSize:20});
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Service user'},companies:customer?[]:[company],activeCompany:customer?null:company,permissions,customerPermissions:customer?['customer.profile','customer.orders.own']:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path.endsWith('/files'))return {canUpload:!customer,available:true,items:[]};
  if(path.includes('/record/service/'))return {kind:'service',record:{id:fixtureCompany,reference:'[LOCAL FIXTURE] Service request',issue:'[LOCAL FIXTURE] Repair request',status:closed?'closed':field?'in_progress':'resolved',revision:4,assignee_id:fixtureUser},company:{name:'[LOCAL FIXTURE] Company'},permissions,links:customer?{}:[],documents:list([]),history:list([]),staff:{},retention:{cycle:1,closureBasis:closed?'customer_confirmed':'none',escalation:{level:1,due:'2026-10-25'},notice:'[LOCAL FIXTURE] Customer confirmation is separate from technician resolution.',resolutions:[{id:fixtureStaff,cycle:1,summary:'[LOCAL FIXTURE] Actual repair proposed for review',responded_at:closed?'2026-10-24T10:00:00Z':null,accepted:closed?true:null,rating:closed?5:null,comment:closed?'[LOCAL FIXTURE] Working again':''}],records:list([{id:fixtureStaff,kind:'maintenance',recorded_on:'2026-10-24',details:{summary:'[LOCAL FIXTURE] Maintenance completed',reference:'[LOCAL FIXTURE] Evidence'},customer_visible:true}]),equipment:customer?undefined:[{id:fixtureStaff,brand:'[LOCAL FIXTURE]',model:'Model',serial:'TEST-ORIGINAL'}],visits:[]}};
  return null;
 }

 if(['funding','funding-sales'].includes(growthFixture)){
  const manager=growthFixture==='funding',permissions=['workspace.read','company.read',...(manager?['funding.read','funding.manage','funding.correct']:['funding.assigned.read','funding.assigned.update'])],company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:manager?'owner':'sales',lifecycle:'active',status:'active',brand:{}},list=items=>({items,total:items.length,page:1,pageSize:20}),record={id:fixtureCompany,kind:'loan',reference:'[LOCAL FIXTURE] Loan application',contact_id:fixtureStaff,project_id:null,revision:3,institution:'[LOCAL FIXTURE] Lender',programme:'[LOCAL FIXTURE] Supplied programme',application_reference:'[LOCAL FIXTURE] Application ref',requested_paise:'100000',approved_paise:'80000',disbursed_paise:'20000',decision:'approved',decision_on:'2026-10-24',decision_reference:'[LOCAL FIXTURE] Decision letter',status:'decision_recorded',assignee_id:fixtureUser,submitted_on:'2026-10-24',follow_up:'2026-10-25',next_action:'[LOCAL FIXTURE] Request update',notes:'[LOCAL FIXTURE] Private observations',customer_visible:false};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Responsible employee'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path.endsWith('/operations/options'))return list([{id:fixtureStaff,label:'[LOCAL FIXTURE] Related record'}]);
  if(path.endsWith('/files'))return {canUpload:true,available:true,items:[]};
  if(path.endsWith('/list/funding'))return {...list([record]),permissions};
  if(path.includes('/record/funding/'))return {record,permissions,contact:{name:'[LOCAL FIXTURE] Customer'},staff:{[fixtureUser]:'[LOCAL FIXTURE] Responsible employee'},links:[],documents:list([]),history:list([{action:'supporting_decision_recorded',notes:'[LOCAL FIXTURE] Supplied decision',created_at:'2026-10-24T10:00:00Z',metadata:{previous:{status:'under_review',decision:'pending',requested_paise:'100000',approved_paise:'0',disbursed_paise:'0'},next:{outcome:'approved',approvedPaise:'80000',reference:'[LOCAL FIXTURE] Actual letter',recordedOn:'2026-10-24'}}}]),funding:{notice:'[LOCAL FIXTURE] Internal tracking; decisions and disbursements are staff-entered, not provider verified.',canUpdate:true,disbursements:list([{id:fixtureStaff,amount_paise:'20000',posted_on:'2026-10-24',recipient:'[LOCAL FIXTURE] Customer',external_reference:'[LOCAL FIXTURE] Receipt',evidence_reference:'[LOCAL FIXTURE] Evidence',reason:'[LOCAL FIXTURE] Actual recorded funds'}])}};
  return null;
 }

 if(['installation','installation-field'].includes(growthFixture)){
  const field=growthFixture==='installation-field',permissions=['workspace.read','company.read','projects.read','projects.progress',...(field?[]:['projects.manage','inventory.read','inventory.manage'])],company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:field?'field_engineer':'owner',lifecycle:'active',status:'active',brand:{}},list=items=>({items,total:items.length,page:1,pageSize:20});
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Employee'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path.endsWith('/operations/options'))return list([{id:fixtureStaff,label:'[LOCAL FIXTURE] Matching stock'}]);
  if(path.includes('/operations/record/')){const kind=path.split('/').at(-2),record={id:fixtureCompany,reference:'[LOCAL FIXTURE] Project',revision:7,status:'active',name:'[LOCAL FIXTURE] Installation',warehouse:'[LOCAL FIXTURE] Store',unit:'unit',sku:'FIXTURE',manager_id:fixtureUser};
   const installation={notice:'[LOCAL FIXTURE] Staff records, not independent certification.',control:{legacy_closed:false,window_start:'2026-10-24',window_end:'2026-10-25',materials_mode:'stock',materials_reference:'',survey_reference:'[LOCAL FIXTURE] Review',schedule_reference:'[LOCAL FIXTURE] Agreed visit'},survey:{id:fixtureStaff,assessed_on:'2026-10-24',roof_type:'[LOCAL FIXTURE] Roof',usable_area:'[LOCAL FIXTURE] Observed area',roof_condition:'[LOCAL FIXTURE] Observation',electrical_notes:'[LOCAL FIXTURE] Inspection'},crew:[{id:fixtureStaff,name:'[LOCAL FIXTURE] Crew'}],checks:['safety','technical','commissioning','handover'].map((category,i)=>({id:fixtureStaff.slice(0,-1)+(i+3),title:'[LOCAL FIXTURE] '+category,category,outcome:i<2?'pass':'pending',required:true,evidence_reference:i<2?'[LOCAL FIXTURE] Evidence':'',notes:'[LOCAL FIXTURE] Observations'})),materials:[{id:fixtureStaff,item_id:fixtureStaff,name:'[LOCAL FIXTURE] Panel',warehouse:'[LOCAL FIXTURE] Store',unit:'unit',required_milli:'2000',reserved:'2000',consumed:'0',covered:true}],reservations:[],movements:[],utility:[],fingerprint:'fixture-only-readiness',ready:true,approved:false,surveyReady:true,scheduleReady:true,materialsReady:true,pendingChecks:[]};
   return {record,permissions,staff:{},team:[],history:list([]),documents:list([]),links:[],...(kind==='projects'?{installation}:{stock:{onHand:'5000',reserved:'2000',available:'3000'},movements:list([]),reservations:list([]),projectMaterials:[],projectReservations:[]})};
  }return null;
 }

 if(['finance','finance-unknown-cost'].includes(growthFixture)){
  const permissions=['workspace.read','company.read','finance.read','finance.manage','finance.reverse','orders.read','orders.manage','projects.read','projects.manage','projects.progress','tasks.own'],company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:'owner',lifecycle:'active',status:'active',brand:{}},list=items=>({items,total:items.length,page:1,pageSize:20});
  const summary={contract:'11800',gross_invoiced:'11800',credited:'1000',invoiced:'10800',collected:'10000',outstanding:'800',customer_credit:'0',unapplied:'1000',cash_received:'11000',unbilled:'1000',notice:'[LOCAL FIXTURE] Maintained records only, no bank verification.'},order={id:fixtureCompany,reference:'[LOCAL FIXTURE] Order',status:'confirmed',total_paise:'11800'},advances=[{id:fixtureStaff,external_reference:'[LOCAL FIXTURE] Advance',amount_paise:'3000',available:'1000',posted_on:'2026-10-24'}];
  const costs={gross:'3540',net:growthFixture==='finance-unknown-cost'?null:'3000',expenses:[],bills:[],reviewCurrent:false,fingerprint:'fixture-cost-review',eligible:growthFixture!=='finance-unknown-cost',profitability:null,notice:'[LOCAL FIXTURE] Margin unavailable until cost completeness is reviewed.'};
  const project={id:fixtureCompany,reference:'[LOCAL FIXTURE] Project',name:'[LOCAL FIXTURE] Installation',status:'active',financial:costs};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path.endsWith('/list/invoices'))return {...list([]),permissions,financeReport:{totals:summary,payable:{billed:'2360',paid:'1000',outstanding:'1360'},orders:list([{...order,financial:{summary,advances,refunds:[]}}]),projects:list([project])}};
  if(path.includes('/operations/record/')){const kind=path.split('/').at(-2),record={id:fixtureCompany,reference:'[LOCAL FIXTURE] '+kind,revision:1,status:kind==='invoices'?'issued':kind==='projects'?'active':'confirmed',total_paise:'4000',amount_paise:'2360',name:kind==='projects'?'[LOCAL FIXTURE] Project':undefined,order_id:fixtureCompany,project_id:null,assignee_id:fixtureUser};
   const financial=kind==='orders'?{summary,advances,refunds:[]}:kind==='projects'?costs:kind==='bills'?{balance:{paid:'1000',outstanding:'1360'},payments:[]}:{balance:{total_paise:'4000',credited:'1000',net_invoiced:'3000',settled:'3400',outstanding:'0',customer_credit:'400'},credits:[{id:fixtureStaff,reference:'[LOCAL FIXTURE] Credit note',amount_paise:'1000',posted_on:'2026-10-24'}],refunds:[],advances};
   if(kind==='invoices')record.snapshot={allocation:{label:'[LOCAL FIXTURE] Stage invoice',notice:'Original order terms are source agreement terms, not a partial tax breakdown.'}};
   return {record,financial,permissions,staff:{},history:list([]),documents:list([]),links:[],collections:kind==='invoices'?list([]):undefined,collected:'3400',outstanding:'0',team:kind==='projects'?[]:undefined};
  }
  return null;
 }

 if(growthFixture==='coordination'){
  const permissions=['workspace.read','company.read','projects.read','projects.manage','projects.progress','tasks.own','tasks.manage','members.read','members.manage'],company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:'owner',lifecycle:'active',status:'active',brand:{}},list=items=>({items,total:items.length,page:1,pageSize:20});
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path.endsWith('/transfer/preview'))return {workVersion:'fixture-preview-only',from:{name:'[LOCAL FIXTURE] Previous employee'},to:{name:'[LOCAL FIXTURE] Receiving employee'},counts:{tasks:2,stages:1},notice:'[LOCAL FIXTURE] Preview only. No work transferred.'};
  if(path.endsWith('/operations/options'))return list([{id:fixtureStaff,label:'[LOCAL FIXTURE] Receiving employee'}]);
  if(path.includes('/operations/record/')){const kind=path.includes('/projects/')?'projects':'tasks',stages=[{code:'survey',title:'[LOCAL FIXTURE] Site survey',position:10,status:'blocked',start_date:'2026-10-01',due_date:'2026-10-02',assignee_name:'[LOCAL FIXTURE] Employee',assignee_id:fixtureStaff,blocker_reason:'[LOCAL FIXTURE] Customer access pending',overdue:true,customer_visible:false,field_editable:true,evidence_required:true}];return {record:{id:fixtureCompany,revision:1,name:kind==='projects'?'[LOCAL FIXTURE] Installation':undefined,title:kind==='tasks'?'[LOCAL FIXTURE] Field task':undefined,status:kind==='projects'?'active':'blocked',assignee_id:fixtureStaff,manager_id:fixtureUser,due_date:'2026-10-02',start_date:'2026-10-01',blocker_reason:'[LOCAL FIXTURE] Customer access pending',evidence_required:true},permissions,staff:{[fixtureStaff]:'[LOCAL FIXTURE] Employee'},team:[{user_id:fixtureStaff,display_name:'[LOCAL FIXTURE] Employee'}],links:[],documents:list([]),history:list([{action:'assignment_changed',notes:'[LOCAL FIXTURE] Reason recorded',actor_name:'[LOCAL FIXTURE] Owner',created_at:'2026-10-24T10:00:00Z',metadata:{previousAssigneeId:fixtureUser,newAssigneeId:fixtureStaff,previousAssignee:'[LOCAL FIXTURE] Previous employee',newAssignee:'[LOCAL FIXTURE] Receiving employee'}}]),coordination:kind==='projects'?{stages,tasks:list([{id:fixtureStaff,title:'[LOCAL FIXTURE] Open work',status:'blocked',due_date:'2026-10-02'}]),currentStage:'survey',notice:'[LOCAL FIXTURE] Staff recorded timeline.'}:{checklist:[{id:fixtureStaff,label:'[LOCAL FIXTURE] Inspect mounting',required:true,done:false}],dependencies:[{id:fixtureStaff,title:'Restricted prerequisite',status:'pending',readable:false}],project:null,notice:'[LOCAL FIXTURE] Evidence reference only.'}};}
  return null;
 }

 if(growthFixture==='os-quote-sources'){
 const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Seller',role:'owner',role_label:'Owner',lifecycle:'active',status:'active',brand:{}},permissions=['workspace.read','company.read','crm.read','leads.read','quotations.read','quotations.manage'];
 if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Sales owner',accountType:'business',emailVerified:true},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
 if(path==='/api/companies/current/enquiries/'+fixtureCompany)return {enquiry:{id:fixtureCompany,title:'[LOCAL FIXTURE] Solar request',requested_item:'[LOCAL FIXTURE] Equipment',product_id:fixtureCompany,unit:'unit',quantity:'1'}};
 if(path==='/api/companies/current/quotation-sources')return {items:[{offer:{id:fixtureStaff,companyId:fixtureCompany,productId:fixtureCompany,revision:4,priceMode:'price_available',pricePaise:'12345',currency:'INR',unit:'unit',taxMode:'exclusive',taxRate:'18',availability:'in_stock'},product:{id:fixtureCompany,name:'[LOCAL FIXTURE] Solar equipment',brand:'[LOCAL FIXTURE]',model:'Model',unit:'unit',attributes:{},attribute_schema:{}}}],page:1,pageSize:20,total:1,notice:'[LOCAL FIXTURE] Recorded seller offer; not live stock.'};
 if(path==='/api/public/products')return {items:[{id:fixtureCompany,name:'[LOCAL FIXTURE] Catalogue item',brand:'[LOCAL FIXTURE]',model:'Model',unit:'unit',attributes:{}}],page:1,pageSize:20,total:1};
 if(path==='/api/companies/current/quotations/templates')return {items:[]};
 return null;
 }
 if(growthFixture==='os-auditor'){
 const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Audit company',role:'auditor',role_label:'Read-only Auditor',lifecycle:'active',status:'active',brand:{}},permissions=['workspace.read','company.read','company.setup.read','members.read','audit.read'];
 if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Auditor',accountType:'business',emailVerified:true},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
 if(path==='/api/companies/current/team')return {members:[{name:'[LOCAL FIXTURE] Owner',email:'owner@example.invalid',role:'owner',status:'active'}],readOnly:true,controls:null};
 if(path==='/api/companies/current/setup')return {company,profile:{business_type:'both',legal_name:'[LOCAL FIXTURE] Legal company',address:'[LOCAL FIXTURE] Address',district:'Kozhikode',state:'Kerala',pin_code:'673014'}};
 if(path==='/api/companies/current/audit')return {events:[{id:1,action:'controls.profile_saved',target_id:fixtureCompany,created_at:'2026-10-26T06:00:00Z',metadata:{reason:'[LOCAL FIXTURE] owner-approved profile',previous:null,next:{permissions:['workspace.read']}}}]};
 return null;
 }
 if(['people-controls','quote-review'].includes(growthFixture)){
  const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:'owner',role_label:'Owner',lifecycle:'active',status:'active',brand:{}},permissions=growthFixture==='quote-review'?['workspace.read','company.read','quotations.read','quotations.approve']:['workspace.read','company.read','company.setup.read','members.read','members.manage'];
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/companies/current/team')return {members:[{id:fixtureCompany,name:'[LOCAL FIXTURE] Owner',email:'owner@example.invalid',role:'owner',status:'active'},{id:fixtureStaff,name:'[LOCAL FIXTURE] Sales',email:'sales@example.invalid',role:'sales',status:'active'}],invitations:[],events:[],assignableRoles:['sales','field_engineer'],growth:{enabled:false},readOnly:false,emailAvailable:false,controls:{owner:true,templates:[{code:'telecaller',label:'Telecaller',baseRole:'sales',available:true,permissions:['workspace.read','company.read','crm.read'],limitations:'[LOCAL FIXTURE] Lead follow-up only.'}],profiles:[],teams:[],people:[{id:fixtureCompany,user_id:fixtureUser,name:'[LOCAL FIXTURE] Owner',role_id:'owner',status:'active',people_revision:1},{id:fixtureStaff,user_id:fixtureStaff,name:'[LOCAL FIXTURE] Sales',role_id:'sales',status:'active',people_revision:1}],bases:{sales:['workspace.read','company.read','crm.read','crm.manage','quotations.read','quotations.manage','quotations.send','quotations.approve'],field_engineer:['workspace.read','company.read','tasks.own']},policy:{revision:1,require_review:false,discount_limit_bps:10000,qualification_required:false,pipeline:[{code:'new',label:'New',category:'new',next:['contacted','lost']},{code:'contacted',label:'Contacted',category:'contacted',next:['won','lost']},{code:'won',label:'Won',category:'won',next:[]},{code:'lost',label:'Lost',category:'lost',next:['new']}]}}};
  if(path==='/api/companies/current/quotations/'+fixtureCompany)return {permissions,items:[],relatedOrders:[],reviewHistory:[],review:{required:true,limitBps:500,policyRevision:1},quote:{id:fixtureCompany,enquiry_id:fixtureCompany,reference:'[LOCAL FIXTURE] Review draft',version:1,revision:2,status:'draft',effective_status:'draft',review_status:'pending',created_by:fixtureStaff,issuer_snapshot:{},customer_snapshot:{},totals:{tax:'0',rounding:'Fixture only'},total_paise:'10000',tax_mode:'exempt',delivery_paise:'0',installation_paise:'0',valid_until:'2030-01-01'}};
  return null;
 }
 if(['customer-360','customer-360-sales'].includes(growthFixture)){
  const finance=growthFixture==='customer-360',permissions=['workspace.read','customers.read','crm.read','orders.read','tasks.own','quotations.read',...(finance?['finance.read','projects.read','service.read']:[])],company={id:fixtureCompany,name:'[LOCAL FIXTURE] Company',role:finance?'owner':'sales',lifecycle:'active',status:'active',brand:{}};
  const list=items=>({items,total:items.length,page:1,pageSize:20});
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Employee'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/companies/current/operations/record/contacts/'+fixtureCompany){
   const records={orders:list([{id:fixtureCompany,reference:'[LOCAL FIXTURE] Confirmed order',status:'confirmed'}]),tasks:list([{id:fixtureCompany,title:'[LOCAL FIXTURE] Call customer',status:'open',due_date:'2026-01-01'}]),leads:list([])};
   if(finance)records.invoices=list([{id:fixtureCompany,reference:'[LOCAL FIXTURE] Invoice',status:'issued',total_paise:'11800',collected:'1000'}]);
   return {record:{id:fixtureCompany,name:'[LOCAL FIXTURE] Customer',kind:'individual',revision:1},permissions,history:list([]),documents:list([]),links:[],customer360:{asOf:'2026-10-24T10:00:00Z',scope:'[LOCAL FIXTURE] Current company and permitted records.',records,financial:finance?{contract:'16800',invoiced:'11800',collected:'1000',outstanding:'10800',overdue:'0',unbilled:'5000',overInvoiced:'0',notice:'[LOCAL FIXTURE] Staff-recorded collections, not bank-verified.'}:null,responsibleLimit:100,responsible:[{id:fixtureCompany,kind:'orders',label:'[LOCAL FIXTURE] Confirmed order',user_id:fixtureUser,display_name:'[LOCAL FIXTURE] Responsible employee',membership_status:'active',status:'confirmed'}],nextActions:[{id:fixtureCompany,kind:'tasks',label:'[LOCAL FIXTURE] Follow-up',action:'[LOCAL FIXTURE] Call customer',due:'2026-01-01',priority:'urgent',overdue:true}],milestones:list([]),activity:list([]),files:list([{id:fixtureCompany,record_kind:'orders',record_id:fixtureCompany,filename:'[LOCAL FIXTURE] '+'long-document-name-'.repeat(8)+'.pdf',mime:'application/pdf',size:100}]),documents:list([]),quotations:list([]),...(finance?{payments:list([])}:{})}};
  }
  return null;
 }
 if(growthFixture==='public-profile-unverified'){
  const vendor={id:fixtureCompany,name:'[LOCAL FIXTURE] Unverified coverage company',city:'[LOCAL FIXTURE] Payyanur',description:'[LOCAL FIXTURE] Published profile',welcome_text:'[LOCAL FIXTURE] Welcome',canonical_path:'/storefront/'+fixtureCompany,services:['rooftop_installation'],primary_color:'#601c2b',secondary_color:'#292b29',accent_color:'#d8ab55'};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Customer',email:'customer@example.invalid'},companies:[],activeCompany:null,permissions:[],customerPermissions:['customer.profile','customer.enquiries.own','customer.quotations.own'],platformPermissions:[],csrfToken:'fixture-only'};
  if(path==='/api/public/vendors/'+fixtureCompany)return {vendor,areas:[{label:'[LOCAL FIXTURE] Payyanur',state:'Kerala',district:'Kannur',pin:''}],offers:{items:[],total:0,page:1,pageSize:20},categories:[],quotationCoverage:{verified:false,message:'[LOCAL FIXTURE] Coverage needs verification before a request can be sent.'}};
  if(path==='/api/customer/enquiry-options')return {product:null,vendor,discoverableProducts:[],categories:[],profile:null,submissionKey:fixtureStaff};
  return null;
 }
 if(growthFixture==='customer-directory'||growthFixture?.startsWith('customer-marketplace')){
  const mode=growthFixture.slice('customer-'.length),permissions=['customer.profile','customer.enquiries.own','customer.quotations.own','customer.orders.own','customer.installation.own'];
  if(path==='/api/auth/session')return {user:{id:mode.startsWith('marketplace')?fixtureStaff:fixtureUser,name:'[LOCAL FIXTURE] Customer',email:'customer@example.invalid'},companies:[],activeCompany:null,permissions:[],customerPermissions:permissions,platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:false};
  if(mode.startsWith('marketplace')&&path==='/api/customer/experience/marketplace-context')return {location:{state:'Kerala',district:'[LOCAL FIXTURE] District',pin:'673014'},support:{phone:'+918136906653'}};
  if(mode.startsWith('marketplace')&&path==='/api/public/products'){
   if(mode==='marketplace-error')return null;
   const categories=['Solar Panels','Solar Inverters','Solar Batteries & Storage','Complete Solar Systems','Solar Water Heating','Mounting Structures & Accessories','Solar Electrical Components','Solar Lighting & Pumps'].map((name,i)=>({id:'40000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),name,description:'[LOCAL FIXTURE] Category description',parent_id:null,discovery_key:['panels','inverters','storage','systems','heating','mounting','electrical','lighting-pumps'][i],display_order:i}));
   const items=mode==='marketplace-empty'?[]:[{id:fixtureCompany,name:'[LOCAL FIXTURE] Solar equipment',brand:'[LOCAL FIXTURE] Brand',model:'Example model',description:'[LOCAL FIXTURE] Supplied description',attributes:{rated_watts:400},attribute_schema:{rated_watts:{label:'Rated power',unit:'W'}},image_urls:[],offer_count:2,offer_previews:[{id:fixtureCompany,company_id:fixtureCompany,seller_name:'[LOCAL FIXTURE] Seller A',price_mode:'price_available',price_paise:1234500,currency:'INR',price_unit:'panel',tax_mode:'exclusive',availability:'in_stock'},{id:fixtureStaff,company_id:fixtureStaff,seller_name:'[LOCAL FIXTURE] Seller B',price_mode:'request_quote',price_paise:null,currency:'INR',price_unit:'panel',tax_mode:'unknown',availability:'unknown'}]}];
   return {items,total:items.length,page:1,pageSize:20,categories};
  }
  if(path==='/api/customer/enquiry-options'){const product={id:fixtureCompany,name:'[LOCAL FIXTURE] Solar equipment',category_id:'40000000-0000-4000-8000-000000000001',unit:'unit',kind:'product',category_name:'[LOCAL FIXTURE] Solar panels',image_urls:[],offer_count:2};return {categories:[],product:mode.startsWith('marketplace')?product:null,vendor:null,discoverableProducts:[product],profile:{phone:null},submissionKey:fixtureCompany};}
  if(path==='/api/public/locations/673014/localities')return {items:[{name:'[LOCAL FIXTURE] Harbour'},{name:'[LOCAL FIXTURE] Hills'}],notice:'[LOCAL FIXTURE] Reviewed locality'};
  if(path==='/api/public/locations/999999/localities')return {items:[],notice:'[LOCAL FIXTURE] No reviewed location'};
  if(path==='/api/customer/enquiry-matches')return {items:[{id:fixtureCompany,name:'[LOCAL FIXTURE] Eligible Solar',city:'[LOCAL FIXTURE] City',service_areas:['[LOCAL FIXTURE] Ernakulam']}],total:1,page:1,pageSize:20,discovery:{mapAvailable:false,nearbyRadiusKm:25,reason:'[LOCAL FIXTURE] Verified company coordinates are unavailable.'},nearby:null};
  if(path==='/api/public/vendors')return {items:[{id:fixtureCompany,name:'[LOCAL FIXTURE] Solar company',city:'Kochi',service_areas:[],offered_categories:[],business_type:'installer'}],total:1,page:1,pageSize:20,categories:[]};
  if(path==='/api/public/products')return {items:[],total:0,page:1,pageSize:20,categories:[]};
  if(path==='/api/customer/experience/overview')return {permissions,unreadCount:2,support:{phone:'+918136906653'},companies:[],sections:[],notifications:[],activity:[]};
  return null;
 }
 if(['account-customer','account-business'].includes(growthFixture)&&path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Separate account',email:'shared@example.invalid',accountType:growthFixture==='account-business'?'business':'customer'},companies:[],activeCompany:null,permissions:[],customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only',pinAvailable:true,pinEmailAvailable:true,recoveryAvailable:true};
 if(['signin','mobile-signin','pin-verification'].includes(growthFixture)&&path==='/api/auth/session')return {user:null,companies:[],activeCompany:null,permissions:[],customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:true,pinAvailable:growthFixture!=='signin',pinEmailAvailable:growthFixture!=='signin',
  ...(growthFixture==='pin-verification'?{localPinSignup:true}:{})};
 if(growthFixture==='release-tools'){
 if(path==='/api/companies/current/records/quotations/'+fixtureCompany+'/print')return '<!doctype html><html><head><script defer src="'+base+'/src/print-record.js"></script></head><body><h1>[LOCAL FIXTURE] private printable record</h1><button data-print>Print / save as PDF</button></body></html>';
 const company={id:fixtureCompany,name:'[LOCAL FIXTURE] solar company',role:'owner',lifecycle:'active',status:'active',brand:{}};
 if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner',email:'owner@example.invalid'},companies:[company],activeCompany:company,permissions:['workspace.read','company.brand.read','company.brand.manage','customers.manage','quotations.read','orders.read','orders.manage','service.read','service.manage','company.setup.read'],customerPermissions:[],platformPermissions:['platform.audit.read','platform.commercial.read'],csrfToken:'fixture',recoveryAvailable:false};
 if(path==='/api/companies/current/website')return {website:{revision:1,template:'warm',content:{title:'[LOCAL FIXTURE] solar for your home',introduction:'[LOCAL FIXTURE] company introduction',about:'[LOCAL FIXTURE] company description'},published_version_id:null},notice:'Private saved draft. No domain connected.'};
 if(path==='/api/auth/security')return {email:'owner@example.invalid',emailVerified:false,mfaAvailable:true,mfaEnabled:false,mailAvailable:false,recoveryCodesRemaining:0};
 if(path==='/api/platform/costs')return {items:[],totals:[]};
 if(path==='/api/platform/operations')return {release:'local-browser-fixture',database:{bytes:'1000',connections:1,max_connections:100},errorsLast15Minutes:0,heartbeats:[],mail:[],alertingConfigured:false};
 if(path==='/api/platform/white-label-requests'||path==='/api/platform/operations/mail'||path==='/api/companies/current/quotations/templates')return {items:[],notice:'Local read-only fixture'};
 if(path==='/api/companies/current/equipment'||path==='/api/companies/current/service-contracts')return {items:[],orders:[{id:fixtureCompany,reference:'[LOCAL FIXTURE] confirmed order'}],canManage:true,notice:'Local read-only fixture'};
 return null;
 }

 if(growthFixture==='automation'){
  const catalogue=[['followup','Lead follow-ups','leads'],['quotation','Quotation expiry','quotations'],['milestone','Installation milestones','projects'],['collection','Invoice follow-ups','invoices'],['service','Service follow-ups','service']].map(([kind,label,recordKind])=>({kind,label,recordKind,message:'[LOCAL FIXTURE] Review the saved date and source record.'}));
  const company={id:fixtureCompany,name:'[LOCAL FIXTURE] Solar company',role:'owner',role_label:'Owner',lifecycle:'active',status:'active',brand:{}};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Owner',email:'owner@example.invalid'},companies:[company],activeCompany:company,permissions:['workspace.read','automation.read','automation.manage','company.setup.read','crm.read','finance.read'],customerPermissions:['customer.profile'],platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:false};
  if(path==='/api/companies/current/automation')return {catalogue,rules:[],jobs:[{id:fixtureCompany,kind:'followup',record_id:fixtureCompany,audience:'staff',channel:'in_app',status:'dead',attempts:5,last_error:'DELIVERY_FAILED',created_at:new Date().toISOString(),available_at:new Date().toISOString()}],counts:[{status:'dead',count:1}],attempts:[{job_id:fixtureCompany,attempt:5,outcome:'dead',code:'DELIVERY_FAILED',created_at:new Date().toISOString()}],worker:null,page:1,pageSize:20,total:1,canManage:true,deliveryMeaning:'In-app only. Delivered does not mean read.'};
  if(path==='/api/reminders/preferences')return {enabled:true,kinds:catalogue.map(row=>row.kind),catalogue,channel:'in_app',description:'Optional automated in-app reminders.'};
  return null;
 }
 if(growthFixture==='customer-journey'){
  const id=fixtureCompany,product={id,name:'[LOCAL FIXTURE] Solar equipment',kind:'product',unit:'unit',attributes:{},attribute_schema:{},image_urls:[]},offer={id,product_id:id,company_id:id,vendor_name:'[LOCAL FIXTURE] Solar company',price_mode:'request_quote',availability:'unknown',tax_mode:'unknown',coverage_labels:['682001']};
  const quote={id,enquiry_id:id,reference:'[LOCAL FIXTURE] QUOTE',version:1,issuer_snapshot:{name:'[LOCAL FIXTURE] Solar company'},total_paise:'11800',totals:{tax:'1800'},tax_mode:'exclusive',valid_until:'2026-12-31',quote_date:'2026-10-19',installation_paise:'0',delivery_paise:'0',installation_scope:'Equipment only',effective_status:'sent'};
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] Customer',email:'customer@example.invalid'},companies:[],activeCompany:null,permissions:[],customerPermissions:['customer.profile','customer.enquiries.own','customer.quotations.own','customer.orders.own','customer.installation.own'],platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:false};
  if(path==='/api/customer/experience/journeys/'+id)return {enquiry:{id,title:'[LOCAL FIXTURE] Home solar request',status:'preferred'},quotations:[{id,label:quote.reference,status:'preferred',total_paise:'11800'}],orders:[{id,label:'[LOCAL FIXTURE] Order',status:'confirmed'}],projects:[{id,label:'[LOCAL FIXTURE] Installation',status:'active'}],invoices:[{id,label:'[LOCAL FIXTURE] Invoice',status:'issued'}],service:[{id,label:'[LOCAL FIXTURE] Service',status:'received'}],perSection:20};
  if(path==='/api/customer/files')return {items:[]};
  if(path==='/api/customer/equipment')return {items:[{id,order_id:id,order_reference:'MS-1',equipment_kind:'panel',brand:'MY SOLAR',model:'Panel',serial:'P1'}]};
  if(path==='/api/customer/experience/documents/orders/'+id)return {kind:'orders',id,title:'[LOCAL FIXTURE] Order',hasSnapshot:true,fileAvailable:false,exportFormats:['json','csv'],message:'Generated record exports are available. Uploaded files are not configured.'};
  if(path==='/api/public/products/'+id)return {product,offers:{items:[offer],total:1,page:1,pageSize:20}};
  if(path==='/api/public/products')return {items:[{...product,offer_count:1}],total:1,page:1,pageSize:20,categories:[]};
  if(path==='/api/customer/enquiry-options')return {product,vendor:null,categories:[],discoverableProducts:[{...product,category_id:'40000000-0000-4000-8000-000000000001',category_name:'[LOCAL FIXTURE] Solar panels',offer_count:1}],profile:{phone:''},submissionKey:id};
  if(path==='/api/customer/comparison')return {enquiry:{id,title:'[LOCAL FIXTURE] Home solar request'},quotations:[{quote,items:[],assistance:{questions:['Confirm installation scope'],notices:[]}}]};
  return null;
 }
 if(['owner-today','employee-today','setup'].includes(growthFixture)){
  const employee=growthFixture==='employee-today',setup=growthFixture==='setup',company={id:fixtureCompany,name:'[LOCAL FIXTURE] Solar company',role:employee?'field_engineer':'owner',role_label:employee?'Field engineer':'Owner',status:'active',lifecycle:setup?'onboarding':'active',brand:{}};
  const permissions=employee?['workspace.read','tasks.own','projects.assigned']:['workspace.read','company.read','company.setup.read','company.onboarding.manage','customers.read','customers.manage','crm.read','crm.manage','leads.read','quotations.read','quotations.manage','members.read','invitations.manage','tasks.own','tasks.manage','finance.read','finance.manage','orders.read','orders.manage','inventory.read','procurement.read','procurement.manage','automation.read'];
  if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL FIXTURE] User',email:'user@example.invalid'},companies:[company],activeCompany:company,permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:false};
  if(path==='/api/companies/current/operations/dashboard')return {boss:employee?null:{sales:{current:'5700000',previous:'134040000',periods:{current:{from:'2026-10-01',to:'2026-10-28'},previous:{from:'2026-09-01',to:'2026-09-30'}}},activeQuotations:2,team:{activeEmployees:3,overdueTasks:1}},cards:[{kind:'tasks',label:'Assigned tasks',value:0},{kind:'orders',label:'Confirmed orders',value:2}],events:[],priorities:[],outstanding:employee?null:'0',asOf:new Date().toISOString(),scope:'Fictional browser fixture; database behavior tested separately.',gettingStarted:employee?{}:{customers:0,leads:0,quotations:0,employees:0}};
  if(path==='/api/companies/current/setup/guide')return {company:{...company,revision:1,marketplace_status:'not_requested',storefront_published:false},guide:{completed:0,total:7,canManage:true,choices:{offers_mode:'undecided',team_mode:'undecided',opening_mode:'undecided',communications_reviewed:false},counts:{},communications:{emailConfigured:false,invitationMode:'email'},notice:'[LOCAL FIXTURE] Saved progress only; not activation or publication.',steps:[['company','Company details','/distributor/setup?step=profile'],['identity','Public identity','/distributor/setup?step=brand'],['coverage','Services & coverage','/distributor/setup?step=business'],['offers','Catalogue & your offers','/distributor/offers'],['team','Team access','/distributor/team'],['opening','Opening records','/distributor/setup?step=guide'],['communications','Communication settings','/distributor/setup?step=guide']].map(([id,title,url])=>({id,title,url,state:'todo',detail:'[LOCAL FIXTURE] Review and save actual company records.'}))}};
  if(path==='/api/companies/current/setup')return {workspacePlan:{products:['solar_panels'],team:[{role:'telecaller',count:2}]},company:{...company,revision:1},profile:{business_type:'installer'},brand:{},business:{services:[],service_areas:[],rooftop_available:false,preferred_contact:'email',marketplace_requested:false},onboarding:{profile_saved_at:'2026-10-01',brand_saved_at:'2026-10-01'},history:[],members:[],activity:[],defaults:{},logoHosts:[]};
  return null;
 }
 const enabled=growthFixture==='pro',access={enabled,priceLabel:'₹5,999 + GST/month'},permissions=['workspace.read','company.read','company.setup.read','members.read','members.manage','invitations.manage','partners.read','partners.manage','tasks.own','tasks.manage'];
 if(path==='/api/auth/session')return {user:{id:fixtureUser,name:'[LOCAL BROWSER FIXTURE] Owner',email:'owner@example.invalid'},companies:[{id:fixtureCompany,name:'[LOCAL BROWSER FIXTURE] Company',role:'owner',role_label:'Owner',status:'active',lifecycle:'active',brand:{}}],activeCompany:{id:fixtureCompany,name:'[LOCAL BROWSER FIXTURE] Company',role:'owner',role_label:'Owner',status:'active',lifecycle:'active',brand:{}},permissions,customerPermissions:[],platformPermissions:[],csrfToken:'fixture-only',recoveryAvailable:false};
 if(path==='/api/companies/current/team')return {growth:access,members:[{id:'30000000-0000-4000-8000-000000000001',user_id:fixtureUser,name:'[LOCAL BROWSER FIXTURE] Owner',email:'owner@example.invalid',role:'owner',status:'active'},{id:'30000000-0000-4000-8000-000000000002',user_id:fixtureStaff,name:'[LOCAL BROWSER FIXTURE] Executive',email:'executive@example.invalid',role:'part_time_sales',status:'suspended',staff_details:{state:'Kerala',city:'Kochi',territory:'Ernakulam'},staff_revision:1}],invitations:[],events:[],assignableRoles:['sales','supervisor','field_engineer','inventory_manager','accounts','part_time_sales'],available:true,emailAvailable:false,readOnly:false};
 if(path==='/api/companies/current/partners')return {access,page:1,items:[],incoming:[],employees:[],events:[]};
 return null;
}
let holdQuoteTemplates=false,heldQuoteTemplates=null;
let inspectFailure=async()=>({});
const check=(name,ok,detail='')=>{checks.push({name,passed:!!ok,detail});process.stdout.write((ok?'PASS ':'FAIL ')+name+(detail?' · '+detail:'')+'\n');};
try{
 let port;for(let i=0;i<400;i++){try{port=Number((await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{}await delay(100);}if(!port)throw new Error('Browser debugging endpoint did not start.');
 const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=targets.find(x=>x.type==='page');ws=new WebSocket(target.webSocketDebuggerUrl);await once(ws,'open');let id=0;const pending=new Map();ws.addEventListener('error',()=>diagnostics.push('Browser WebSocket error'));ws.addEventListener('close',()=>diagnostics.push('Browser WebSocket closed'));ws.addEventListener('message',async event=>{const data=JSON.parse(typeof event.data==='string'?event.data:await event.data.text());if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.exception?.description||data.params.exceptionDetails.text);if(data.method==='Fetch.requestPaused'){try{const request=fixtureRequest(data.params.request);const local=customerExportFixture(request)||pinVerificationFixture(request);if(local){await send('Fetch.fulfillRequest',{requestId:data.params.requestId,...local});return;}const value=growthFixture&&(request.method==='GET'||growthFixture==='coordination'&&new URL(request.url).pathname.endsWith('/transfer/preview'))?growthData(new URL(request.url).pathname,new URL(request.url).searchParams):null;if((['os-quote-sources','people-controls','coordination','finance','installation','funding'].includes(growthFixture)||growthFixture?.startsWith('retention'))&&request.method==='POST'&&(new URL(request.url).pathname.startsWith('/api/companies/current/')||new URL(request.url).pathname.startsWith('/api/customer/')))lastPeoplePayload={path:new URL(request.url).pathname,body:JSON.parse(request.postData||'{}'),headers:Object.fromEntries(Object.entries(request.headers).map(([k,v])=>[k.toLowerCase(),v]))};if(holdQuoteTemplates&&growthFixture==='os-quote-sources'&&new URL(request.url).pathname==='/api/companies/current/quotations/templates'){heldQuoteTemplates={id:data.params.requestId,value:fixtureResponse(request,value)};return;}if(holdFundingFiles&&growthFixture==='funding'&&new URL(request.url).pathname==='/api/companies/current/files'){heldFundingFiles={id:data.params.requestId,value:fixtureResponse(request,value)};return;}if(holdMarketplaceProducts&&new URL(request.url).pathname==='/api/public/products'){heldMarketplaceProducts={id:data.params.requestId,value:fixtureResponse(request,value)};return;}if(holdMarketplaceContext&&new URL(request.url).pathname==='/api/customer/experience/marketplace-context'){heldMarketplaceContext={id:data.params.requestId,value:fixtureResponse(request,value)};return;}if(growthFixture==='mobile-signin'&&request.method==='POST'&&new URL(request.url).pathname.startsWith('/api/auth/business-signup/')){lastPeoplePayload={path:new URL(request.url).pathname,body:JSON.parse(request.postData||'{}')};const action=new URL(request.url).pathname.split('/').at(-1);const result=businessEmailBlocked?{error:{code:'SIGNUP_EMAIL_UNAVAILABLE',message:'[LOCAL FIXTURE] Verification email unavailable. No account was created.'}}:action==='request'?{challenge:fixtureCompany,message:'[LOCAL FIXTURE] Queued, not delivered.'}:action==='verify'?{verified:true,email:lastPeoplePayload.body.email||'signup@example.invalid'}:null;if(result){await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:businessEmailBlocked?503:action==='request'?202:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(result)).toString('base64')});return;}}if(['signin','mobile-signin'].includes(growthFixture)&&request.method==='POST'&&['/api/auth/login','/api/auth/pin/login'].includes(new URL(request.url).pathname)){await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:403,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({error:{code:'MFA_REQUIRED',message:'Enter your authenticator or recovery code to finish signing in.'}})).toString('base64')});return;}if(growthFixture==='mobile-signin'&&request.method==='POST'&&['/api/auth/register','/api/auth/register/confirm'].includes(new URL(request.url).pathname))lastPeoplePayload={path:new URL(request.url).pathname,body:JSON.parse(request.postData||'{}')};if(growthFixture==='mobile-signin'&&request.method==='POST'&&['/api/auth/register','/api/auth/pin/register/request','/api/auth/pin/reset/request','/api/auth/password-reset/request'].includes(new URL(request.url).pathname)){lastPeoplePayload={path:new URL(request.url).pathname,body:JSON.parse(request.postData||'{}')};await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:202,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify({challenge:fixtureCompany,message:'[LOCAL FIXTURE] Email queued; delivery not confirmed.'})).toString('base64')});return;}if(growthFixture){if(new URL(request.url).pathname.includes('/records/quotations/')){const headers=Object.fromEntries(Object.entries(request.headers).map(([k,v])=>[k.toLowerCase(),v]));privatePrintContext=headers['x-company-id']===fixtureCompany&&headers['x-account-id']===fixtureUser;}await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:value?200:503,responseHeaders:[{name:'Content-Type',value:typeof value==='string'?'text/html':'application/json'},{name:'Cache-Control',value:'no-store'}],body:Buffer.from(typeof value==='string'?value:JSON.stringify(fixtureResponse(request,value||{error:{code:'LOCAL_FIXTURE_ONLY',message:'This browser fixture does not perform business actions.'}}))).toString('base64')});}else await send('Fetch.continueRequest',{requestId:data.params.requestId});}catch(error){errors.push(error.message);}}if(data.id&&pending.has(data.id)){const p=pending.get(data.id);pending.delete(data.id);clearTimeout(p.timer);data.error?p.reject(new Error(data.error.message)):p.resolve(data.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(new Error('Browser command timed out: '+method));},45000);pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 inspectFailure=()=>evaluate(`({path:location.hash,customerModule:typeof CustomerDashboard,sessionLoading:Account.session.loading,sessionError:Account.session.error,fixtureResources:performance.getEntriesByType('resource').filter(x=>x.name.includes('/api/')).slice(-8).map(x=>new URL(x.name).pathname),heading:document.querySelector('main h1')?.textContent,main:document.querySelector('main')?.textContent.slice(0,1200),catalogue:document.querySelector('.cd-catalogue')?.textContent,products:document.querySelectorAll('.cd-product').length,bodyClass:document.querySelector('.customer-desktop-shell')?.className})`);
 const wait=async expression=>{for(let i=0;i<150;i++){if(await evaluate(expression))return;await delay(100);}throw new Error('Browser state timed out: '+expression);};
 const chooseQuoteLocation=async(name,value)=>{
  const field=JSON.stringify('[data-quote-location-field="'+name+'"] input[role=combobox]');
  const input='document.querySelector('+field+')';
  await wait(`${input} && !${input}.disabled`);
  await evaluate(`${input}.focus();${input}.select()`);
  await send('Input.insertText',{text:value});
  const listbox=`document.getElementById(${input}.getAttribute('aria-controls'))`;
  const option=`Array.from(${listbox}?.querySelectorAll('[role=option]') || []).find(item=>item.textContent.trim()===${JSON.stringify(value)})`;
  await wait(`!!(${option})`);
  await evaluate(`(${option}).scrollIntoView({block:'nearest',behavior:'instant'})`);
  const point=await evaluate(`(()=>{const r=(${option}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});
  await wait(`document.getElementById('purchase-enquiry').elements.namedItem(${JSON.stringify(name)}).value===${JSON.stringify(value)}
    && ${input}.getAttribute('aria-expanded')!=='true'`);
 };
 const openDashboardLanguage=async()=>{
  await evaluate("document.querySelector('button.cd-language-trigger').focus()");
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await wait("document.querySelectorAll('.cd-language-surface [role=listbox] [role=option]').length===13");
 };
 const selectDashboardLanguage=async(language)=>{
  await openDashboardLanguage();
  const selector=JSON.stringify('.cd-language-surface [role=listbox] [role=option][data-key="'+language+'"]');
  await evaluate(`document.querySelector(${selector}).scrollIntoView({block:'nearest'})`);
  const point=await evaluate(`(()=>{const r=document.querySelector(${selector}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  await wait(`document.documentElement.lang===${JSON.stringify(language)} && !document.querySelector('.cd-language-surface [role=listbox]') && !!document.querySelector('button.cd-language-trigger')`);
 };
 const navigate=async hash=>{await send('Page.navigate',{url:base+'/#'+hash});await wait(`typeof currentPath!=='undefined' && currentPath===${JSON.stringify(hash.split('?')[0])} && document.querySelector('main:not([aria-busy="true"])')?.textContent.trim().length>0`);await delay(150);};
 const checkTvSalesOverview = async () => {
  // Resize the mounted chart as a user would when moving the dashboard to a TV and back.
  for (const [width,height] of [[1920,1080],[2560,1440],[3840,2160],[1920,1080]]) {
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
   await wait(`(() => {
    const host = document.querySelector('.boss-sales-plot');
    const svg = host?.querySelector('svg.apexcharts-svg');
    if (!svg || svg.querySelectorAll('.apexcharts-bar-area').length !== 2) return false;
    const plot = host.getBoundingClientRect(), chart = svg.getBoundingClientRect();
    return plot.height > 0 && Math.abs(plot.width-chart.width) <= 2 && Math.abs(plot.height-chart.height) <= 2;
   })()`);
   const state = await evaluate(`(() => {
    const panel = document.querySelector('.boss-sales'), bounds = panel.getBoundingClientRect();
    const labels = [...panel.querySelectorAll('.boss-sales-totals dt, .boss-sales-totals dd')];
    const note = panel.querySelector('.boss-note'), report = panel.querySelector('a[href*="report=sales"]');
    const bars = [...panel.querySelectorAll('svg.apexcharts-svg .apexcharts-bar-area')];
    const elements = [panel.querySelector('h2'), report, ...labels, note, ...bars];
    const axisLabels = [...panel.querySelectorAll('.apexcharts-yaxis-label, .apexcharts-xaxis-label')]
     .filter(node => node.getBoundingClientRect().height > 0);
    const [previous,current] = bars.map(node => node.getBoundingClientRect());
    return {
     values: labels.filter(node => node.tagName === 'DD').map(node => node.textContent.trim()),
     sharedScale: previous.width > current.width && Math.abs(current.width-previous.width*57000/1340400) <= 2,
     smallestText: Math.min(...[...labels, note, report, ...axisLabels].map(node => parseFloat(getComputedStyle(node).fontSize))),
     fits: elements.every(node => {
      if (!node) return false;
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.left >= bounds.left-1 && box.right <= bounds.right+1
       && box.top >= bounds.top-1 && box.bottom <= bounds.bottom+1;
     }) && panel.scrollWidth <= panel.clientWidth+1 && panel.scrollHeight <= panel.clientHeight+1,
     labelsReadable: labels.every(node => node.scrollWidth <= node.clientWidth+1),
     singleLineTotals: labels.filter(node => node.tagName === 'DD').every(node => {
      const text = document.createRange();
      text.selectNodeContents(node);
      return text.getBoundingClientRect().height < 1.6 * parseFloat(getComputedStyle(node).lineHeight);
     })
    };
   })()`);
   check('Sales Overview shows both exact totals at '+width+'x'+height,
    state.values.join('|') === '₹13,40,400.00|₹57,000.00');
   check('Sales Overview fits heading, report, both bars, labels and note at '+width+'x'+height, state.fits && state.labelsReadable);
   check('Sales Overview keeps each full rupee total on a single line at '+width+'x'+height, state.singleLineTotals);
   check('Sales Overview plots both rupee amounts on one horizontal scale at '+width+'x'+height, state.sharedScale);
   check('Sales Overview scales its period, report and axis text at '+width+'x'+height,
    state.smallestText >= (width >= 3840 ? 18 : 14), state.smallestText+'px');
  }
 };
 const checkSigninCountryPicker = async () => {
  await navigate('/customer/login');
  await wait("!!document.querySelector('#signin-dialog .calling-code-trigger')");
  const press = async (key, windowsVirtualKeyCode) => {
   for (const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode});
  };
  const formData = "new FormData(document.getElementById('account-login'))";
  check('customer calling code defaults to India',await evaluate(
   `${formData}.get('countryCode') === '+91' && document.querySelector('.calling-code-trigger').textContent.includes('🇮🇳')`
  ));
  await evaluate("document.querySelector('.calling-code-trigger').focus()");
  await press('Enter',13);
  await wait("!!document.querySelector('#signin-dialog [role=listbox] [role=option]')");
  await press('Escape',27);
  await wait("document.querySelector('#signin-dialog:modal') && !document.querySelector('[role=listbox]')");
  check('closing the calling-code menu restores keyboard focus in the sign-in dialog',
   await evaluate("document.activeElement.matches('.calling-code-trigger')"));
  await press('Enter',13);
  await wait("!!document.querySelector('#signin-dialog input[type=search]')");
  await evaluate("document.querySelector('#signin-dialog input[type=search]').focus()");
  await send('Input.insertText',{text:'United Kingdom'});
  await wait("Array.from(document.querySelectorAll('#signin-dialog [role=option]')).some(item => item.textContent.includes('United Kingdom'))");
  const point = await evaluate(`(() => {
   const option = Array.from(document.querySelectorAll('#signin-dialog [role=option]')).find(item => item.textContent.includes('United Kingdom'));
   option.scrollIntoView({block:'nearest'});
   const box = option.getBoundingClientRect();
   const x = box.left + box.width / 2, y = box.top + box.height / 2;
   return option.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
  })()`);
  check('calling-code choices are clickable inside the modal',Boolean(point));
  if(point) {
   await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
   await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
   await wait(`${formData}.get('countryCode') === '+44' && document.activeElement.name === 'mobile' && !document.querySelector('#signin-dialog [role=listbox]')`);
   check('selected flag and submitted calling code agree',await evaluate(
    `document.querySelector('.calling-code-trigger').textContent.includes('🇬🇧') && ${formData}.getAll('countryCode').length === 1`
   ));
  }
  await evaluate("document.querySelector('.calling-code-trigger').focus()");
  await press('Enter',13);
  await wait("!!document.querySelector('#signin-dialog input[type=search]')");
  await evaluate("document.querySelector('#signin-dialog input[type=search]').focus()");
  await send('Input.insertText',{text:'Canada'});
  await wait("Array.from(document.querySelectorAll('#signin-dialog [role=option]')).some(item => item.textContent.includes('Canada'))");
  await press('ArrowDown',40);
  await press('Enter',13);
  await wait(`${formData}.get('countryCode') === '+1' && document.activeElement.name === 'mobile'`);
  check('keyboard country selection preserves the flag for a shared calling code and returns to the mobile field',
   await evaluate("document.querySelector('.calling-code-trigger').textContent.includes('🇨🇦')"));
 };
 const checkPinLoginVerification = async () => {
  const previous=growthFixture;
  growthFixture='pin-verification';
  try {
   await evaluate('Account.refresh()');
   await navigate('/customer/login');
   check('PIN login asks only for credentials',await evaluate("!!document.querySelector('#account-login [name=pin]') && !document.querySelector('#signin-dialog [name=otp],.pin-delivery-options')"));
   await navigate('/recover?method=pin');
   const recovery = '#recovery-dialog [data-pin-recovery]';
   await wait(`!!document.querySelector('${recovery} input[name=mobile]')`);
   check('recovery offers only email',await evaluate(`document.querySelector('${recovery} button[type=submit]').textContent.trim()==='Send email code' && !document.querySelector('${recovery} a[href*=verifyRecoveryPhone]')`));
   await evaluate(`document.querySelector('${recovery} input[name=mobile]').value='9876540000';document.querySelector('${recovery} button[type=submit]').click()`);
   await wait(`!!document.querySelector('${recovery} input[name=otp]')`);
   check('email recovery sends the registered number with CSRF and enforces resend cooldown',pinVerificationRequests.at(-1)?.input.mobile==='9876540000' && pinVerificationRequests.at(-1)?.csrf==='fixture-only' && await evaluate(`document.querySelector('${recovery} .pin-verification-actions button').disabled`));
   await wait(`!document.querySelector('${recovery} .pin-verification-actions button').disabled`);
   const previousSend=pinVerificationRequests.at(-1);
   await evaluate(`document.querySelector('${recovery} .pin-verification-actions button').click()`);
   await wait(`!!document.querySelector('${recovery} [role=timer]')`);
   check('email recovery resends for the original mobile',pinVerificationRequests.at(-1)!==previousSend && JSON.stringify(pinVerificationRequests.at(-1)?.input)===JSON.stringify(previousSend.input));
  } finally {growthFixture=previous;await evaluate('Account.refresh()');}
 };
 const runCustomerExportChecks = async () => {
  const dir = resolve(profile,'exports');
  await mkdir(dir,{recursive:true});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir});
  await navigate(`/customer/documents?kind=orders&id=${fixtureCompany}`);
  await wait(`!!document.querySelector('a[href*="format=html"][target="_blank"]')`);
  // Retain a reference for inspection of the real browser popup after the application severs its opener.
  await evaluate(`window.__originalOpen = window.open; window.open = (...args) => window.__exportTab = window.__originalOpen(...args)`);
  try {
   await send('Runtime.evaluate',{expression:`document.querySelector('a[href*="format=html"][target="_blank"]').click()`,userGesture:true});
   await wait(`window.__exportTab?.document.querySelector('iframe.private-site-preview')?.srcdoc.includes('Saved order')`);
   check('customer printable HTML opens in an isolated popup with printing permitted',await evaluate(`(() => {
    const frame = window.__exportTab.document.querySelector('iframe');
    return window.__exportTab.opener === null && frame.contentDocument === null && frame.sandbox.contains('allow-scripts') && frame.sandbox.contains('allow-modals') && !frame.sandbox.contains('allow-same-origin');
   })()`));
  } finally {
   await evaluate(`window.__exportTab?.close(); window.open = window.__originalOpen; delete window.__exportTab; delete window.__originalOpen`);
  }
  for (const [format,filename] of [['csv','solar-order.csv'],['json','Solar order ₹.json']]) {
   await send('Runtime.evaluate',{expression:`document.querySelector('a[download][href*="format=${format}"]').click()`,userGesture:true});
   let received = false;
   for (let attempt = 0; attempt < 100 && !received; attempt++) {
    try { received = await readFile(resolve(dir,filename),'utf8') === exportPayloads[format].content; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!received) await delay(50);
   }
   check('customer '+format.toUpperCase()+' download preserves the response filename and contents',received);
  }
  await navigate('/customer/equipment');
  await wait(`!!document.querySelector('a[href*="/api/customer/handover/"]')`);
  await evaluate(`window.__originalOpen = window.open; window.open = () => null; document.querySelector('a[href*="/api/customer/handover/"]').click()`);
  try {
   await wait(`document.querySelector('a[href*="/api/customer/handover/"] + iframe.private-site-preview')?.srcdoc.includes('Customer handover record')`);
   check('a browser-blocked popup opens the customer equipment handover inline in a sandbox',await evaluate(`(() => {
    const frame = document.querySelector('a[href*="/api/customer/handover/"] + iframe');
    return frame.contentDocument === null && frame.sandbox.contains('allow-modals') && !frame.sandbox.contains('allow-same-origin');
   })()`));
  } finally {
   await evaluate(`window.open = window.__originalOpen; delete window.__originalOpen; document.querySelector('a[href*="/api/customer/handover/"] + iframe')?.remove()`);
  }
  check('each protected customer export and handover sends the session CSRF token and account header',[...Object.keys(exportPayloads),'handover'].every(format=>exportRequests.get(format)));
  const resources = await Promise.all(['/styles.css','/organization.css','/src/print-record.js'].map(path=>fetch(base+path)));
  check('public print styles and script can load from the isolated record',resources.every(response=>response.ok && response.headers.get('Cross-Origin-Resource-Policy') === 'cross-origin') && (await resources[2].text()).includes('window.print()'));
 };
 const runOnboardingChecks=async()=>{
 for(const mode of ['account-business','setup']){
  growthFixture=mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
   // Changing viewport on the same hash intentionally preserves entered values.
   // Open a fresh form before checking defaults at each width.
   await navigate('/');await navigate(mode==='setup'?'/distributor/setup?step=profile':'/distributor/onboarding');await wait('!!document.querySelector("[data-company-location]")');
   if(mode==='account-business')await evaluate('(()=>{const f=document.querySelector("[data-scs-form]");f.elements.name.value="[LOCAL FIXTURE] Company";f.querySelector("[name=businessPreset][value=both]").click();f.querySelector("[data-scs-next]").click();f.querySelector(".scs-location").open=true;})()');
   check('company country defaults to India and district waits for state '+mode+' '+width,await evaluate('document.querySelector("[name=countryCode]").value==="IN" && document.querySelector("[name=state]").options.length===37 && document.querySelector("[name=district]").disabled && document.documentElement.scrollWidth<=innerWidth+2'));
   await evaluate('(()=>{const s=document.querySelector("[data-company-location] [name=state]");s.value="Kerala";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
   check('Kerala provides Kozhikode and 14 district options '+mode+' '+width,await evaluate('document.querySelector("[name=district]").options.length===16 && [...document.querySelector("[name=district]").options].some(o=>o.value==="Kozhikode") && !document.querySelector("[name=district]").disabled'));
   await evaluate('(()=>{const d=document.querySelector("[name=district]");d.value="__other__";d.dispatchEvent(new Event("change",{bubbles:true}));})()');
   check('unlisted district supports accessible manual entry '+mode+' '+width,await evaluate('document.activeElement.name==="districtOther" && document.activeElement.required && !document.activeElement.disabled'));
   await evaluate('(()=>{const s=document.querySelector("[data-company-location] [name=state]");s.value="Tamil Nadu";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
   check('state change clears stale district '+mode+' '+width,await evaluate('document.querySelector("[name=district]").value==="" && [...document.querySelector("[name=district]").options].some(o=>o.value==="Chennai") && ![...document.querySelector("[name=district]").options].some(o=>o.value==="Kozhikode") && document.querySelector("[name=districtOther]").disabled'));
  }
 }

 growthFixture='account-business';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/onboarding');await wait('!!document.querySelector("#account-company-create")');
 check('company creation form has a retry UUID without granting activation',await evaluate('/^[0-9a-f-]{36}$/.test(document.querySelector("#account-company-create [name=operationKey]").value) && !Account.activeCompany && document.querySelector(".scs-private").textContent.includes("not public until MY SOLAR reviews")'));

 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/');await navigate('/distributor/onboarding');await wait('!!document.querySelector("[data-scs-form]")');
  check('SIA setup has default email and starts at company step '+width,await evaluate('document.querySelector("[name=email]").value===Account.user.email && document.querySelector("[name=email]").readOnly && !document.querySelector("[data-scs-step]:nth-of-type(1)").hidden && document.querySelector("[data-scs-step]:nth-of-type(2)").hidden'));
  await evaluate('document.querySelector("[data-scs-next]").click()');
  check('SIA stops an incomplete first step '+width,await evaluate('!document.querySelector("[data-scs-step]:nth-of-type(1)").hidden'));
  await evaluate('(()=>{const f=document.querySelector("[data-scs-form]");f.elements.name.value="[LOCAL FIXTURE] Company";f.querySelector("[name=businessPreset][value=both]").click();f.querySelector("[data-scs-next]").click();f.elements.emergencyContact.value="9000000000";f.elements.emergencyContact.dispatchEvent(new Event("input",{bubbles:true}));f.elements.state.value="Kerala";f.elements.state.dispatchEvent(new Event("change",{bubbles:true}));f.elements.district.value="Kozhikode";})()');
  check('SIA contact step keeps WhatsApp synchronized '+width,await evaluate('!document.querySelectorAll("[data-scs-step]")[1].hidden && document.querySelector("[name=whatsapp]").value==="9000000000" && document.documentElement.scrollWidth<=innerWidth+2'));
  await evaluate('document.querySelector("[data-scs-next]").click()');
  await evaluate('document.querySelector("[data-scs-next]").click()');
  check('SIA requires a service area for the customer listing '+width,await evaluate('!document.querySelectorAll("[data-scs-step]")[2].hidden && !document.querySelector("[name=serviceAreas]").checkValidity()'));
  await evaluate('(()=>{const f=document.querySelector("[data-scs-form]");f.elements.serviceAreas.value="[LOCAL FIXTURE] Kozhikode";f.querySelector("[data-scs-next]").click();})()');
  check('SIA requires a service for the customer listing '+width,await evaluate('!document.querySelectorAll("[data-scs-step]")[2].hidden && document.querySelector("#account-feedback").textContent.includes("Choose at least one service")'));
  await evaluate('(()=>{const f=document.querySelector("[data-scs-form]");f.querySelector("[name=listingServices][value=solar_panels]").click();f.querySelector("[data-scs-next]").click();})()');
  check('SIA product step uses ten genuine choices '+width,await evaluate('!document.querySelectorAll("[data-scs-step]")[3].hidden && document.querySelectorAll("[name=planProducts]").length===10'));
  await evaluate('document.querySelector("[data-scs-next]").click()');
  check('SIA requires a product or other description '+width,await evaluate('document.querySelector("#account-feedback").textContent.includes("Choose a product category") && !document.querySelectorAll("[data-scs-step]")[3].hidden'));
  await evaluate('(()=>{document.querySelector("[name=planProducts][value=solar_panels]").click();document.querySelector("[data-scs-next]").click();document.querySelector("[data-scs-role=telecaller]").click();const n=document.querySelector("[data-scs-count=telecaller]");n.value="2";n.dispatchEvent(new Event("input",{bubbles:true}));})()');
  check('SIA team grid and live summary fit '+width,await evaluate('!document.querySelectorAll("[data-scs-step]")[4].hidden && document.querySelectorAll("[data-scs-role]").length===13 && document.querySelector("[data-scs-summary]").textContent.includes("2 people planned") && document.documentElement.scrollWidth<=innerWidth+2'));
  check('SIA selected count enables and unselected counts stay disabled '+width,await evaluate('!document.querySelector("[data-scs-count=telecaller]").disabled && document.querySelector("[data-scs-count=director]").disabled'));
  await evaluate('document.querySelector("[data-scs-confirm]").click()');
  check('SIA serializes confirmed roles without permission claims '+width,await evaluate('(()=>{const p=SiaCompanySetup.values(document.querySelector("[data-scs-form]"));return p.team[0].role==="telecaller" && p.team[0].count===2 && p.products[0]==="solar_panels" && !Object.hasOwn(p,"permissions") && !Account.activeCompany;})()'));
  if(width===390||width===1440){await evaluate('window.scrollTo(0,0)');await writeFile(resolve(output,'sia-company-team-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
  await evaluate('document.querySelector("[data-scs-back]").click()');
  check('SIA back preserves chosen products '+width,await evaluate('document.querySelector("[name=planProducts][value=solar_panels]").checked && !document.querySelectorAll("[data-scs-step]")[3].hidden'));
 }

 await evaluate('document.querySelector("[data-scs-next]").click();document.querySelector("[data-scs-save]").click()');await wait('document.querySelector("#account-feedback").textContent.includes("does not perform business actions")');
 check('SIA failed company save retains the reviewed plan and shows no success',await evaluate('!!document.querySelector("#account-company-create") && !Account.activeCompany && document.querySelector("[data-scs-role=telecaller]").checked && document.querySelector("[data-scs-count=telecaller]").value==="2" && !document.querySelector("[data-scs-save]").disabled'));
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 check('SIA placeholder respects reduced motion',await evaluate('getComputedStyle(document.querySelector(".sia-orb-core")).animationName==="none"'));
 await send('Emulation.setEmulatedMedia',{features:[]});
 growthFixture='setup';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/setup?step=sia');await wait('!!document.querySelector("#sia-company-plan")');
 check('SIA saved team and products resume without creating another company',await evaluate('document.querySelector("[data-scs-role=telecaller]").checked && document.querySelector("[data-scs-count=telecaller]").value==="2" && document.querySelector("[name=planProducts][value=solar_panels]").checked && !document.querySelector("[name=operationKey]")'));
 };
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:100000000,uploadThroughput:100000000});await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 for(const route of ['/distributor/dashboard?demo=1','/vendors?demo=1','/customer/compare?demo=1','/customer/installation?demo=1','/sia?demo=1','/states']){await navigate(route);check('desktop route '+route,await evaluate(`document.querySelector('h1').textContent.trim().length>0`));}
 await writeFile(resolve(output,'desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await navigate('/distributor/projects?demo=1');check('mobile workspace avoids page-level horizontal overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
 await send('Emulation.setTouchEmulationEnabled',{enabled:true});
 const tapWorkspaceControl = async (selector) => {
  const point = await evaluate(`(() => {
   const element = document.querySelector(${JSON.stringify(selector)});
   const rect = element.getBoundingClientRect();
   return {x: rect.x + rect.width/2, y: rect.y + rect.height/2};
  })()`);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  // Wait beyond React Aria's delayed fallback click to catch a second activation.
  await delay(250);
 };
 await tapWorkspaceControl('.mobile-toggle');
 check('one phone tap keeps the workspace drawer open',await evaluate(`document.querySelector('.sidebar.open')?.getAttribute('aria-modal')==='true' && document.querySelector('#main').inert`));
 await tapWorkspaceControl('.sidebar-close');
 check('one tap on Close keeps the workspace drawer closed',await evaluate(`!document.querySelector('.sidebar.open') && !document.querySelector('#main').inert`));
 await tapWorkspaceControl('.mobile-toggle');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
 check('Escape closes the reopened workspace drawer',await evaluate(`!document.querySelector('.sidebar.open') && !document.querySelector('#main').inert`));
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await navigate('/');
 await evaluate(`document.querySelector('[data-ph-mobile]').click(); document.querySelector('.ph-login-options a').focus(); render()`);
 check('mobile public drawer keeps account actions and focus during a page refresh', await evaluate(`
   document.querySelector('#ph-navigation[aria-modal="true"]') &&
   document.querySelector('[data-ph-mobile]').getAttribute('aria-expanded') === 'true' &&
   document.getElementById('main').inert && !document.querySelector('.ph-header :is(#ph-trigger-explore,#ph-trigger-business,#ph-trigger-learn)') &&
   document.activeElement === document.querySelector('.ph-login-options a')
 `));
 await evaluate(`document.querySelector('#ph-navigation [data-ph-mobile-close]').click(); render()`);
 check('a refresh after dismissal leaves the mobile public drawer closed', await evaluate(`
   document.querySelector('[data-ph-mobile]').getAttribute('aria-expanded') === 'false' &&
   !document.getElementById('main').inert
 `));
 await navigate('/customer/login');await wait(`document.getElementById('account-login')!==null`);await evaluate(`document.querySelector('#account-login [name=mobile]').value='9876504321'`);
 await evaluate(`document.querySelector('[data-ph-mobile]').click()`);await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});check('public menu preserves typed mobile sign-in form',await evaluate(`document.querySelector('#account-login [name=mobile]').value==='9876504321'`));
 for(const language of ['ml','ta','en']){await evaluate(`{const languageSelect=document.querySelector('.ph-language select');languageSelect.value='${language}';languageSelect.dispatchEvent(new Event('change',{bubbles:true}))}`);check('language '+language+' preserves customer mobile sign-in and sets document language',await evaluate(`document.documentElement.lang==='${language}' && document.querySelector('#account-login [name=mobile]').value==='9876504321'`));}
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await wait(`navigator.onLine===false && !document.querySelector('.offline-banner').hidden`);check('offline notification preserves typed customer mobile sign-in',await evaluate(`document.querySelector('#account-login [name=mobile]').value==='9876504321'`));await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:100000000,uploadThroughput:100000000});await wait('navigator.onLine');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab'});check('keyboard Tab reaches an interactive element',await evaluate(`document.activeElement!==document.body`));
 await writeFile(resolve(output,'mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await navigate('/search');await wait(`document.querySelector('.sm-empty[role=alert]')!==null`);check('unavailable public catalogue does not display fictional vendors as real content',await evaluate(`!document.querySelector('main').textContent.includes('Sunfield') && document.querySelector('main').textContent.includes('Products could not be loaded')`));
 if(!process.env.BROWSER_PRODUCT_FIRST_ONLY){await wait(`!!navigator.serviceWorker.controller`);const keys=await evaluate(`(async()=>{const names=await caches.keys(),out=[];for(const name of names){const c=await caches.open(name);for(const r of await c.keys())out.push(new URL(r.url).pathname);}return out;})()`);check('real browser worker cache excludes private APIs and app navigation',keys.every(x=>!x.startsWith('/api')&&x!=='/'&&x!=='/index.html'),keys.length+' public static entries');}
 // Read-only fictional fixtures verify rendering/controls; real backend and
 // authorization behavior is covered by the isolated PostgreSQL integrations.
 await send('Fetch.enable',{patterns:[{urlPattern:'*/api/*',requestStage:'Request'}]});
 async function checkFooterParallax(){
   await navigate('/');
   const art='document.querySelector(".lp-footer-brand")';
   await wait(art+'?.style.getPropertyValue("--footer-art-offset")');
   const scrollToArt=async distance=>{
     await evaluate(`window.scrollTo({top:scrollY+${art}.getBoundingClientRect().top-innerHeight+${distance},behavior:"instant"})`);
   };
   const offset=`new DOMMatrix(getComputedStyle(${art},"::before").transform).m42`;
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
   await scrollToArt(80);await delay(150);
   const first=await evaluate(offset);
   await scrollToArt(480);
   await wait(`Math.abs(${offset}-(${first}))>12`);
   check('footer illustration moves relative to its text during scrolling',true);
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   check('footer illustration respects reduced motion',await evaluate(`getComputedStyle(${art},"::before").transform==="none"`));
   await send('Emulation.setEmulatedMedia',{features:[]});
 }
 if(process.env.BROWSER_FOOTER_ONLY){await checkFooterParallax();}
 else if(process.env.BROWSER_EXPORTS_ONLY){growthFixture='customer-journey';await evaluate('Account.refresh()');await runCustomerExportChecks();}
 else if(process.env.BROWSER_OWNER_SALES_TV_ONLY){
  growthFixture='owner-today';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  await navigate('/distributor/dashboard');await wait('!!document.querySelector(".boss-sales-plot")');
  await checkTvSalesOverview();
 }
 else if(process.env.BROWSER_PIN_VERIFICATION_ONLY){await checkPinLoginVerification();}
 else if(process.env.BROWSER_SIGNIN_COUNTRY_ONLY){growthFixture='mobile-signin';await evaluate('Account.refresh()');await checkSigninCountryPicker();}
 else if(process.env.BROWSER_ONBOARDING_ONLY){await runOnboardingChecks();}
 else if(process.env.BROWSER_DISTRICT_ONLY||process.env.BROWSER_PRODUCT_FIRST_ONLY){
  growthFixture='quote-roundtrip';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  await evaluate(`(()=>{const api=Account.api;window.__districtOriginal=api;Account.api=(url,method,body)=>{if(url!=='/customer/enquiry-matches')return api(url,method,body);window.__districtLastBody=body;if(window.__districtMode==='error')return Promise.reject(new Error('Unable to check companies. Please try again.'));const items=window.__districtMode==='empty'?[]:[{id:'${fixtureCompany}',name:'[LOCAL FIXTURE] Eligible Solar',city:'[LOCAL FIXTURE] City',service_areas:['[LOCAL FIXTURE] Whole Ernakulam']}];return Promise.resolve({items,total:items.length,page:1,pageSize:20,discovery:{mapAvailable:false,reason:'[LOCAL FIXTURE] Verified company coordinates are unavailable.'},nearby:null});};})()`);
  const directoryTrigger=name=>'#market-filter [data-slot=base]:has([name="'+name+'"]) button[data-slot=trigger]';
  const directoryKey=async(key,code)=>{
   for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:code});
  };
  const filterToggle="document.querySelector('[data-directory-filters-toggle]')";
  const toggleDirectoryFilters=async expanded=>{
   await evaluate(filterToggle+'.focus()');
   await directoryKey('Enter',13);
   await wait(filterToggle+".getAttribute('aria-expanded')==='"+expanded+"'");
  };
  const openDirectorySelect=async name=>{
   const selector=JSON.stringify(directoryTrigger(name));
   await wait(`!!document.querySelector(${selector}) && !document.querySelector(${selector}).disabled`);
   await evaluate(`document.querySelector(${selector}).focus()`);
   await directoryKey('Enter',13);
   await wait("!!document.querySelector('[role=listbox] [role=option]')");
  };
  const chooseDirectoryOption=async value=>{
   const selector=JSON.stringify('[role=listbox] [role=option][data-key="'+value+'"]');
   await wait(`!!document.querySelector(${selector})`);
   await evaluate(`document.querySelector(${selector}).scrollIntoView({block:'nearest',behavior:'instant'})`);
   const point=await evaluate(`(()=>{const r=document.querySelector(${selector}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
   await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
   await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
   await wait("!document.querySelector('[role=listbox]')");
  };
  for(const [width,label] of [[390,'mobile'],[1280,'desktop']]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
   await navigate('/vendors');
   await wait('!!'+filterToggle);
   check('directory opens with filters collapsed on '+label,await evaluate(filterToggle+".getAttribute('aria-expanded')==='false' && "+filterToggle+".getAttribute('aria-controls')==='cd-company-filter-options'"));
   const rooftopShortcut = "document.querySelector('.cd-company-service-choice')";
   await evaluate(rooftopShortcut+'.click()');
   await wait("location.hash.includes('service=rooftop_installation') && "+rooftopShortcut+"?.getAttribute('aria-pressed')==='true'");
   check('service shortcut applies from the directory hero on '+label,await evaluate("document.querySelector('#market-filter [name=service]').value==='rooftop_installation'"));
   await evaluate(rooftopShortcut+'.click()');
   await wait("location.hash==='#/vendors' && "+rooftopShortcut+"?.getAttribute('aria-pressed')==='false'");
   check('tapping an active directory service restores all services on '+label,await evaluate("!document.querySelector('#market-filter [name=service]').value"));
   await toggleDirectoryFilters(true);
   await openDirectorySelect('state');
   await chooseDirectoryOption('Kerala');
   await openDirectorySelect('district');
   const hasKozhikode=await evaluate(`!!document.querySelector('[role=option][data-key="Kozhikode"]')`);
   await chooseDirectoryOption('Kannur');
   check('company directory offers dependent State and District selectors on '+label,hasKozhikode&&await evaluate(`(()=>{const f=document.querySelector('#market-filter');return f.elements.state.value==='Kerala'&&f.elements.district.value==='Kannur'&&!f.elements.pin&&!f.elements.area&&document.documentElement.scrollWidth<=innerWidth+2;})()`));
   await evaluate("document.querySelector('#market-filter input[name=search]').focus()");
   await send('Input.insertText',{text:'solar'});
   await toggleDirectoryFilters(false);
   check('collapsed filters keep keyboard focus outside the hidden panel on '+label,await evaluate(`(()=>{
    const panel=document.getElementById('cd-company-filter-options');
    panel?.querySelector('button:not([disabled])')?.focus();
    return document.activeElement===${filterToggle};
   })()`));
   await toggleDirectoryFilters(true);
   check('reopening filters retains the search and location draft on '+label,await evaluate(`(()=>{
    const {elements}=document.querySelector('#market-filter');
    return elements.search.value==='solar' && elements.state.value==='Kerala' && elements.district.value==='Kannur' && location.hash==='#/vendors';
   })()`));
   await openDirectorySelect('state');
   await chooseDirectoryOption('Tamil Nadu');
   await openDirectorySelect('district');
   check('changing directory State clears the old District on '+label,await evaluate(`!document.querySelector('#market-filter [name=district]').value && !!document.querySelector('[role=option][data-key="Chennai"]') && !document.querySelector('[role=option][data-key="Kannur"]')`));
   await directoryKey('Escape',27);
   await wait("!document.querySelector('[role=listbox]')");
   if(label==='desktop'){
    await openDirectorySelect('state');
    await directoryKey('Home',36);
    await directoryKey('ArrowDown',40);
    await directoryKey('Enter',13);
    await wait("!document.querySelector('[role=listbox]')");
    check('directory State selector supports keyboard navigation',await evaluate(`(()=>{const state=document.querySelector('#market-filter [name=state]');return !!state.value&&state.value!=='Tamil Nadu';})()`));
    // Use Chromium's permission prompt state and synthetic position with the public directory fixture.
    await evaluate(`(async()=>{
      const original=Account.api;
      const directory=await original('/public/vendors');
      window.__nearbyRequests=[];
      Account.api=(url,method,body)=>{
        if(url!=='/public/vendors/nearby')return original(url,method,body);
        window.__nearbyRequests.push({method,body});
        return Promise.resolve({...directory,location:{state:'Kerala',district:'Ernakulam'},
          items:directory.items.map(company=>({...company,matchType:'city',distanceKm:2.5}))});
      };
      window.__restoreNearbyFixture=()=>{Account.api=original;};
    })()`);
    await send('Emulation.setGeolocationOverride',{latitude:9.985432,longitude:76.287654,accuracy:20});
    const permission={permission:{name:'geolocation'},origin:base};
    await send('Browser.setPermission',{...permission,setting:'denied'});
    await evaluate("document.querySelector('[data-find-nearby]').click()");
    await wait("/allow|permission|blocked|denied/i.test(document.querySelector('[data-nearby-status]')?.textContent||'')");
    check('denied location keeps manual company search available',await evaluate("!window.__nearbyRequests.length && !location.hash.includes('nearby=1') && !!document.querySelector('.cd-company-card')"));
    await send('Browser.setPermission',{...permission,setting:'granted'});
    await evaluate("document.querySelector('[data-find-nearby]').click()");
    await wait("!!document.querySelector('[data-nearby-distance]')");
    check('retry applies the browser position and shows the company distance',await evaluate(`(()=>{
      const [req]=window.__nearbyRequests;
      return req?.method==='POST' && Math.abs(req.body.latitude-9.985432)<0.0006 && Math.abs(req.body.longitude-76.287654)<0.0006
        && location.hash.includes('nearby=1') && !location.hash.includes('76.287654');
    })()`));
    await send('Browser.resetPermissions');
    await evaluate('window.__restoreNearbyFixture()');
   }
   await navigate('/customer/enquiry/new?guided=home');await wait(`!!document.querySelector('[data-quote-product="${fixtureStaff}"]')`);
   await evaluate(`document.querySelector('#purchase-enquiry [data-quote-product="${fixtureStaff}"]').click()`);
   await wait(`!!document.querySelector('[data-quote-location-field=district] input[role=combobox]')`);
   check('quotation district waits for a state on '+label,await evaluate(`document.querySelector('[data-quote-location-field=district] input[role=combobox]').disabled`));
   await chooseQuoteLocation('state','Tamil Nadu');
   await chooseQuoteLocation('district','Chennai');
   await chooseQuoteLocation('state','Kerala');
   check('changing quotation state clears the previous district on '+label,await evaluate(`!document.getElementById('purchase-enquiry').elements.district.value && !document.querySelector('[data-quote-location-field=district] input[role=combobox]').value`));
   await chooseQuoteLocation('district','Ernakulam');
   check('district search has optional PIN and locality on '+label,await evaluate(`(()=>{const f=document.getElementById('purchase-enquiry');return f.elements.state.value==='Kerala'&&f.elements.district.value==='Ernakulam'&&!f.elements.pin.required&&!f.elements.locality.required&&!f.elements.pin.value&&!f.elements.locality.value&&document.documentElement.scrollWidth<=innerWidth+2;})()`));
   await evaluate(`document.querySelector('#purchase-enquiry [name=locality]').focus()`);
   await send('Input.insertText',{text:'[LOCAL FIXTURE] Riverside'});
   check('installation locality is a visible free-text field on '+label,await evaluate(`(()=>{const x=document.querySelector('#purchase-enquiry [name=locality]');return x.type==='text'&&x.value==='[LOCAL FIXTURE] Riverside'&&x.getBoundingClientRect().width>0&&!x.closest('details:not([open])')&&!x.hasAttribute('list')&&x.getAttribute('role')!=='combobox';})()`));
   await evaluate(`document.getElementById('purchase-enquiry').elements.address.value='[LOCAL FIXTURE] Retained address'`);
   await selectDashboardLanguage('ml');
   check('language change translates and retains the optional street address on '+label,await evaluate(`(()=>{const f=document.getElementById('purchase-enquiry');return f.elements.address.value==='[LOCAL FIXTURE] Retained address'&&f.elements.address.closest('label').textContent.includes('വിലാസം')&&f.elements.state.value==='Kerala'&&f.elements.district.value==='Ernakulam';})()`));
   await selectDashboardLanguage('en');
   await evaluate(`window.__districtMode='match';document.querySelector('[data-operation=match]').click()`);await wait(`!!document.querySelector('.quote-company-card a')`);
   check('district match sends manually typed locality without requiring a PIN on '+label,await evaluate(`(()=>{const q=window.__districtLastBody.enquiry;return q.state==='Kerala'&&q.district==='Ernakulam'&&!q.pin&&q.locality==='[LOCAL FIXTURE] Riverside'&&document.querySelector('.quote-company-card').textContent.includes('[LOCAL FIXTURE] Eligible Solar');})()`));
   await evaluate(`document.querySelector('[data-quote-view=map]').click()`);await wait(`!!document.querySelector('.quote-map-fallback')`);
   check('district map fallback does not invent a marker or distance on '+label,await evaluate(`!document.querySelector('canvas,.leaflet-marker-icon,[data-map-marker]')&&document.querySelector('.quote-map-fallback').textContent.includes('coordinates')`));await evaluate(`document.querySelector('[data-quote-view=list]').click()`);
   await evaluate(`document.querySelector('.quote-company-card [name=recipient]').click()`);check('district recipient selection enables sending on '+label,await evaluate(`!document.querySelector('[data-operation=send]').disabled`));
   await evaluate(`document.querySelector('.quote-company-card a').click()`);await wait(`!!document.querySelector('.store-experience')`);
   check('district company profile preserves selected location on '+label,await evaluate(`(()=>{const q=new URLSearchParams(location.hash.split('?')[1]);return q.get('state')==='Kerala'&&q.get('district')==='Ernakulam'&&!q.get('pin')&&q.get('locality')==='[LOCAL FIXTURE] Riverside';})()`));
   await evaluate(`document.querySelector('.store-actions a.btn.primary').click()`);await wait(`!!document.querySelector('#purchase-enquiry[data-product-first=true]')`);
   check('profile return retains company and district and requires fresh review on '+label,await evaluate(`(()=>{const f=document.getElementById('purchase-enquiry');return f.elements.targetCompanyId.value==='${fixtureCompany}'&&f.elements.mode.value==='direct'&&f.elements.state.value==='Kerala'&&f.elements.district.value==='Ernakulam'&&!f.elements.pin.value&&f.elements.locality.value==='[LOCAL FIXTURE] Riverside'&&f.querySelector('[data-operation=send]').disabled;})()`));
   await writeFile(resolve(output,'district-quote-'+label+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  await evaluate(`window.__districtMode='empty';document.querySelector('[data-operation=match]').click()`);await wait(`!!document.querySelector('.quote-no-match')`);
  check('no district match has an honest explanation without fabricated companies',await evaluate(`document.querySelector('.quote-no-match').textContent.includes('could not confirm')&&!document.querySelector('.quote-company-card')`));
  await evaluate(`window.__districtMode='error';document.querySelector('[data-operation=match]').click()`);await wait(`document.querySelector('.purchase-feedback')?.textContent.includes('Unable to check companies')`);
  check('API error is shown as an error, not a no-company result',await evaluate(`document.querySelector('.purchase-feedback').textContent.includes('Unable to check companies')`));
  await evaluate(`Account.api=window.__districtOriginal;delete window.__districtOriginal;`);
 }else{
 growthFixture='signin';await evaluate('(async()=>{MobileAuth.useEmail();await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/customer/login');await wait('!!document.querySelector("#account-login")');check('customer sign-in remains mobile/PIN-only at '+width+'px',await evaluate(`Array.from(document.querySelectorAll('#account-login input')).map(x=>x.name).join(',')==='countryCode,mobile,pin' && !document.querySelector('[data-auth-mode]') && document.querySelector('.account-links').textContent.includes('Forgot PIN?') && !document.querySelector('.auth-login').textContent.includes('FICTIONAL') && document.documentElement.scrollWidth<=innerWidth+2`));if([390,1440].includes(width))await writeFile(resolve(output,'signin-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));await navigate('/distributor/login');await wait('!!document.querySelector("#account-login")');check('business email/password sign-in at '+width+'px',await evaluate(`!!document.querySelector('#account-login [name=email]') && !!document.querySelector('#account-login [name=password]') && !!document.querySelector('#account-login button[aria-haspopup=listbox]') && new FormData(document.querySelector('#account-login')).get('accountType')==='business' && !document.querySelector('#account-login [name=mobile]') && document.documentElement.scrollWidth<=innerWidth+2`));}
 await navigate('/distributor/login');await evaluate(`(()=>{const f=document.querySelector('#account-login');f.elements.email.value='fixture@example.invalid';f.elements.password.value='Fictional-password-123';f.requestSubmit();})()`);await wait(`!!document.querySelector('#account-login [name=code]')`);
 check('MFA is a separate focused step after password validation',await evaluate(`!document.querySelector('#account-login [name=email]').getClientRects().length && !document.querySelector('#account-login [name=password]').getClientRects().length && document.activeElement.name==='code'`));
 await evaluate(`document.querySelector('#account-login .business-signin-back').click()`);await wait(`!document.querySelector('#account-login [name=code]')`);
 check('back from MFA restores two fields and clears the password',await evaluate(`document.querySelector('#account-login [name=email]').getClientRects().length>0 && document.activeElement.name==='password' && document.activeElement.value===''`));
 growthFixture='mobile-signin';await evaluate('(async()=>{MobileAuth.useMobile();await Account.refresh();await Account.refresh();})()');
 await checkSigninCountryPicker();
 await checkPinLoginVerification();
 for(const route of ['/customer/login','/distributor/login'])for(const width of [360,390,768,1024,1280,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate(route);await wait('!!document.querySelector("#account-login [name=mobile]")');check('mobile/PIN sign-in '+route+' at '+width+'px',await evaluate(`Array.from(document.querySelectorAll('#account-login input')).map(x=>x.name).join(',')==='countryCode,mobile,pin' && document.querySelector('[name=pin]').maxLength===6 && document.querySelector('[name=pin]').inputMode==='numeric' && document.querySelector('.account-links').textContent.includes('Forgot PIN?') && document.documentElement.scrollWidth<=innerWidth+2`));if(route==='/customer/login'&&width===390)await writeFile(resolve(output,'mobile-pin-390.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<768});await navigate('/customer/login');
  check('sign-in is a focused native popup at '+width+'px',await evaluate(`(()=>{const d=document.querySelector('#signin-dialog'),r=d.getBoundingClientRect(),p=d.querySelector('.auth-pin-control').getBoundingClientRect();return d.matches(':modal') && d.contains(document.activeElement) && document.activeElement.name==='mobile' && document.body.classList.contains('auth-modal-open') && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight+1 && p.width<=d.clientWidth && d.querySelectorAll('.auth-pin-cells>span').length===6;})()`));
  check('sign-in at '+width+'px keeps solid surfaces and uncovered PIN cells',await evaluate(`(()=>{const d=document.querySelector('#signin-dialog'),p=d.querySelector('[name=pin]'),s=getComputedStyle(d),cells=[...d.querySelectorAll('.auth-pin-cells>span')];p.style.backgroundColor='rgb(232,240,254)';return s.backgroundColor.startsWith('rgb(') && s.backdropFilter==='none' && (getComputedStyle(p).opacity==='0' || getComputedStyle(p.closest('.customer-pin-input') || p).opacity==='0') && cells.length===6 && cells.every(c=>getComputedStyle(c).backdropFilter==='none' && c.getBoundingClientRect().width>30);})()`));
 }
 await evaluate(`document.querySelector('#account-login [name=pin]').focus()`);
 await send('Input.insertText',{text:'012345'});
 check('six PIN positions preserve leading zero and mask presentation',await evaluate(`document.querySelector('[name=pin]').value==='012345' && document.querySelector('[name=pin]').type==='password' && document.querySelectorAll('.auth-pin-cells>.is-filled').length===6 && !document.querySelector('.auth-pin-cells').textContent.trim()`));
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait(`location.hash==='#/' && !document.querySelector('#signin-dialog')`);
 check('Escape closes sign-in and clears its scroll lock',await evaluate(`!document.body.classList.contains('auth-modal-open') && !document.querySelector('#account-login')`));
 await navigate('/customer/login');await evaluate(`(()=>{const f=document.querySelector('#account-login');f.elements.mobile.value='9876504321';f.elements.pin.value='483729';f.requestSubmit();})()`);await wait(`!!document.querySelector('#account-login [name=code]')`);
 check('mobile/PIN retains conditional MFA and focus',await evaluate(`!document.querySelector('[name=mobile]').getClientRects().length && !document.querySelector('[name=pin]').getClientRects().length && document.activeElement.name==='code'`));
 await evaluate(`document.querySelector('[data-login-back]').click()`);check('MFA back clears the PIN',await evaluate(`!document.querySelector('[name=code]') && document.querySelector('[name=pin]').value==='' && document.activeElement.name==='pin'`));
 await navigate('/distributor/dashboard');await wait(`!!document.querySelector('#account-login [name=mobile]')`);await evaluate(`(()=>{const f=document.querySelector('#account-login');f.elements.mobile.value='9876504321';f.elements.pin.value='483729';f.requestSubmit();})()`);await wait(`!!document.querySelector('#account-login [name=code]')`);check('protected deep-link sign-in preserves its MFA step',await evaluate(`document.activeElement.name==='code' && document.querySelector('[name=pin]').closest('label').hidden`));await navigate('/customer/login');
 check('customer login never offers the legacy email/password switch',await evaluate(`!!document.querySelector('#account-login [name=mobile]') && !document.querySelector('#account-login [name=email]') && !document.querySelector('[data-auth-mode]')`));await navigate('/distributor/login');await evaluate(`document.querySelector('[data-auth-mode=email]').click()`);check('business legacy email/password remains reachable',await evaluate(`!!document.querySelector('#account-login [name=email]') && !!document.querySelector('#account-login [name=password]')`));await evaluate(`document.querySelector('[data-auth-mode=mobile]').click()`);
 await navigate('/recover');await wait(`!!document.querySelector('[data-pin-recovery] input[name=mobile]')`);await evaluate(`(()=>{const f=document.querySelector('.pin-form');f.elements.mobile.value='9876504321';f.requestSubmit()})()`);await wait(`!!document.querySelector('[data-pin-recovery] input[name=otp]')`);
 check('PIN reset shows OTP and new PIN without claiming delivery or completion',await evaluate(`document.querySelector('[name=otp]').autocomplete==='one-time-code' && document.querySelector('[name=pin]').maxLength===6 && document.activeElement.name==='otp' && !location.hash.includes('challenge') && document.body.textContent.includes('delivery not confirmed')`));
 await evaluate(`document.querySelector('[data-pin-recovery] .pin-verification-actions button:last-child').click()`);check('PIN reset can restart without storing secrets',await evaluate(`!!document.querySelector('[data-pin-recovery] input[name=mobile]') && !document.querySelector('[name=otp]')`));
 await evaluate('MobileAuth.useEmail()');await navigate('/register?journey=distributor');await evaluate("document.querySelector('[data-business-start]').click()");await wait("!!document.querySelector('#onboarding-dialog [name=mobile]')");check('business registration uses the shared SIA mobile/PIN account popup',await evaluate("!!document.querySelector('#onboarding-dialog [data-sia-orb]') && !!document.querySelector('#onboarding-dialog [name=name]') && !!document.querySelector('#onboarding-dialog [name=email]')"));await evaluate("document.querySelector('[data-ob-close]').click()");await wait("!Onboarding.isOpen()");
 await navigate('/');
 for(const audience of ['customer','distributor'])for(const width of [360,390,768,1024,1280,1440]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await evaluate('Onboarding.open('+JSON.stringify(audience)+')');
 check('mobile/PIN onboarding '+audience+' at '+width+'px',await evaluate("Array.from(document.querySelectorAll('[data-onboarding-form] input')).map(x=>x.name).join(',')==='name,countryCode,mobile,email' && document.documentElement.scrollWidth<=innerWidth+2"));
 await evaluate("(()=>{const f=document.querySelector('[data-onboarding-form]');f.elements.name.value='[LOCAL FIXTURE] Signup';f.elements.countryCode.value='+91';f.elements.mobile.value='9876504321';f.elements.email.value='signup@example.invalid';f.requestSubmit();})()");await wait("!!document.querySelector('[data-onboarding-form] [name=otp]')");
 check('signup requests an email code for the correct mobile/PIN account without fake success '+audience+' at '+width+'px',lastPeoplePayload?.body.accountType===(audience==='distributor'?'business':'customer')&&lastPeoplePayload?.body.mobile==='9876504321'&&await evaluate("!Account.user && !document.querySelector('.ob-success') && document.querySelector('[data-onboarding-form] [name=otp]').maxLength===6 && !document.querySelector('[data-onboarding-form] [name=password]')"));if(width===390){await evaluate("(()=>{const f=document.querySelector('[data-onboarding-form]');f.elements.otp.value='123456';f.requestSubmit();})()");await wait("document.querySelector('#ob-feedback').textContent.includes('does not perform')");check('signup confirmation failure does not claim account creation '+audience,await evaluate("!Account.user && !document.querySelector('.ob-success')"));}await evaluate("document.querySelector('[data-ob-close]').click()");await wait("!document.querySelector('#onboarding-dialog').open");
 }


 check('landing page omits the Meet SIA promotion and renders its closing section',await evaluate('!document.querySelector("#lp-sia") && !!document.querySelector(".lp-finale")'));
 await evaluate('Onboarding.open("customer");document.querySelector("[data-ob-switch=distributor]").click()');
 check('switching audience keeps one shared SIA popup',await evaluate('document.querySelectorAll("dialog[open]").length===1 && document.querySelector("[data-onboarding-form]").dataset.onboardingForm==="distributor" && !!document.querySelector("[data-sia-orb]")'));
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait('!Onboarding.isOpen()');check('shared signup Escape clears the modal backdrop',await evaluate('!document.body.classList.contains("ob-modal-open")'));
 await evaluate('BusinessOnboarding.open()');growthFixture='account-business';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');check('account switching clears private signup inputs',await evaluate('!Onboarding.isOpen() && !document.querySelector("#onboarding-dialog [name=password]")'));growthFixture='mobile-signin';await evaluate('(async()=>{MobileAuth.useEmail();await Account.refresh();await Account.refresh();})()');
 await navigate('/distributor/login');check('email/password is available for the business recovery flow',await evaluate("!!document.querySelector('#signin-dialog [name=email]') && !!document.querySelector('#signin-dialog [name=password]')"));await evaluate("document.querySelector('[name=accountType]').value='business';document.querySelector('.account-links a').click()");await wait("!!document.querySelector('#account-password-code-request')");check('forgot password preserves selected business identity',await evaluate("document.querySelector('[name=accountType]').value==='business'"));
 await evaluate("(()=>{const f=document.querySelector('#account-password-code-request');f.elements.email.value='shared@example.invalid';f.requestSubmit();})()");await wait("!!document.querySelector('#account-password-code-confirm')");check('password recovery requests purpose and presents one-time code without URL secrets',lastPeoplePayload?.body.accountType==='business'&&await evaluate("document.querySelector('[name=otp]').maxLength===6 && document.querySelector('[name=otp]').autocomplete==='one-time-code' && document.activeElement.name==='otp' && !location.hash.includes('challenge') && document.body.textContent.includes('15 minutes')"));
 await evaluate("(()=>{const f=document.querySelector('#account-password-code-confirm');f.elements.otp.value='123456';f.elements.password.value='Fictional password 123!';f.elements.confirmPassword.value='Different password 456!';f.requestSubmit();})()");await wait("document.querySelector('#account-feedback').textContent.includes('do not match')");check('password confirmation rejects mismatch before API call',await evaluate("!!document.querySelector('#account-password-code-confirm')"));await evaluate("document.querySelector('[data-password-code-restart]').click()");check('password recovery can restart without browser storage',await evaluate("!!document.querySelector('#account-password-code-request') && !document.querySelector('[name=otp]')"));
 for(const purpose of ['customer','business']){
 growthFixture='account-'+purpose;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate(purpose==='customer'?'/distributor/onboarding':'/customer/orders');await wait("document.body.textContent.includes('Use your separate')");
 check('separate '+purpose+' identity cannot enter opposite workspace',await evaluate("document.body.textContent.includes('separate accounts') && !document.querySelector('#company-create') && !document.querySelector('.cd-dashboard-v2')"));
 check('signed-in '+purpose+' identity has the correct protected home',await evaluate('Account.home==='+JSON.stringify(purpose==='business'?'/distributor/dashboard':'/customer/home')+" && Account.user?.accountType==="+JSON.stringify(purpose)));
 }
 growthFixture='customer-directory';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 await send('Page.navigate',{url:base+'/#/customer/dashboard'});
 await wait("currentPath==='/customer/home' && !!document.querySelector('.cd-dashboard-v2')");
 check('a saved dashboard URL opens customer Home with the overview and no separate Dashboard item', await evaluate(`(location.hash==='#/customer/home'||location.pathname==='/customer/home') && !!document.querySelector('.cd-home-heading h1') && !!document.querySelector('.cd-sidebar .nav-item.active[href$="/customer/home"]') && !document.querySelector('.dashboard-rail-context,a[href*="/customer/dashboard"]')`));
 for(const width of [360,390,768,1024]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
  await navigate('/vendors');await wait("!!document.querySelector('.cd-company-card')");
  check('customer directory fits and retains customer navigation at '+width,await evaluate(`document.documentElement.scrollWidth<=innerWidth+2 && !!document.querySelector('.cd-sidebar [href$="/vendors"]') && !document.querySelector('a[href*="/customer/dashboard"]')`));
 }
 for(const width of [1100,1280,1440,1536,1920]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1024,deviceScaleFactor:1,mobile:false});await navigate('/vendors');await wait(`!!document.querySelector('.cd-company-card')`);
  await evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const shell=document.querySelectorAll('.cd-sidebar,.cd-header');await Promise.allSettled([...shell].flatMap(node=>node.getAnimations().map(animation=>animation.finished)));})()`);
  await wait(`!document.querySelector('.cd-sidebar').hasAttribute('data-drawer') && Math.abs(document.querySelector('.cd-sidebar').getBoundingClientRect().left-12)<0.5 && Math.abs(document.querySelector('.cd-header').getBoundingClientRect().left-220)<0.5`);
  check('desktop dashboard uses the inset rail, active destination and MY SOLAR mark at '+width,await evaluate(`(()=>{
    const rail=document.querySelector('.cd-sidebar'),mark=rail.querySelector('.cd-brand-link'),header=document.querySelector('.cd-header');
    const bounds=rail.getBoundingClientRect(),active=rail.querySelector('.nav-item[aria-current=page]');
    return document.documentElement.scrollWidth<=innerWidth+2 && Math.abs(bounds.left-12)<0.5 && Math.abs(bounds.width-208)<0.5 &&
      Math.abs(bounds.right-header.getBoundingClientRect().left)<2 && header.getBoundingClientRect().height>=74 &&
      getComputedStyle(rail).backgroundColor==='rgb(255, 255, 255)' && getComputedStyle(active).backgroundColor==='rgb(17, 17, 17)' &&
      mark.getBoundingClientRect().width>0 && mark.querySelector('img').getAttribute('src')==='/assets/app-mark.svg' && mark.textContent.trim()==='MY SOLAR' &&
      !!document.querySelector('.cd-company-card') && !document.querySelector('.dashboard-rail-context,.cd-home-heading');
  })()`));
  check('customer directory fills the available width at '+width,await evaluate(`(()=>{
    const main=document.getElementById('main'),board=main.querySelector('.cd-vendor-directory'),style=getComputedStyle(main);
    const contentWidth=main.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
    return Math.abs(contentWidth-board.getBoundingClientRect().width)<2;
  })()`));
  check('current dashboard menu uses the supported customer routes at '+width,await evaluate(`Array.from(document.querySelectorAll('.cd-sidebar nav .nav-item>span:first-of-type')).map(n=>n.textContent).join('|')==='Home|Find Solar Companies|Solar Products|Get a quote|My requests|Orders & installation|Help' && document.querySelector('.dashboard-rail-help').getAttribute('href')==='/support' && document.querySelector('.dashboard-profile-link').getAttribute('href')==='#/customer/settings'`));
  if([1440,1536].includes(width))await writeFile(resolve(output,'reference-dashboard-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  if(width===1440){
   await evaluate("document.querySelector('.dashboard-rail-size').click()");
   await wait("document.querySelector('.cd-sidebar').getBoundingClientRect().width===70");
   check('compact dashboard navigation keeps the active destination and frees workspace width',await evaluate(`(()=>{
    const rail=document.querySelector('.cd-sidebar'),workspace=document.querySelector('.cd-workspace');
    return rail.querySelector('.dashboard-rail-size').getAttribute('aria-expanded')==='false' &&
      rail.querySelector('[aria-current=page]').getAttribute('href')==='#/vendors' &&
      Math.abs(rail.getBoundingClientRect().right-workspace.getBoundingClientRect().left)<2;
   })()`));
   await evaluate("document.querySelector('.dashboard-rail-size').click()");
   await wait("document.querySelector('.cd-sidebar').getBoundingClientRect().width===208");
  }
 }
 for(const language of ['hi','ml','ta','te','kn','bn','mr','gu','or','pa','as','ur']){
  if(language==='ur')await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await selectDashboardLanguage(language);
  await wait("!!document.querySelector('.cd-company-card')");
  check('customer directory language '+language+' updates its filters, navigation and notifications',await evaluate(`(()=>{
   const english=[
    ['.cd-company-search-heading h1','Find Solar Companies'],['.cd-company-filter-toggle','Filters'],
    ['.cd-company-results-heading h2','Companies'],['[data-find-nearby]','Find nearby'],['.cd-sidebar .nav-item','Find Solar Companies']
   ];
   return english.every(([selector,label])=>document.querySelector(selector)?.textContent.trim() && !document.querySelector(selector).textContent.includes(label)) &&
    document.querySelector('.cd-company-card').textContent.includes('[LOCAL FIXTURE] Solar company') &&
    document.querySelector('#customer-search').placeholder!=='Search solar products and brands' &&
    document.querySelector('.cd-bell').getAttribute('aria-label').startsWith(CustomerLocale.text('Notifications')) &&
    document.querySelector('.cd-bell .cd-notification-count').textContent.trim()===new Intl.NumberFormat('${language}-IN').format(2) &&
    document.documentElement.dir==='${language==='ur'?'rtl':'ltr'}' && localStorage.getItem('mysolar-language')==='${language}' && document.documentElement.scrollWidth<=innerWidth+2;
  })()`));
  if(['ml','hi','ur'].includes(language))await writeFile(resolve(output,'reference-dashboard-'+language+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1024,deviceScaleFactor:1,mobile:false});
 await navigate('/customer/enquiry/new?guided=home');await wait(`!!document.querySelector('#purchase-enquiry [name=address]')`);await evaluate(`window.__draftAddress=document.querySelector('[name=address]'); window.__draftAddress.value='[LOCAL FIXTURE] retained address'`);
 await selectDashboardLanguage('ml');
 check('customer language change preserves the live enquiry field and translates form labels',await evaluate(`document.querySelector('[name=address]')===window.__draftAddress && window.__draftAddress.value==='[LOCAL FIXTURE] retained address' && document.querySelector('[name=address]').closest('label').textContent.includes('വിലാസം') && document.documentElement.dir==='ltr'`));
 await navigate('/vendors');await wait(`!!document.querySelector('.cd-company-card')`);check('language persists on customer route navigation',await evaluate(`document.querySelector('button.cd-language-trigger').textContent.includes('മലയാളം') && !!document.querySelector('.cd-vendor-directory')`));
 await navigate('/search?search=panel');await wait("!!document.querySelector('.cd-language-trigger')");
 await openDashboardLanguage();
 check('catalogue keeps the customer language and full language catalogue',await evaluate(`document.querySelector('[role=option][data-key=ml]')?.getAttribute('aria-selected')==='true' && document.querySelectorAll('[role=listbox] [role=option]').length===13 && document.documentElement.lang==='ml'`));
 await navigate('/vendors');await wait(`!!document.querySelector('button.cd-language-trigger')`);
 await selectDashboardLanguage('en');
 await evaluate(`document.querySelector('button.cd-profile').focus()`);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await wait(`!!document.querySelector('.solar-profile-menu a')`);
 check('profile popup is opaque and its first link receives pointer interaction',await evaluate(`(()=>{const m=document.querySelector('.solar-profile-menu'),a=m.querySelector('a'),r=a.getBoundingClientRect(),s=getComputedStyle(m);return s.backgroundColor==='rgb(255, 255, 255)' && s.backgroundColor===getComputedStyle(document.querySelector('.cd-sidebar')).backgroundColor && s.backdropFilter==='none' && (a===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)||a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));})()`));
 await writeFile(resolve(output,'customer-profile-solid.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await wait(`!document.querySelector('.solar-profile-menu')`);check('profile dropdown closes on Escape and returns focus',await evaluate(`document.activeElement===document.querySelector('button.cd-profile')`));
 await openDashboardLanguage();
 check('HeroUI language list identifies its selected option and presents native names',await evaluate(`(()=>{
  const selected=document.querySelector('[role=listbox] [role=option][aria-selected=true]');
  return selected?.textContent.includes('English') && document.querySelector('[role=option][data-key="ta"]').textContent.includes('தமிழ்');
 })()`));
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await wait("!document.querySelector('[role=listbox]')");
 const bell=await evaluate(`(()=>{const b=document.querySelector('.cd-bell'),r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
 await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...bell});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...bell});
 await wait("currentPath==='/customer/notifications'");check('header notification control opens the customer notifications page',true);
 await navigate('/vendors');await wait("!!document.getElementById('customer-search')");
 await evaluate(`document.getElementById('customer-search').focus()`);
 await wait(`getComputedStyle(document.getElementById('customer-search').closest('.cd-search')).outlineStyle==='solid'`);
 check('search shows one focus ring around the field',await evaluate(`(()=>{const i=document.getElementById('customer-search'),s=getComputedStyle(i),p=getComputedStyle(i.closest('.cd-search'));return s.outlineStyle==='none' && s.borderTopWidth==='0px' && s.boxShadow==='none' && p.outlineWidth==='2px' && p.outlineColor==='rgb(17, 17, 17)';})()`));
 await writeFile(resolve(output,'customer-search-focus.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await evaluate(`document.getElementById('customer-search').value='panel';document.getElementById('customer-dashboard-search').requestSubmit()`);await wait(`location.hash==='#/search?search=panel'`);check('dashboard search uses the real catalogue search route',true);
 await evaluate("locale='en'");holdMarketplaceContext=true;growthFixture='customer-marketplace';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 holdMarketplaceProducts=true;await evaluate('Account.invalidate();render()');for(let attempt=0;attempt<50&&!heldMarketplaceProducts;attempt++)await delay(50);if(!heldMarketplaceProducts)throw Error('Expected held catalogue response');
 check('catalogue loading is announced without sample products',await evaluate(`!!document.querySelector('main [role=status]') && !document.querySelector('.sm-product')`));holdMarketplaceProducts=false;await send('Fetch.fulfillRequest',{requestId:heldMarketplaceProducts.id,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Cache-Control',value:'no-store'}],body:Buffer.from(JSON.stringify(heldMarketplaceProducts.value)).toString('base64')});heldMarketplaceProducts=null;
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/search');await wait(`!!document.querySelector('.sm-product')`);
  check('product discovery hero shows the original solar illustration with search and catalogue actions at '+width+'px',await evaluate(`(async()=>{
   const hero=document.querySelector('#marketplace-categories .sm-discovery-hero');
   const art=hero?.querySelector('.sm-discovery-art img');
   if(!art)return false;
   await art.decode();
   return art.currentSrc.includes('solar-product-studio.webp') && art.getBoundingClientRect().width>0
    && !!hero.querySelector('#sm-search-input') && !!hero.querySelector('button.cd-all-products');
  })()`));
  if(width===390){
   const artworkMotion = () => evaluate(`[
     getComputedStyle(document.querySelector('.sm-discovery-art'),'::before').animationName,
     getComputedStyle(document.querySelector('.sm-panel-glint'),'::after').animationName
   ].join(',')`);
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
   check('product artwork animates the sun and panel reflection',await artworkMotion()==='sm-sunrise,sm-panel-reflection');
   await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   check('product artwork stays still with reduced motion',await artworkMotion()==='none,none');
   await send('Emulation.setEmulatedMedia',{features:[]});
  }
  if(width===360){
   for(let attempt=0;attempt<50&&!heldMarketplaceContext;attempt++)await delay(50);
   if(!heldMarketplaceContext)throw Error('Expected held context request');
   await evaluate(`document.getElementById('sm-search-input').value='Unsent search';document.getElementById('sm-search-input').focus()`);
   holdMarketplaceContext=false;await send('Fetch.fulfillRequest',{requestId:heldMarketplaceContext.id,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Cache-Control',value:'no-store'}],body:Buffer.from(JSON.stringify(heldMarketplaceContext.value)).toString('base64')});heldMarketplaceContext=null;await delay(200);
   check('late support context updates Call Now without discarding an unsent search',await evaluate(`document.getElementById('sm-search-input').value==='Unsent search' && !!document.querySelector('.sm-help a[href="tel:+918136906653"]') && document.activeElement.id==='sm-search-input'`));
   await evaluate(`document.getElementById('sm-search-input').value=''`);
  }
  check('real-data marketplace layout at '+width+'px',await evaluate(`document.querySelectorAll('.sm-category').length===8 && document.querySelectorAll('.sm-offer-previews li').length===2 && !document.getElementById('customer-dashboard-search') && document.querySelectorAll('.solar-marketplace input[type=search]').length===1 && !!document.querySelector('.cd-sidebar .nav-item.active[href="#/search"]') && !!document.querySelector('.cd-sidebar .nav-item[href="#/vendors"]') && document.documentElement.scrollWidth<=innerWidth+2`));
  if([390,1440].includes(width))await writeFile(resolve(output,'marketplace-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await evaluate("document.querySelector('button.cd-all-products').click()");
 await wait("!!document.querySelector('.cd-catalogue-modal .cd-product-like[aria-pressed=false]')");
 await evaluate("document.querySelector('.cd-catalogue-modal .cd-product-like').click()");
 await wait("!!document.querySelector('.cd-catalogue-modal .cd-product-like[aria-pressed=true]')");
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await wait("!document.querySelector('.cd-catalogue-modal')");
 await evaluate("document.querySelector('.cd-profile').click()");
 await wait("!!document.querySelector('.cd-liked-trigger')");
 await evaluate("document.querySelector('.cd-liked-trigger').click()");
 await wait("!!document.querySelector('.cd-liked-modal .cd-liked-product')");
 check('customers can like a product in the catalogue and find it in their profile',await evaluate(`document.querySelector('.cd-liked-product').textContent.includes('[LOCAL FIXTURE] Solar equipment') && document.querySelector('.cd-liked-modal .cd-product-like').getAttribute('aria-pressed')==='true'`));
 const unlike=await evaluate(`(()=>{const node=document.querySelector('.cd-liked-modal .cd-product-like');node.scrollIntoView({block:'center'});const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...unlike});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...unlike});
 await wait("!!document.querySelector('.cd-liked-empty')");
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await wait("!document.querySelector('.cd-liked-modal')");
 await selectDashboardLanguage('hi');
 check('marketplace translates its heading',await evaluate(`document.querySelector('#marketplace-categories h1').textContent==='आप क्या खोज रहे हैं?'`));
 await evaluate(`document.getElementById('sm-search-input').value='Review draft'`);
 await selectDashboardLanguage('ml');check('Malayalam marketplace copy changes without losing the unsent search',await evaluate(`document.documentElement.lang==='ml' && /[\u0d00-\u0d7f]/.test(document.querySelector('#marketplace-categories h1').textContent) && document.getElementById('sm-search-input').value==='Review draft'`));
 await selectDashboardLanguage('ur');check('Urdu uses explicit English fallback and correct RTL search spacing',await evaluate(`document.documentElement.dir==='rtl' && document.querySelector('#marketplace-categories h1').textContent==='What are you looking for?' && parseFloat(getComputedStyle(document.getElementById('sm-search-input')).paddingInlineStart)>=40 && document.documentElement.scrollWidth<=innerWidth+2`));
 await writeFile(resolve(output,'marketplace-review-rtl.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await selectDashboardLanguage('en');
 await evaluate(`document.getElementById('sm-pin').value='673014';document.getElementById('sm-location').requestSubmit()`);await wait(`location.hash==='#/search?pin=673014'`);
 check('marketplace PIN submits a real catalogue location filter',true);
 await wait(`!!document.querySelector('.sm-category')`);await evaluate(`document.querySelector('.sm-category').click()`);await wait(`new URLSearchParams(location.hash.split('?')[1]).has('category')`);check('category links preserve the selected PIN',await evaluate(`new URLSearchParams(location.hash.split('?')[1]).get('pin')==='673014'`));
 await wait(`!!document.getElementById('sm-search-input')`);await evaluate(`document.getElementById('sm-search-input').value='panel';document.getElementById('sm-search').requestSubmit()`);await wait(`new URLSearchParams(location.hash.split('?')[1]).get('search')==='panel'`);check('marketplace search preserves category and service location',await evaluate(`new URLSearchParams(location.hash.split('?')[1]).has('category') && new URLSearchParams(location.hash.split('?')[1]).get('pin')==='673014'`));
 await navigate('/search?pin=673014');await wait(`!!document.querySelector('.sm-product')`);
 const categoryIds=await evaluate(`Array.from(document.querySelectorAll('.sm-category')).map(a=>new URLSearchParams(a.hash.split('?')[1]).get('category'))`);
 for(const id of categoryIds){await evaluate(`Array.from(document.querySelectorAll('.sm-category')).find(a=>new URLSearchParams(a.hash.split('?')[1]).get('category')===${JSON.stringify(id)}).click()`);await wait(`!!document.querySelector('.sm-category[aria-current=true]') && new URLSearchParams(location.hash.split('?')[1]).get('category')===${JSON.stringify(id)}`);check('category control preserves location and announces selection '+id,await evaluate(`new URLSearchParams(location.hash.split('?')[1]).get('pin')==='673014' && document.querySelectorAll('.sm-category[aria-current=true]').length===1`));}
 check('all eight category images are relevant decorative content with visible text labels',await evaluate(`document.querySelectorAll('.sm-category-art[aria-hidden=true]').length===8 && Array.from(document.querySelectorAll('.sm-category')).every(a=>a.querySelector('h3')?.textContent.trim()) && !!document.querySelector('.sm-category-art img[src$="solar-lighting-pumps.svg"][alt=""]')`));
 check('all category image resources decode without broken assets',await evaluate(`(async()=>{const sources=[...document.querySelectorAll('.sm-category-art image')].map(x=>x.getAttribute('href')).concat([...document.querySelectorAll('.sm-category-art img')].map(x=>x.src));return (await Promise.all([...new Set(sources)].map(async src=>{const image=new Image();image.src=src;try{await image.decode();return true;}catch{return false;}}))).every(Boolean);})()`));
 await evaluate(`(()=>{const input=document.getElementById('sm-pin');for(const value of ['12345','012345','abcdef','1234567']){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));if(input.checkValidity())throw Error('Invalid PIN accepted');}input.value='673014';input.dispatchEvent(new Event('input',{bubbles:true}));if(!input.checkValidity())throw Error('Valid PIN rejected');})()`);check('PIN rejects short, long, nonnumeric and leading-zero values',true);
 await navigate('/search?pin=673014');await wait(`!!document.querySelector('.sm-product')`);await evaluate(`document.querySelector('[data-product-filters-toggle]').focus()`);await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});check('Filters opens from the keyboard with three HeroUI dropdowns',await evaluate(`document.querySelector('[data-product-filters-toggle]').getAttribute('aria-expanded')==='true' && !document.getElementById('sm-filter-options').inert && document.querySelectorAll('#sm-filters button[aria-haspopup=listbox]').length===3`));
 await evaluate(`(()=>{const f=document.getElementById('sm-filters');f.elements.brand.value='ReviewBrand';f.elements.price.value='price_available';f.elements.availability.value='in_stock';f.elements.sellers.checked=true;f.requestSubmit();})()`);await wait(`new URLSearchParams(location.hash.split('?')[1]).get('brand')==='ReviewBrand'`);check('Filters submits real backend parameters while preserving the PIN',await evaluate(`(()=>{const q=new URLSearchParams(location.hash.split('?')[1]);return q.get('pin')==='673014'&&q.get('price')==='price_available'&&q.get('availability')==='in_stock'&&q.get('sellers')==='available';})()`));
 await navigate('/search?pin=673014');await wait(`!!document.querySelector('.sm-product')`);check('Call Now uses the approved telephone URI without placing a call',await evaluate(`document.querySelector('.sm-help-contact').getAttribute('href')==='tel:+918136906653'`));
 await evaluate(`document.querySelector('.sm-help a[href*="guided=1"]').click()`);await wait(`!!document.getElementById('purchase-enquiry')`);check('Help me choose opens the product-first quote journey and keeps location',await evaluate(`document.querySelectorAll('.quote-product-card').length>=1 && new URLSearchParams(location.hash.split('?')[1]).get('pin')==='673014' && document.getElementById('purchase-enquiry').elements.pin.value==='673014' && document.querySelector('[data-operation=send]').disabled`));
 await navigate('/search?pin=673014');await wait(`!!document.querySelector('.sm-product-actions')`);await evaluate(`document.querySelector('.sm-product-actions a:nth-child(2)').click()`);await wait(`!!document.getElementById('purchase-enquiry')`);check('Get a Quote opens the real product enquiry form with matching product and PIN',await evaluate(`document.getElementById('purchase-enquiry').elements.productId.value===${JSON.stringify(fixtureCompany)} && document.getElementById('purchase-enquiry').elements.pin.value==='673014' && document.querySelector('[data-operation=send]').disabled`));
 for(const mode of ['empty','error']){growthFixture='customer-marketplace-'+mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/search');await wait(`!!document.querySelector('.sm-empty')`);check('marketplace '+mode+' is honest and actionable',await evaluate(`!document.querySelector('.sm-product') && !!document.querySelector('.sm-empty a,.sm-empty button')`));}
 growthFixture='customer-marketplace';await evaluate(`document.querySelector('.sm-empty [data-account-action=refresh]').click()`);await wait(`!!document.querySelector('.sm-product')`);check('catalogue retry fetches data after a provider error',await evaluate(`!document.querySelector('.sm-empty[role=alert]') && document.querySelectorAll('.sm-product').length===1`));
 await send('Emulation.setDeviceMetricsOverride',{width:1024,height:1100,deviceScaleFactor:1,mobile:false});
 growthFixture='customer-directory';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const choice of ['1','home','business','unsure','__proto__']){const guidance={home:'rooftop_home',business:'commercial',unsure:'advice'},projectType=Object.hasOwn(guidance,choice)?guidance[choice]:'advice';await navigate('/customer/enquiry/new?guided='+choice);await wait(`!!document.getElementById('purchase-enquiry')`);check('product-first enquiry '+choice+' keeps help selection unfiltered by service and requires recipient review',await evaluate(`(()=>{const f=document.getElementById('purchase-enquiry');return f.dataset.productFirst==='true' && document.querySelectorAll('.quote-product-card').length>=1 && f.elements.service.value==='' && f.elements.helpMeChoose.value==='true' && f.elements.projectType.value==='${projectType}' && f.elements.mode.value==='multiple' && f.querySelector('[data-operation=send]').disabled && !!f.elements.pin && !!f.elements.address && !!f.elements.categoryId;})()`));}
 await navigate('/customer/enquiry/new?guided=1');await wait(`!!document.getElementById('purchase-enquiry')`);await evaluate(`(()=>{const api=Account.api;window.__productFirstFixtureApi=api;Account.api=(url,method,body)=>url==='/customer/enquiry-matches'?Promise.resolve({items:[{id:'${fixtureCompany}',name:'[LOCAL FIXTURE] Eligible Solar',city:'[LOCAL FIXTURE] City',service_areas:['[LOCAL FIXTURE] Ernakulam']}],total:1,page:1,pageSize:20,discovery:{mapAvailable:false,nearbyRadiusKm:25,reason:'[LOCAL FIXTURE] Verified company coordinates are unavailable.'},nearby:null}):api(url,method,body);})()`);
 await chooseQuoteLocation('state','Kerala');
 await chooseQuoteLocation('district','Ernakulam');
 await evaluate(`document.querySelector('#purchase-enquiry [data-operation=match]').click()`);await wait(`!!document.querySelector('.quote-company-card')`);check('product-first eligibility renders only supplied company data and an honest map fallback',await evaluate(`(()=>{const card=document.querySelector('.quote-company-card');return card.textContent.includes('[LOCAL FIXTURE] Eligible Solar') && !card.textContent.match(/km|rating|distance/i) && document.querySelectorAll('[data-quote-view]').length===2;})()`));await evaluate(`document.querySelector('[data-quote-view=map]').click()`);await wait(`!!document.querySelector('.quote-map-fallback')`);check('map toggle never invents a marker when verified coordinates are absent',await evaluate(`document.querySelector('.quote-map-fallback').textContent.includes('coordinates') && !document.querySelector('canvas,.leaflet-marker-icon,[data-map-marker]')`));await evaluate(`if(window.__productFirstFixtureApi){Account.api=window.__productFirstFixtureApi;delete window.__productFirstFixtureApi;}`);
 for(const [width,label] of [[390,'mobile'],[1280,'desktop']]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await wait(`document.documentElement.scrollWidth<=innerWidth+2`);check('product-first quote '+label+' layout fits the viewport',await evaluate(`document.documentElement.scrollWidth<=innerWidth+2 && !!document.querySelector('.quote-results')`));await writeFile(resolve(output,'product-first-quote-'+label+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 growthFixture='public-profile-unverified';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/storefront/'+fixtureCompany);await wait(`!!document.querySelector('.store-experience')`);check('unverified public profile keeps a safe location-check quotation action',await evaluate(`document.querySelector('.store-actions a.btn.primary')?.getAttribute('href')==='#/customer/enquiry/new?companyId=${fixtureCompany}' && document.querySelector('.info-callout')?.textContent.includes('Coverage needs verification')`));await evaluate(`document.querySelector('.store-actions a.btn.primary').click()`);await wait(`!!document.querySelector('#purchase-enquiry[data-product-first=true]')`);check('profile quotation carries the selected company into direct-recipient review',await evaluate(`(()=>{const f=document.querySelector('#purchase-enquiry');return f.elements.targetCompanyId.value==='${fixtureCompany}' && f.elements.mode.value==='direct' && f.querySelector('[data-operation=send]').disabled;})()`));

 for(const mode of ['pro','expired']){
  // Drain any focus-initiated refresh before loading the next fictional role.
  growthFixture=mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440])for(const route of ['/distributor/partners','/distributor/team']){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await evaluate('Account.invalidate();render()');await navigate(route.endsWith('team')?route+'?view=controls':route);await wait(`document.querySelector('[data-growth="${route.endsWith('team')?'executive':'partner'}"]')!==null`);
   check(`${mode} ${route} at ${width}px avoids horizontal overflow`,await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
   check(`${mode} ${route} creation control matches eligibility at ${width}px`,await evaluate(`document.querySelector('[data-growth="${route.endsWith('team')?'executive':'partner'}"]').closest('fieldset').disabled===${mode!=='pro'}`));
  }
  await navigate('/distributor/team?view=controls');await wait(`document.querySelector('.org-member-form')!==null`);
  check(mode+' executive activation control matches eligibility',await evaluate(`document.querySelector('.org-member-form select[name=status] option[value=active]').disabled===${mode!=='pro'}`));
  check(mode+' executive task assignment link matches eligibility',await evaluate(`!!document.querySelector('.growth-grid a[href="#/distributor/new?kind=tasks"]')===${mode==='pro'}`));
  await writeFile(resolve(output,mode+'-team.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 check('growth views do not introduce private API or navigation cache entries',await evaluate(`(async()=>{for(const name of await caches.keys()){for(const r of await (await caches.open(name)).keys()){const p=new URL(r.url).pathname;if(p.startsWith('/api')||p==='/'||p==='/index.html')return false;}}return true;})()`));

 growthFixture='owner-today';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const [width,height] of [[1366,768],[1440,900],[1536,864],[390,844],[768,1024],[1024,768]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});await evaluate('Account.invalidate();render()');await navigate('/distributor/dashboard');await wait('!!document.querySelector(".boss-dashboard")');
  check('Boss dashboard brand and white sidebar '+width+'x'+height,await evaluate('!!document.querySelector(".boss-sidebar .brand-mark") && document.querySelector(".boss-sidebar .brand-text").textContent.includes("MY SOLAR") && getComputedStyle(document.querySelector(".boss-sidebar")).backgroundColor==="rgb(255, 255, 255)"'));
  check('Boss dashboard readable layout fits '+width+'x'+height,await evaluate('document.documentElement.scrollWidth<=innerWidth+2'+(width>1100?' && document.documentElement.scrollHeight<=innerHeight+2':'')));
  check('Boss real fixture metrics and unavailable channels labelled '+width,await evaluate('document.querySelectorAll(".boss-kpi").length===4 && document.querySelector(".boss-team").textContent.includes("3") && document.querySelector(".boss-tools").textContent.includes("Not connected") && document.querySelector(".boss-sales").textContent.includes("not cash received")'));
  check('Boss panels do not clip content '+width,await evaluate('[...document.querySelectorAll(".boss-panel")].every(n=>n.scrollHeight<=n.clientHeight+2 && n.scrollWidth<=n.clientWidth+2)'));
  if(width===1366){
   await evaluate(`document.querySelector('.solar-menu-trigger').focus()`);
   await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
   await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
   await wait(`document.querySelector('.solar-menu-panel').clientHeight>35`);
   check('business navigation expands from the keyboard',await evaluate(`document.querySelector('.solar-menu-trigger').getAttribute('aria-expanded')==='true' && !document.querySelector('.solar-menu-panel').inert`));
   await evaluate(`document.querySelector('.solar-menu-trigger').click()`);
   await wait(`document.querySelector('.solar-menu-panel').clientHeight===0`);
   check('closed business navigation skips its links during keyboard navigation',await evaluate(`document.querySelector('.solar-menu-panel').inert`));
  }
  if(width<=1100){
   // Fresh route mount can still be within the existing 200ms drawer transition.
   // Assert its settled closed position, not an arbitrary 150ms animation frame.
   await wait('document.querySelector(".boss-sidebar").getBoundingClientRect().right<=1');
   check('Boss tablet/mobile sidebar does not cover content when closed '+width,await evaluate('document.querySelector(".boss-sidebar").getBoundingClientRect().right<=1 && document.querySelector(".boss-header .mobile-toggle").getBoundingClientRect().width>0'));
   await evaluate('document.querySelector(".boss-header .mobile-toggle").click()');await delay(350);
   check('Boss mobile drawer remains above scrim and accepts navigation',await evaluate('(()=>{const a=document.querySelector(".boss-sidebar.open .nav-item"),r=a.getBoundingClientRect();return a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()'));
   await evaluate('document.querySelector(".boss-sidebar .sidebar-close").click()');await delay(350);
   if(width<768){await evaluate('document.querySelector(".boss-footnote").scrollIntoView({block:"end"})');
   check('Boss mobile final actions clear the fixed work navigation',await evaluate('document.querySelector(".boss-footnote").getBoundingClientRect().bottom<=document.querySelector(".mobile-work-nav").getBoundingClientRect().top'));}
   await evaluate('window.scrollTo(0,0)');
  }
  await writeFile(resolve(output,'boss-dashboard-'+width+'x'+height+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await checkTvSalesOverview();
 await evaluate('(()=>{const f=document.querySelector("#boss-search");f.elements.destination.value="/distributor/customers";f.elements.search.value="[LOCAL FIXTURE] & safe";f.requestSubmit();})()');await delay(150);check('Boss search uses existing customer search with encoded text',await evaluate('location.hash.includes("/distributor/customers?search=%5BLOCAL%20FIXTURE%5D%20%26%20safe")'));
 const sidebarGeometry=()=>evaluate(`({
  rail:document.querySelector('.sidebar').getBoundingClientRect().width,
  group:document.querySelector('.workspace-nav-group').getBoundingClientRect().width,
  offset:document.querySelector('.workspace').getBoundingClientRect().left
 })`);
 for(const width of [1440,1024,390]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:768,deviceScaleFactor:1,mobile:width<768});
  await navigate('/distributor/dashboard');await wait("!!document.querySelector('.solar-menu-trigger')");
  const before=await sidebarGeometry();
  if(width<=1100)await evaluate("document.querySelector('.mobile-toggle').click()");
  for(const label of ['Sales','More']){
   await evaluate(`[...document.querySelectorAll('.solar-menu-trigger')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`);
  }
  await wait("document.querySelectorAll('.solar-menu-trigger[aria-expanded=true]').length===2 && document.querySelector('.boss-sidebar nav').scrollHeight>document.querySelector('.boss-sidebar nav').clientHeight");
  check('expanding business sections preserves menu width at '+width,(await sidebarGeometry()).group===before.group);
  await evaluate(`document.querySelector('.sidebar a[href="#/distributor/quotations"]').click()`);
  await wait("currentPath==='/distributor/quotations' && !!document.querySelector('.workspace-nav-group')");
  const after=await sidebarGeometry();
  check('Sales keeps dashboard sidebar and content aligned at '+width,after.rail===before.rail && after.group===before.group && after.offset===before.offset);
 }
 await navigate('/distributor/quotation/new');await wait('document.querySelector("h1")?.textContent.includes("Choose a customer requirement")');check('new quotation starts with real source selection, not an empty enquiry request',await evaluate('[...document.querySelectorAll("main a")].some(a=>a.getAttribute("href")==="#/distributor/crm") && [...document.querySelectorAll("main a")].some(a=>a.getAttribute("href")==="#/distributor/leads")'));
 for(const mode of ['owner-today','employee-today','setup']){
  growthFixture=mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await evaluate('Account.invalidate();render()');await navigate(mode==='setup'?'/distributor/setup':'/distributor/dashboard');
   await wait(mode==='setup'?`!!document.getElementById('org-business')`:`document.querySelector('h1')?.textContent.includes(${JSON.stringify(mode==='owner-today'?'Boss!':'My work today.')})`);
   check('distributor OS shell '+mode+' at '+width+'px uses the shared warm gray dashboard canvas',await evaluate('document.body.classList.contains("distributor-os") && getComputedStyle(document.querySelector(".workspace-header")).backgroundColor==="rgb(230, 227, 222)"'));
   check(`${mode} at ${width}px avoids horizontal overflow`,await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
   if(mode==='setup')check(`installer preset at ${width}px suggests installations without saving`,await evaluate(`document.querySelector('#org-business [name=services][value=rooftop_installation]').checked && !document.querySelector('#org-business [name=services][value=solar_panels]').checked`));
   else if(mode==='owner-today')check(`owner first-lead and quotation guidance at ${width}px`,await evaluate(`!!document.querySelector('.boss-quick a[href="#/distributor/new?kind=contacts"]') && !!document.querySelector('.boss-quick a[href="#/distributor/quotation/new"]')`));
   else check(`employee has assigned work without management actions at ${width}px`,await evaluate(`!!document.querySelector('main a[href="#/distributor/tasks"]') && !document.querySelector('main a[href="#/distributor/new?kind=contacts"]') && !document.querySelector('.boss-balance')`));
  }
  await writeFile(resolve(output,mode+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await navigate('/distributor/setup?step=profile');await wait(`!!document.querySelector('.workspace-presets')`);
 check('four supported business presets are accessible exclusive choices',await evaluate(`document.querySelectorAll('.workspace-presets input[type=radio]').length===4 && document.querySelector('.workspace-presets input[value=installer]').checked`));
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
  await evaluate('document.querySelector(".sidebar.open .sidebar-close")?.click()');
  await delay(300); // Settle the existing responsive drawer transition before inspection.
  for(const preset of ['distributor','dealer','installer','both']){
   await evaluate(`document.querySelector('.workspace-presets input[value="${preset}"]').click()`);
   check('business preset '+preset+' selected without saving at '+width+'px',await evaluate('Workspace.selectedPreset(document.querySelector("#org-profile"))==='+JSON.stringify(preset)+' && document.querySelectorAll(".workspace-presets input:checked").length===1'));
  }
  check('business presets fit '+width+'px',await evaluate('document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll(".workspace-presets label")].every(e=>e.getBoundingClientRect().width>=44)'));
  await evaluate('document.querySelector(".workspace-presets input[value=distributor]").focus()');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  check('business presets support arrow-key selection at '+width+'px',await evaluate('document.querySelector(".workspace-presets input[value=dealer]").checked'));
  if(width===390||width===1440){await evaluate('document.querySelector(".workspace-presets").scrollIntoView({block:"center"})');await writeFile(resolve(output,'business-presets-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 }


 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
  await navigate('/distributor/dashboard');await wait(`!!document.querySelector('.workspace-facilities')`);
  check(`setup dashboard shows three truthful facilities at ${width}px`,await evaluate(`document.querySelectorAll('.facility-card').length===3 && document.querySelector('main').textContent.includes('Setup in progress') && !document.querySelector('main').textContent.includes('Company active') && document.documentElement.scrollWidth<=innerWidth+2`));
  check(`new owners receive the white dashboard sidebar at ${width}px`,await evaluate(`document.body.classList.contains("boss-active") && !!document.querySelector(".boss-setup") && getComputedStyle(document.querySelector(".boss-sidebar")).backgroundColor==="rgb(255, 255, 255)" && !document.querySelector(".boss-sales") && ![...document.querySelectorAll("main a")].some(a=>a.getAttribute("href")==="#/distributor/new?kind=orders")`));
  if([390,1440].includes(width))await writeFile(resolve(output,'setup-dashboard-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await navigate('/distributor/public-profile');await wait(`document.querySelector('main').textContent.includes('Prepare your listing')`);
  check(`public profile manager at ${width}px preserves publication boundary`,await evaluate(`!document.querySelector('main a[href^="#/storefront?company="]') && document.documentElement.scrollWidth<=innerWidth+2`));
  await navigate('/distributor/white-label');await wait(`!!document.querySelector('main a[href^="https://wa.me/"]')`);
  check('Own the Automation web package benefits and exact pre-GST price '+width,await evaluate('(()=>{const p=document.querySelector(".own-automation");return p&&p.querySelectorAll(".own-automation-benefits article").length===3&&p.textContent.includes("35,000")&&p.textContent.includes("applicable GST")&&p.textContent.includes("WEB ONLY")&&p.textContent.includes("custom landing page")&&!p.querySelector("form");})()'));
  check('Own the Automation has a permitted primary menu destination '+width,await evaluate('[...document.querySelectorAll(".sidebar nav a")].some(a=>a.hash==="#/distributor/white-label"&&a.textContent.includes("Own the Automation"))'));
  if(width===390||width===1440)await writeFile(resolve(output,'own-automation-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  check(`consultation is an unsubmitted WhatsApp draft at ${width}px`,await evaluate(`document.querySelector('main a[href^="https://wa.me/"]').href.startsWith('https://wa.me/918136906653?text=') && document.querySelector('main').textContent.includes('does not submit or record') && document.documentElement.scrollWidth<=innerWidth+2`));
 }


 for(const [width,height] of [[1366,768],[1440,900],[1536,864]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await navigate('/distributor/dashboard');await wait('!!document.querySelector(".boss-setup")');
  check('Boss setup fits desktop without clipping '+width+'x'+height,await evaluate('document.documentElement.scrollHeight<=innerHeight+2 && document.documentElement.scrollWidth<=innerWidth+2 && [...document.querySelectorAll(".boss-setup-main>.boss-panel")].every(n=>n.scrollHeight<=n.clientHeight+2)'));
  await writeFile(resolve(output,'boss-setup-'+width+'x'+height+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await navigate('/distributor/setup?step=guide');await wait('!!document.querySelector(".practical-setup-steps")');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await delay(300);
  check('practical setup has seven truthful steps at '+width+'px',await evaluate('document.querySelectorAll(".practical-setup-steps>li").length===7 && document.querySelector("main").textContent.includes("0 of 7") && document.querySelector("main").textContent.includes("Unpublished")'));
  check('practical setup explains import and communication boundaries at '+width+'px',await evaluate('document.querySelector("main").textContent.includes("Bulk stock and financial opening-balance import are not available") && document.querySelector("main").textContent.includes("Automated WhatsApp and SMS are unavailable") && document.querySelector("#org-setup-decisions [name=reason]").required'));
  check('practical setup fits viewport at '+width+'px',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  if(width===390||width===1440){await evaluate('window.scrollTo(0,0)');await writeFile(resolve(output,'practical-setup-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 }
 growthFixture='owner-today';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/import');await wait('!!document.querySelector("[data-import-headings]")');
 check('reviewed imports provide blank CSV headings without inventing data',await evaluate('document.querySelectorAll("[data-import-headings]").length===2 && document.querySelector("main").textContent.includes("does not create employee or customer login accounts")'));
 check('customer CSV heading download is available by keyboard',await evaluate('(()=>{const b=document.querySelector("[data-import-headings=contacts]");b.focus();return document.activeElement===b && b.type==="button";})()'));
 growthFixture='setup';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 await send('Page.navigate',{url:base+'/#/distributor/onboarding'});
 await wait(`currentPath==='/distributor/dashboard' && !!document.querySelector('[data-home-company-trigger]')`);
 check('existing-company onboarding opens Home without creating a duplicate',await evaluate(`location.hash==='#/distributor/dashboard' && !document.getElementById('account-company-create')`));
 await navigate('/distributor/onboarding?new=1');await wait(`!!document.getElementById('account-company-create')`);
 check('company entry uses guided SIA company step with four supported business presets',await evaluate(`document.querySelectorAll('.scs-progress li').length===5 && document.querySelector('.scs-progress li[aria-current]').textContent.includes('Company') && document.querySelectorAll('.workspace-presets input[type=radio]').length===4 && !document.querySelector('.workspace-presets').textContent.includes('Supplier')`));
 growthFixture='customer-journey';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});
  for(const [route,ready] of [[`/customer/journey?id=${fixtureCompany}`,`document.querySelector('h1')?.textContent.includes('Home solar request')`],[`/customer/documents?kind=orders&id=${fixtureCompany}`,`!!document.querySelector('a[download]')`],[`/customer/compare?enquiryId=${fixtureCompany}`,`!!document.querySelector('.purchase-comparison')`],[`/search?pin=682001`,`!!document.getElementById('sm-search')`]]){
   await navigate(route);await wait(ready);check(`customer journey ${route.split('?')[0]} at ${width}px avoids overflow`,await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  }
  await navigate(`/product?id=${fixtureCompany}&pin=682001&state=Kerala&district=Ernakulam`);await wait(`!!document.querySelector('.offers-grid .offer-card')`);
  check(`product enquiry preserves selected PIN at ${width}px`,await evaluate(`Array.from(document.querySelectorAll('main a')).filter(a=>a.getAttribute('href').includes('/customer/enquiry/new')).every(a=>new URLSearchParams(a.hash.split('?')[1]).get('pin')==='682001')`));
 }
 await navigate(`/customer/enquiry/new?productId=${fixtureCompany}&pin=682001&state=Kerala&district=Ernakulam`);await wait(`!!document.getElementById('purchase-enquiry')`);
 check('new enquiry carries location without submitting automatically',await evaluate(`document.querySelector('#purchase-enquiry [name=pin]').value==='682001' && document.querySelector('#purchase-enquiry [name=state]').value==='Kerala' && document.querySelector('#purchase-enquiry [name=district]').value==='Ernakulam'`));
 await navigate(`/customer/documents?kind=orders&id=${fixtureCompany}`);await wait(`!!document.querySelector('a[download]')`);
 check('record downloads stay on authorized same-origin endpoints',await evaluate(`Array.from(document.querySelectorAll('a[download]')).length===2 && Array.from(document.querySelectorAll('a[download]')).every(a=>a.origin===location.origin && a.pathname.startsWith('/api/customer/experience/exports/orders/')) && !!document.querySelector('a[href*="format=html"][target="_blank"]')`));
 await writeFile(resolve(output,'customer-record-exports.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await runCustomerExportChecks();
 growthFixture='automation';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/automation');await wait(`document.querySelectorAll('.automation-rule').length===5`);
  await evaluate(`document.querySelector('.automation-rule').open=true`);
  check(`automation controls at ${width}px avoid horizontal overflow`,await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  check(`automation starts paused and requires approval at ${width}px`,await evaluate(`!document.querySelector('[data-rule=followup] [name=enabled]').checked && !document.querySelector('[data-rule=followup] [name=confirm]').checked && !!document.querySelector('[data-retry]')`));
  if(width===360)await writeFile(resolve(output,'automation-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await navigate('/customer/reminders');await wait(`!!document.querySelector('[data-preferences]')`);check(`personal reminder choices at ${width}px avoid overflow`,await evaluate(`document.documentElement.scrollWidth<=innerWidth+2 && document.querySelectorAll('[data-preferences] [name=kinds]').length===5`));
 }
 await navigate('/distributor/automation');await wait(`!!document.querySelector('[data-rule=followup]')`);await evaluate(`const form=document.querySelector('[data-rule=followup]');form.closest('details').open=true;form.elements.reason.value='[LOCAL FIXTURE] reviewed settings';form.requestSubmit();`);await wait(`document.querySelector('[data-rule=followup] .automation-feedback').textContent.includes('approval confirmation')`);
 check('unchecked automation confirmation blocks the save before API submission',await evaluate(`!document.querySelector('[data-rule=followup] [name=confirm]').checked`));
 await writeFile(resolve(output,'automation-desktop.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 growthFixture='release-tools';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440])for(const route of ['/account-security','/distributor/website','/distributor/import','/distributor/templates','/distributor/equipment','/distributor/service-contracts','/platform/operations','/platform/costs','/platform/white-label-requests','/platform/locations']){
 await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate(route);await wait('!!document.querySelector("main h1") && !document.querySelector(".account-loading")');
 check('release screen '+route+' at '+width+'px fits viewport',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
 check('release screen '+route+' at '+width+'px has meaningful content',await evaluate('document.querySelector("main").textContent.length>100 && !document.querySelector("main").textContent.includes("Your company role does not grant")'));
 }
 await navigate('/distributor/website');check('website publication needs explicit confirmation',await evaluate(`!Array.from(document.querySelectorAll('form[data-release]')).find(f=>f.dataset.release==='website/publish').elements.confirm.checked`));
 await evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend','<a data-private-download data-private-print href="/api/companies/current/records/quotations/${fixtureCompany}/print">[LOCAL FIXTURE] print</a>');document.querySelector('a[data-private-print]').click();`);await wait(`document.querySelector('#private-preview')?.srcdoc.includes('private printable record')`);
 check('private print request carries the current account and company context',privatePrintContext);
 check('print preview permits printing but cannot access its parent origin',await evaluate(`document.querySelector('#private-preview').sandbox.contains('allow-modals') && !document.querySelector('#private-preview').sandbox.contains('allow-same-origin')`));
 growthFixture='finance';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440])for(const kind of ['summary','orders','invoices','projects','bills']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate(kind==='summary'?'/distributor/accounts':'/distributor/record?kind='+kind+'&id='+fixtureCompany);
  await wait(`document.querySelector('main')?.textContent.includes('${kind==='summary'?'Operational finance - recorded balances':kind==='orders'?'Order finance and advances':kind==='invoices'?'Invoice adjustments and settlement':kind==='projects'?'Project costs and conditional margin':'Supplier payments and cost assignment'}')`);
  await evaluate(`document.querySelectorAll('main details').forEach(d=>d.open=true)`);
  check('finance '+kind+' at '+width+'px fits viewport',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  check('finance '+kind+' at '+width+'px requires actual-record confirmation',await evaluate(`document.querySelectorAll('input[name=confirmRecord]').length>0 && [...document.querySelectorAll('input[name=confirmRecord]')].every(i=>!i.checked)`));
  if(kind==='projects')check('margin at '+width+'px stays unavailable before completeness review',await evaluate(`document.querySelector('main').textContent.includes('Project margin is not available.') && !!document.querySelector('form[data-endpoint$="/review-costs"]')`));
  if(kind==='invoices')check('partial invoice at '+width+'px distinguishes source order terms',await evaluate(`document.querySelector('main').textContent.includes('not a partial tax breakdown') && !!document.querySelector('form[data-endpoint$="/credits"]') && !!document.querySelector('form[data-endpoint="/finance/refunds"]')`));
  if([390,1440].includes(width)&&['summary','invoices','projects'].includes(kind))await writeFile(resolve(output,'finance-'+kind+'-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await evaluate(`(()=>{const f=document.querySelector('form[data-endpoint$="/payments"]');f.elements.amount.value='1.23';f.elements.externalReference.value='[LOCAL FIXTURE] real record ref';f.elements.reason.value='[LOCAL FIXTURE] actual transaction';f.elements.confirmRecord.checked=true;f.requestSubmit();})()`);await wait('!!document.querySelector(".ops-feedback[role=alert]")');
 check('supplier payment sends decimal string, explicit confirmation and scoped headers',lastPeoplePayload?.body.amount==='1.23'&&lastPeoplePayload.body.confirmRecord===true&&lastPeoplePayload.headers['x-company-id']===fixtureCompany&&lastPeoplePayload.headers['x-account-id']===fixtureUser);
 check('failed financial write does not report a payment succeeded',await evaluate(`document.querySelector('.ops-feedback[role=alert]').textContent.includes('does not perform business actions')`));
 growthFixture='finance-unknown-cost';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/record?kind=projects&id='+fixtureCompany);await wait(`document.querySelector('main').textContent.includes('Some cost tax is unknown')`);
 check('unknown tax does not display zero net cost or offer a completeness review',await evaluate(`document.querySelector('main').textContent.includes('Not available') && !document.querySelector('form[data-endpoint$="/review-costs"]')`));

 for(const report of ['sales','workload','delays','aging','expenses','procurement','service']){
  growthFixture='management-'+report;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/reports?report='+report);await wait(`document.querySelector('main')?.textContent.includes('[LOCAL FIXTURE] Source groups')`);
   check(report+' management report at '+width+'px avoids overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
   check(report+' report at '+width+'px has source links and dates',await evaluate(`!!document.querySelector('form[data-report-filter] input[name=from]') && !!document.querySelector('a[href="#/distributor/record?kind=tasks&id=${fixtureCompany}"]')`));
   if(report==='expenses')check('unknown report tax at '+width+'px remains unavailable',await evaluate(`document.querySelector('main').textContent.includes('Unavailable - unknown tax')`));
   if(report==='delays'&&[390,1440].includes(width))await writeFile(resolve(output,'management-delays-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
 }
 await evaluate(`(()=>{const f=document.querySelector('form[data-report-filter]');f.elements.from.value='2026-10-02';f.elements.to.value='2026-10-20';f.requestSubmit();})()`);await wait(`location.hash.includes('from=2026-10-02')`);check('report activity filter retains selected report and dates',await evaluate(`location.hash.includes('report=service') && location.hash.includes('to=2026-10-20')`));
 growthFixture='management-field';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/field');await wait(`document.querySelector('main')?.textContent.includes('Site access pending')`);
  check('mobile field work at '+width+'px avoids overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  check('field work at '+width+'px shows actual blockers and completion requirements',await evaluate(`document.querySelector('main').textContent.includes('Required checklist items remaining: 2') && document.querySelector('main').textContent.includes('Prerequisites remaining: 1') && document.querySelector('main').textContent.includes('Completion evidence is required.') && !!document.querySelector('a[href="#/distributor/field?view=overdue"]')`));
 }

 for(const mode of ['retention','retention-field','retention-customer','retention-customer-closed']){
  growthFixture=mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate((mode.includes('customer')?'/customer/business-record':'/distributor/record')+'?kind=service&id='+fixtureCompany);await wait(`document.querySelector('main')?.textContent.includes('After-sales progress and customer feedback')`);await evaluate(`document.querySelectorAll('main details').forEach(d=>d.open=true)`);
   check(mode+' at '+width+'px avoids overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
   if(mode==='retention-customer')check('customer confirmation at '+width+'px has no default acceptance',await evaluate(`document.querySelector('form[data-endpoint$="/respond"]').elements.accepted.value==='' && !document.querySelector('form[data-endpoint$="/retention"]')`));
   if(mode==='retention-field')check('assigned service staff at '+width+'px cannot close, escalate or approve warranty',await evaluate(`!document.querySelector('[name=action][value=close_exception]') && !document.querySelector('[name=action][value=escalate]') && !document.querySelector('[name=action][value=warranty]') && !!document.querySelector('[name=action][value=maintenance]')`));
   if([390,1440].includes(width)&&mode==='retention-customer')await writeFile(resolve(output,'retention-customer-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  if(mode==='retention-customer'){
   lastPeoplePayload=null;await evaluate(`(()=>{const f=document.querySelector('form[data-endpoint$="/respond"]');f.elements.accepted.value='false';f.elements.comment.value='[LOCAL FIXTURE] More help needed';f.elements.rating.value='2';f.requestSubmit();})()`);await wait(`!!document.querySelector('.ops-feedback[role=alert]')`);
   check('customer response binds exact resolution, revision and actor context',lastPeoplePayload?.body.accepted===false&&lastPeoplePayload.body.resolutionId===fixtureStaff&&lastPeoplePayload.body.revision===4&&lastPeoplePayload.headers['x-account-id']===fixtureUser);
   check('failed response does not claim closure or feedback saved',await evaluate(`document.querySelector('.ops-feedback[role=alert]').textContent.includes('does not perform business actions')`));
  }
 }
 growthFixture='retention';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/record?kind=service&id='+fixtureCompany);await wait(`!!document.querySelector('[name=action][value=communication]')`);lastPeoplePayload=null;
 await evaluate(`(()=>{const f=document.querySelector('[name=action][value=communication]').form;f.closest('details').open=true;f.elements.recordedOn.value='2026-10-24';f.elements.summary.value='[LOCAL FIXTURE] Attempted phone call';f.elements.reference.value='';f.requestSubmit();})()`);await wait(`!!document.querySelector('.ops-feedback[role=alert]')`);
 check('communication logging sends only structured details with explicit sharing choice',lastPeoplePayload?.body.details?.summary==='[LOCAL FIXTURE] Attempted phone call'&&lastPeoplePayload.body.customerVisible===false&&lastPeoplePayload.body.action==='communication'&&!Object.hasOwn(lastPeoplePayload.body,'summary'));

 growthFixture='funding';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440])for(const view of ['list','new','record']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate(view==='list'?'/distributor/funding':view==='new'?'/distributor/new?kind=funding':'/distributor/record?kind=funding&id='+fixtureCompany);await wait(`document.querySelector('main')?.textContent.includes('${view==='list'?'Loans & subsidies':view==='new'?'Track one application':'Loan / subsidy tracking - separate amounts'}')`);
  check('funding '+view+' at '+width+'px avoids overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  if(view==='record'){await wait(`!!document.querySelector('.release-form[data-release=files]')`);check('funding at '+width+'px keeps documents private and money confirmation unchecked',await evaluate(`document.querySelector('.release-form [name=customerVisible]').disabled && !document.querySelector('form[data-endpoint$="/disbursements"] [name=confirmRecord]').checked && document.querySelector('main').textContent.includes('Previous internal progress: under_review')`));if([390,1440].includes(width))await writeFile(resolve(output,'funding-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 }
 holdFundingFiles=true;heldFundingFiles=null;await evaluate('Account.invalidate();render()');await wait(`!!document.querySelector('form[data-endpoint$="/progress"]') && !!document.getElementById('private-files-funding-${fixtureCompany}')`);await evaluate(`document.querySelector('form[data-endpoint$="/progress"]').elements.nextAction.value='[LOCAL FIXTURE] Unsaved follow-up draft'`);holdFundingFiles=false;await send('Fetch.fulfillRequest',{requestId:heldFundingFiles.id,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(heldFundingFiles.value)).toString('base64')});heldFundingFiles=null;await wait(`!!document.querySelector('.release-form[data-release=files]')`);check('asynchronous funding file panel preserves the unsaved progress draft',await evaluate(`document.querySelector('form[data-endpoint$="/progress"]').elements.nextAction.value==='[LOCAL FIXTURE] Unsaved follow-up draft'`));
 lastPeoplePayload=null;await evaluate(`(()=>{const f=document.querySelector('form[data-endpoint$="/disbursements"]');f.elements.amount.value='12.34';f.elements.postedOn.value='2026-10-24';f.elements.externalReference.value='[LOCAL FIXTURE] Actual receipt';f.elements.recipient.value='[LOCAL FIXTURE] Customer';f.elements.evidenceReference.value='[LOCAL FIXTURE] Evidence';f.elements.reason.value='[LOCAL FIXTURE] Recorded funds';f.elements.confirmRecord.checked=true;f.requestSubmit();})()`);await wait('!!document.querySelector(".ops-feedback[role=alert]")');
 check('funding records decimal amount and explicit confirmation within current tenant',lastPeoplePayload?.body.amount==='12.34'&&lastPeoplePayload.body.confirmRecord===true&&lastPeoplePayload.body.revision===3&&lastPeoplePayload.headers['x-company-id']===fixtureCompany&&lastPeoplePayload.headers['x-account-id']===fixtureUser);
 check('failed funding write does not claim money received',await evaluate(`document.querySelector('.ops-feedback[role=alert]').textContent.includes('does not perform business actions')`));
 growthFixture='funding-sales';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/record?kind=funding&id='+fixtureCompany);await wait(`!!document.querySelector('form[data-endpoint$="/progress"]')`);
 check('assigned sales staff have progress controls without decision or money posting authority',await evaluate(`!!document.querySelector('form[data-endpoint$="/progress"]') && !document.querySelector('form[data-endpoint$="/decision"]') && !document.querySelector('form[data-endpoint$="/disbursements"]') && !document.querySelector('form[data-endpoint$="/update"]') && !document.querySelector('form[data-endpoint$="/reverse"]')`));

 growthFixture='installation';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440])for(const kind of ['projects','inventory']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/record?kind='+kind+'&id='+fixtureCompany);await wait(`!!document.querySelector('form[data-endpoint$="/${kind==='projects'?'installation/approve':'stock/transfer'}"]')`);await evaluate(`document.querySelectorAll('main details').forEach(d=>d.open=true)`);
  check('installation '+kind+' at '+width+'px avoids overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  if(kind==='projects'){check('readiness at '+width+'px requires explicit current-record approval',await evaluate(`!document.querySelector('form[data-endpoint$="/installation/approve"] [name=confirm]').checked && document.querySelector('main').textContent.includes('Ready for manager review')`));check('utility at '+width+'px is separate and private by default',await evaluate(`!!document.querySelector('form[data-endpoint$="/utility"]') && !document.querySelector('form[data-endpoint$="/utility"] [name=customerVisible]').checked && document.querySelector('main').textContent.includes('does not establish utility approval')`));}
  if([390,1440].includes(width))await writeFile(resolve(output,'installation-'+kind+'-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await navigate('/distributor/record?kind=projects&id='+fixtureCompany);await wait(`!!document.querySelector('form[data-endpoint$="/installation/approve"]')`);lastPeoplePayload=null;await evaluate(`(()=>{const f=document.querySelector('form[data-endpoint$="/installation/approve"]');f.elements.reason.value='[LOCAL FIXTURE] Reviewed current records';f.elements.confirm.checked=true;f.requestSubmit();})()`);await wait('!!document.querySelector(".ops-feedback[role=alert]")');
 check('readiness approval submits typed confirmation and context',lastPeoplePayload?.body.confirm===true&&lastPeoplePayload.body.revision===7&&lastPeoplePayload.body.fingerprint==='fixture-only-readiness'&&lastPeoplePayload.headers['x-company-id']===fixtureCompany);
 check('failed readiness write never claims successful approval',await evaluate(`document.querySelector('.ops-feedback[role=alert]').textContent.includes('does not perform business actions')`));
 growthFixture='installation-field';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/record?kind=projects&id='+fixtureCompany);await wait(`document.querySelector('main').textContent.includes('Installation readiness')`);
 check('field employee sees observations without manager or stock controls',await evaluate(`!!document.querySelector('form[data-endpoint*="/installation/checks/"]') && !document.querySelector('form[data-endpoint$="/installation/approve"]') && !document.querySelector('form[data-endpoint$="/utility"]') && !document.querySelector('form[data-endpoint$="/reserve"]') && !document.querySelector('form[data-endpoint$="/review-costs"]')`));

 growthFixture='coordination';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440])for(const kind of ['projects','tasks']){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/record?kind='+kind+'&id='+fixtureCompany);await wait(`!!document.querySelector('${kind==='projects'?'.coordination-timeline':'form[data-endpoint$="/checklist"]'}')`);
  check('coordination '+kind+' at '+width+'px fits viewport',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  check('coordination '+kind+' at '+width+'px shows accountable history',await evaluate(`document.querySelector('main').textContent.includes('Previous employee') && document.querySelector('main').textContent.includes('Receiving employee')`));
  if(kind==='projects')check('project controls at '+width+'px include blocker, stage schedule and reviewed transfer',await evaluate(`!!document.querySelector('.coordination-blocker') && !!document.querySelector('form[data-endpoint$="/stages"] input[name=position]') && !!document.querySelector('[data-handoff-preview]') && !document.querySelector('[data-handoff-confirm]')`));
  else check('task controls at '+width+'px include protected prerequisites and checklist',await evaluate(`document.querySelector('main').textContent.includes('Restricted prerequisite') && !document.querySelector('a[href="#/distributor/record?kind=tasks&id=${fixtureStaff}"]') && !!document.querySelector('input[name=evidenceRequired]') && !!document.querySelector('input[name=required]')`));
  if(width===390||width===1440)await writeFile(resolve(output,'coordination-'+kind+'-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await navigate('/distributor/record?kind=projects&id='+fixtureCompany);await wait('!!document.querySelector(".work-handoff")');
 await evaluate(`document.querySelector('[data-stage-config]').click()`);check('editing a stage prefills saved values and focuses its title',await evaluate(`document.querySelector('form[data-endpoint$="/stages"]').elements.code.value==='survey' && document.activeElement.name==='title'`));
 await evaluate(`(()=>{const f=document.querySelector('.work-handoff');f.elements.toUserId.value='${fixtureStaff}';f.elements.reason.value='[LOCAL FIXTURE] explicit reviewed transfer';f.querySelector('[data-handoff-preview]').click();})()`);await wait('!!document.querySelector("[data-handoff-confirm]")');
 check('handoff preview requires explicit unchecked approval',await evaluate(`!document.querySelector('.work-handoff [name=confirm]').checked && document.querySelector('.handoff-preview').textContent.includes('Preview only')`));
 await evaluate(`document.querySelector('[data-handoff-confirm]').click()`);await wait(`document.querySelector('.work-handoff .ops-feedback').textContent.includes('explicitly confirm')`);check('handoff cannot execute without reviewed approval',true);
 await evaluate(`document.querySelector('.work-handoff [name=reason]').value='Changed reason';document.querySelector('.work-handoff [name=reason]').dispatchEvent(new Event('input',{bubbles:true}))`);check('changing handoff input clears its pending approval',await evaluate(`!document.querySelector('[data-handoff-confirm]')`));
 await navigate('/distributor/record?kind=tasks&id='+fixtureCompany);await wait('!!document.querySelector("form[data-endpoint$=coordination]")');
 await evaluate(`(()=>{const f=document.querySelector('form[data-endpoint$=coordination]');f.elements.reason.value='[LOCAL FIXTURE] schedule update';f.requestSubmit();})()`);await wait('!!document.querySelector(".ops-feedback[role=alert]")');
 check('task schedule submits typed booleans with account and company scope',lastPeoplePayload?.body.evidenceRequired===true&&lastPeoplePayload?.body.revision===1&&lastPeoplePayload.headers['x-company-id']===fixtureCompany&&lastPeoplePayload.headers['x-account-id']===fixtureUser);
 check('unsuccessful coordination write never claims success',await evaluate(`document.querySelector('.ops-feedback[role=alert]').textContent.includes('does not perform business actions')`));

 growthFixture='people-controls';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/team?view=controls');await wait('!!document.querySelector(".people-controls")');
  await evaluate('document.querySelectorAll(".people-controls details").forEach(d=>d.open=true)');
  check('people controls at '+width+'px fit viewport',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  check('people controls at '+width+'px expose teams, profiles and pipeline',await evaluate('document.querySelectorAll(".people-control").length>=5 && !!document.querySelector("[data-sales-pipeline]") && !!document.querySelector("[data-stage-add]")'));
  if(width===360||width===1440){await evaluate('document.querySelector(".people-controls").scrollIntoView()');await writeFile(resolve(output,'people-controls-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 }
 lastPeoplePayload=null;await evaluate('document.querySelector("[data-role-template]").click()');check('job template loads an unsaved restricted profile for explicit owner review',lastPeoplePayload===null&&await evaluate('(()=>{const f=document.querySelector("[data-control=profiles]");return f.elements.name.value==="Telecaller" && f.elements.baseRole.value==="sales" && [...f.querySelectorAll("[name=permissions]:checked")].map(p=>p.value).sort().join(",")==="company.read,crm.read,workspace.read" && f.querySelector(".org-feedback").textContent.includes("No permissions have been saved");})()'));
 await evaluate(`const profile=document.querySelector('[data-control="profiles"]');profile.elements.baseRole.value='field_engineer';profile.elements.baseRole.dispatchEvent(new Event('change',{bubbles:true}));`);
 check('profile permissions change with the selected base role',await evaluate(`Array.from(document.querySelectorAll('[data-control="profiles"] [name=permissions]')).every(i=>['workspace.read','company.read','tasks.own'].includes(i.value))`));
 await evaluate(`document.querySelector('[data-stage-add]').click();`);check('owner can add a distinct custom stage without changing existing codes',await evaluate(`document.querySelectorAll('.sales-stage').length===5 && new Set(Array.from(document.querySelectorAll('.sales-stage [name=code]')).map(i=>i.value)).size===5`));
 await evaluate(`const row=document.querySelector('.sales-stage:last-child');row.querySelector('[name=stageLabel]').value='[LOCAL FIXTURE] Survey';row.querySelector('[name=stageLabel]').dispatchEvent(new Event('change',{bubbles:true}));`);
 check('new stages become available as explicit next-stage choices',await evaluate(`Array.from(document.querySelector('.sales-stage [name=next]').options).some(o=>o.textContent==='[LOCAL FIXTURE] Survey')`));
 await evaluate(`document.querySelector('.sales-stage:last-child [data-stage-remove]').click()`);check('unused custom stages can be removed in the editor',await evaluate(`document.querySelectorAll('.sales-stage').length===4`));
 lastPeoplePayload=null;
 await evaluate(`{const f=document.querySelector('[data-control="profiles"]');f.elements.name.value='[LOCAL FIXTURE] Field role';f.elements.reason.value='[LOCAL FIXTURE] permission review';f.elements.discountPercent.value='5.25';f.requestSubmit();}`);
 await wait(`document.querySelector('[data-control="profiles"] .org-feedback').textContent.includes('does not perform business actions') && document.querySelector('[data-control="profiles"] button.btn.primary')?.disabled===false`);
 check('role-profile form sends scoped permissions and integer discount limits',lastPeoplePayload?.body.discountLimitBps===525&&lastPeoplePayload.body.baseRole==='field_engineer'&&Array.isArray(lastPeoplePayload.body.permissions)&&!Object.hasOwn(lastPeoplePayload.body,'discountPercent')&&lastPeoplePayload.headers['x-company-id']===fixtureCompany);
 check('failed configuration save retains the draft without claiming success',await evaluate(`document.querySelector('[data-control="profiles"] [name=name]').value==='[LOCAL FIXTURE] Field role' && document.querySelector('[data-control="profiles"] .org-feedback').textContent.includes('does not perform business actions')`));
 lastPeoplePayload=null;
 await evaluate(`{const f=document.querySelector('[data-control="policy"]');f.elements.reason.value='[LOCAL FIXTURE] approval policy review';f.elements.discountPercent.value='7.25';f.elements.requireReview.checked=true;f.elements.qualificationRequired.checked=true;f.requestSubmit();}`);
 await wait(`document.querySelector('[data-control="policy"] .org-feedback').textContent.length>0`);
 check('sales-policy form sends typed approvals and structured stage transitions',lastPeoplePayload?.body.discountLimitBps===725&&lastPeoplePayload.body.requireReview===true&&lastPeoplePayload.body.qualificationRequired===true&&lastPeoplePayload.body.pipeline?.length===4&&Array.isArray(lastPeoplePayload.body.pipeline[0].next)&&!Object.hasOwn(lastPeoplePayload.body,'code')&&!Object.hasOwn(lastPeoplePayload.body,'stageLabel'));
 growthFixture='os-auditor';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/team');await wait('document.querySelector("h1")?.textContent==="Company team"');check('read-only auditor team at '+width+'px has no mutation forms',await evaluate('!document.querySelector("main form") && !document.querySelector("[data-role-template]") && document.documentElement.scrollWidth<=innerWidth+2 && document.body.classList.contains("distributor-os")'));
 await navigate('/distributor/setup');await wait('document.querySelector("main").textContent.includes("Read-only company profile")');check('auditor company details at '+width+'px remain read-only',await evaluate('!document.querySelector("main form") && !!document.querySelector(".solar-os-overview") && document.documentElement.scrollWidth<=innerWidth+2'));
 await navigate('/distributor/audit');await wait('document.querySelector("h1")?.textContent==="Audit trail"');check('auditor trail at '+width+'px uses existing records and offers no sign-off',await evaluate('!document.querySelector("main form") && document.querySelector("main").textContent.includes("does not approve") && document.documentElement.scrollWidth<=innerWidth+2'));
 }
 holdQuoteTemplates=true;growthFixture='os-quote-sources';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/quotation/new?enquiryId='+fixtureCompany);await wait('!!document.querySelector("#purchase-builder")');if(width===360){await evaluate('document.querySelector("#purchase-builder [name=reference]").value="[LOCAL FIXTURE] Retained draft"');check('quotation editor handles a named ID control without losing its form identity',await evaluate('typeof document.querySelector("#purchase-builder").id==="object" && document.querySelector("#purchase-builder").matches("#purchase-builder")'));}await evaluate('document.querySelector("[data-own-offer-open]").click()');await wait('!!document.querySelector("[data-own-offer-pick]")');check('own seller source picker at '+width+'px is readable',await evaluate('document.documentElement.scrollWidth<=innerWidth+2 && document.querySelector(".purchase-offer-results").textContent.includes("not live stock")'));await evaluate('document.querySelector("[data-own-offer-pick]").click()');check('source picker copies recorded offer ID/revision and real price at '+width+'px',await evaluate('document.querySelector(".purchase-line [name=offerRevision]").value==="4" && document.querySelector(".purchase-line [name=unitPrice]").value==="123.45" && document.querySelector("[data-offer-note]").textContent.includes("not live stock")'));if(width===360){if(!heldQuoteTemplates)throw Error('Expected deferred template request');holdQuoteTemplates=false;await send('Fetch.fulfillRequest',{requestId:heldQuoteTemplates.id,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(heldQuoteTemplates.value)).toString('base64')});heldQuoteTemplates=null;await wait('!!document.querySelector("[data-template-picker]")');check('late template loading updates inline and preserves unsaved quote/source fields',await evaluate('document.querySelector("#purchase-builder [name=reference]").value==="[LOCAL FIXTURE] Retained draft" && document.querySelector(".purchase-line [name=offerRevision]").value==="4"'));}}
 lastPeoplePayload=null;await evaluate('(()=>{const f=document.querySelector("#purchase-builder");f.elements.reference.value="[LOCAL FIXTURE] Source quote";f.elements.taxMode.value="exclusive";f.elements.chargesTaxRate.value="0";f.requestSubmit();})()');await wait('document.querySelector(".purchase-feedback").textContent.includes("does not perform business actions")');check('quote submission binds selected offer to its revision without browser snapshots',lastPeoplePayload?.body.items[0].offerId===fixtureStaff&&lastPeoplePayload?.body.items[0].offerRevision===4&&!Object.hasOwn(lastPeoplePayload.body.items[0],'offer_snapshot'));check('failed quote save retains the source and makes no success claim',await evaluate('document.querySelector(".purchase-line [name=offerRevision]").value==="4" && !!document.querySelector("#purchase-builder")'));await evaluate('document.querySelector("[data-catalogue-clear]").click()');check('clearing catalogue link also clears seller provenance',await evaluate('document.querySelector(".purchase-line [name=offerId]").value==="" && document.querySelector(".purchase-line [name=offerRevision]").value===""'));
 growthFixture='quote-review';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/quotation?id='+fixtureCompany);await wait('!!document.querySelector("#purchase-review")');
  check('quotation review at '+width+'px fits viewport',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
  check('quotation review at '+width+'px requires a reason and offers explicit approval',await evaluate(`document.querySelector('#purchase-review [name=reason]').required && Array.from(document.querySelector('#purchase-review [name=action]').options).some(o=>o.value==='approve') && document.querySelector('main').textContent.includes('Approval does not send')`));
  check('quotation-only reviewer at '+width+'px has actionable controls without unauthorised enquiry links',await evaluate(`document.querySelector('#purchase-review').closest('.purchase-section').querySelector('h2').textContent==='Next action' && !document.querySelector('main a[href="#/distributor/leads"]') && !document.querySelector('main a[href^="#/distributor/enquiry?"]')`));
  if(width===360||width===1440){await evaluate('window.scrollTo(0,0)');await writeFile(resolve(output,'quote-review-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));}
 }
 for(const mode of ['customer-360','customer-360-sales']){
  growthFixture=mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/record?kind=contacts&id='+fixtureCompany);await wait('!!document.querySelector(".customer-360")');
   check(mode+' at '+width+'px fits viewport',await evaluate('document.documentElement.scrollWidth<=innerWidth+2'));
   check(mode+' at '+width+'px shows next action and connected records',await evaluate('document.querySelector(".customer-360").textContent.includes("Call customer") && document.querySelector(".customer-360-records").textContent.includes("Confirmed order")'));
   check(mode+' at '+width+'px respects financial visibility',await evaluate(mode==='customer-360'?'document.querySelectorAll(".customer-360-totals strong").length===6':'!document.querySelector(".customer-360-totals") && document.querySelector(".customer-360").textContent.includes("require accounting access")'));
   await evaluate('document.querySelector(".customer-360 details").open=false;document.querySelector(".customer-360 summary").focus()');await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
   check(mode+' at '+width+'px opens responsible employees by keyboard',await evaluate('document.querySelector(".customer-360 details").open'));
   if(width===360||width===1440){await evaluate('window.scrollTo(0,0)');await writeFile(resolve(output,mode+'-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));}
  }
 }
 growthFixture='final-os';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const width of [360,390,768,1024,1280,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await delay(300);
  await navigate('/distributor/quotation/new?leadId='+fixtureCompany);await wait('!!document.querySelector("#purchase-builder")');
  check('manual quotation reuses builder without a fake enquiry at '+width+'px',await evaluate('document.querySelector("#purchase-builder [name=leadId]").value==='+JSON.stringify(fixtureCompany)+' && document.querySelector("#purchase-builder [name=enquiryId]").value==="" && document.documentElement.scrollWidth<=innerWidth+2'));
  await navigate('/distributor/record?kind=orders&id='+fixtureCompany);await wait('!!document.querySelector("form[data-endpoint$=fulfilment]")');
  check('order delivery and return controls fit '+width+'px',await evaluate('document.querySelector("form[data-endpoint$=fulfilment] [name=deliveryId]") && document.querySelector("main").textContent.includes("0.000 / 1.000") && document.documentElement.scrollWidth<=innerWidth+2'));
  check('finance exports allow explicit page selection at '+width+'px',await evaluate('document.querySelector("[data-export-page]").max==="10000" && document.querySelectorAll("[data-finance-export]").length===8'));
  await navigate('/distributor/record?kind=leads&id='+fixtureCompany);await wait('!!document.querySelector("form[data-endpoint$=attribution]")');
  check('lead source and actual response controls fit '+width+'px',await evaluate('document.querySelector("form[data-endpoint$=response]") && document.querySelector("main").textContent.includes("No delivery or recipient read confirmation") && document.documentElement.scrollWidth<=innerWidth+2'));
  await navigate('/distributor/setup?step=delivery');await wait('document.querySelector("h1")?.textContent.includes("Know what is ready")');
  check('launch checklist never claims external acceptance at '+width+'px',await evaluate('document.querySelector("main").textContent.includes("pilot acceptance required") && !document.querySelector("main input[readonly]") && document.documentElement.scrollWidth<=innerWidth+2'));
  if(width===390||width===1440)await writeFile(resolve(output,'solar-os-delivery-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await runOnboardingChecks();
 growthFixture='master-notifications';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/notifications');await wait('document.querySelector("main").textContent.includes("Manual quotation follow-up")');
 check('manual quotation notification opens its real version without a null enquiry',await evaluate('[...document.querySelectorAll("main a")].some(a=>a.getAttribute("href")==="#/distributor/quotation?id='+fixtureCompany+'") && ![...document.querySelectorAll("main a")].some(a=>a.getAttribute("href")?.includes("enquiry?id=null"))'));


 growthFixture='trial-locked';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
 for(const [width,height] of [[1366,768],[1440,900],[1536,864]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await navigate('/distributor/dashboard');await wait('!!document.querySelector(".boss-setup")');
  check('active company without trial gets truthful compact Boss home '+width,await evaluate('document.querySelector(".boss-welcome").textContent.includes("Your company is ready") && !document.querySelector(".boss-kpis").textContent.includes("Confirmed orders") && document.documentElement.scrollHeight<=innerHeight+2 && document.documentElement.scrollWidth<=innerWidth+2'));
 }
 for(const mode of ['locked','expired']){
  growthFixture='trial-'+mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const width of [360,390,768,1024,1280,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/activate');await wait('!!document.querySelector(".ba-pricing")');
   check('pricing proposal exact monthly prices and capacities '+mode+' '+width,await evaluate('(()=>{const x=document.querySelector(".ba-pricing").textContent;return ["3,500","6,999","9,999","Up to 10 users","Up to 25 users","Up to 50 users","Custom pricing","Annual billing is unavailable"].every(v=>x.includes(v))&&!x.includes("including owner");})()'));
   check('disabled billing offers no fake checkout or unsupported agents '+mode+' '+width,await evaluate('!document.querySelector("[data-ba-checkout]") && document.querySelector("#ai-agents").textContent.includes("Coming Soon") && document.querySelector("#ai-agents").textContent.includes("TalkinLabs") && document.documentElement.scrollWidth<=innerWidth+2'));
   if(width===390||width===1440)await writeFile(resolve(output,'solar-os-pricing-'+mode+'-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
   await navigate('/distributor/marketplace-leads');await wait('!!document.querySelector(".ba-leads")');
   check('free Leads listing has truthful publication and contact path '+mode+' '+width,await evaluate('document.querySelector(".ba-leads").textContent.includes("Not published") && !![...document.querySelectorAll(".ba-leads a")].find(a=>a.hash==="#/distributor/public-profile") && ![...document.querySelectorAll(".ba-leads a")].find(a=>a.hash.startsWith("#/storefront")) && document.documentElement.scrollWidth<=innerWidth+2'));
   if(width===390||width===1440)await writeFile(resolve(output,'solar-os-leads-'+mode+'-'+width+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
   await navigate('/distributor/orders');await wait('!!document.querySelector("main .activation-preview")');
   check('locked operational route offers activation without claiming grant '+mode+' '+width,await evaluate('!![...document.querySelectorAll("main a")].find(a=>a.hash==="#/distributor/subscription") && !document.querySelector("[data-operation-form]")'));
  }
 }

 for(const mode of ['day4','day5','day7']){
  growthFixture='trial-'+mode;await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');
  for(const [width,height] of [[390,844],[1440,900]]){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<768});await navigate('/distributor/dashboard');await wait('!!document.querySelector(".boss-dashboard:not(.boss-setup)")');
   check('trial top reminder '+mode+' '+width,await evaluate('!!document.querySelector(".boss-trial-reminder") === '+(mode!=='day4')));
   check('trial dashboard reminder readable without horizontal overflow '+mode+' '+width,await evaluate('document.documentElement.scrollWidth<=innerWidth+2 && '+(width===1440?'document.documentElement.scrollHeight<=innerHeight+2':'true')));
   if(mode!=='day4')check('reminder claims no scheduled charge '+mode+' '+width,await evaluate('document.querySelector(".boss-welcome [role=status]").textContent.includes("No automatic charge is scheduled")'));
   await navigate('/distributor/activate');await wait('!!document.querySelector(".ba-free-trial")');
   check('running trial does not offer another trial or payment checkout '+mode+' '+width,await evaluate('!document.querySelector("[data-ba-trial]")&&!document.querySelector("[data-ba-checkout]")'));
  }
 }
 growthFixture='trial-locked';await evaluate('(async()=>{await Account.refresh();await Account.refresh();})()');await navigate('/distributor/activate');await wait('!!document.querySelector(".ba-checkout")');
 check('new company setup cannot start a trial or unconfigured checkout',await evaluate('!document.querySelector("[data-ba-trial],[data-ba-checkout]") && document.querySelector(".ba-checkout").textContent.includes("No trial or automatic charge starts during company setup")'));

 }
  growthFixture=null;await send('Fetch.disable');
 // Page-level CDP network emulation does not disable the worker's own network target.
 // Stop this isolated test server as well, so the worker observes a real connection failure.
 server.closeAllConnections();await new Promise(r=>server.close(r));
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await send('Page.navigate',{url:base+'/offline-probe'});await wait(`document.body && /offline|connection/i.test(document.body.textContent)`);check('real offline navigation serves useful public fallback',await evaluate(`/offline|connection/i.test(document.body.textContent) && !document.querySelector('#account-login')`));
 check('no uncaught browser JavaScript exceptions',errors.length===0,errors.join('\n'));
}catch(error){check('browser scenario completed',false,error.message);try{process.stdout.write(JSON.stringify({fixtureFailure:await inspectFailure(),uncaught:errors})+'\n');}catch{}}
finally{await writeFile(resolve(output,'results.json'),JSON.stringify({checks,uncaughtExceptions:errors,scope:'No-database runtime; explicit fictional demos and read-only PRO/expired response fixtures, forms, static assets, service worker. Database authorization is verified separately by PostgreSQL integration tests.'},null,2));await writeFile(resolve(output,'diagnostics.log'),diagnostics.join('\n'));ws?.close();browser.kill();server.closeAllConnections();await new Promise(r=>server.close(r));await pool.end();}
process.stdout.write(`Browser results: ${checks.filter(x=>x.passed).length} passed, ${checks.filter(x=>!x.passed).length} failed.\n`);process.exitCode=checks.some(x=>!x.passed)?1:0;
