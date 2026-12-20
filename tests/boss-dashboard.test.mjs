import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {unitEnvironment} from './helpers/env.mjs';
unitEnvironment();
const {bossSummary,salesPeriods}=await import('../server/operations/boss-summary.js');
const {quoteList}=await import('../server/purchase/service.js');
const {activeQuotationSql}=await import('../server/purchase/active.js');
const company='10000000-0000-4000-8000-000000000001',user='20000000-0000-4000-8000-000000000001';

test('sales periods use India date, calendar boundaries and leap years',()=>{
 assert.deepEqual(salesPeriods(new Date('2024-02-29T19:00:00Z')),{current:{from:'2024-03-01',to:'2024-03-01'},previous:{from:'2024-02-01',to:'2024-02-29'}});
 assert.deepEqual(salesPeriods(new Date('2026-01-03T00:00:00Z')).previous,{from:'2025-12-01',to:'2025-12-31'});
});
test('no permissions means no database queries or financial/employee disclosure',async()=>{
 const db={query(){assert.fail('Unauthorized query');}};
 assert.deepEqual(await bossSummary(db,{companyId:company,userId:user,permissions:[]}),{sales:null,activeQuotations:null,team:null});
});
test('only an authorised owner receives the scoped workspace blueprint',async()=>{
 const calls=[],db={query:async(sql,args)=>{calls.push({sql,args});return {rows:[{products:['inverters'],team:[{role:'telecaller',count:2}],emergencyContact:'private'}]};}};
 const data=await bossSummary(db,{companyId:company,role:'owner',permissions:['company.setup.read']});assert.equal(calls.length,1);assert.deepEqual(calls[0].args,[company]);assert.deepEqual(data.workspacePlan,{products:['inverters'],team:[{role:'telecaller',count:2}]});assert.ok(!JSON.stringify(data).includes('private'));
 calls.length=0;const staff=await bossSummary(db,{companyId:company,role:'sales',permissions:['company.setup.read']});assert.equal(calls.length,0);assert.ok(!Object.hasOwn(staff,'workspacePlan'));
});
test('sales reuses the authorized report calculation and never fabricates a missing total',async()=>{
 const calls=[],ctx={companyId:company,userId:user,permissions:['orders.read']},db={query(){assert.fail('Unexpected direct query');}};
 const data=await bossSummary(db,ctx,{now:new Date('2026-10-28T00:00:00Z'),report:async(actual,auth,q)=>{assert.equal(actual,db);assert.equal(auth,ctx);calls.push(q);return {summary:[{label:'Agreed order value incl. recorded tax - not cash received',format:'money',value:'12000'}]};}});
 assert.equal(data.sales.current,'12000');assert.equal(calls.length,2);assert.equal(calls[0].to,'2026-10-28');assert.equal(calls[1].to,'2026-09-30');
 await assert.rejects(bossSummary(db,ctx,{report:async()=>({summary:[]})}),/BOSS_SALES_METRIC_UNAVAILABLE/);
});
test('quote/team queries are read-only and bind the current company; no row records returned',async()=>{
 const queries=[],ctx={companyId:company,userId:user,permissions:['quotations.read','members.read','tasks.manage','tasks.own']};
 const db={async query(sql,args){queries.push({sql,args});assert.match(sql,/^SELECT /);assert.deepEqual(args,[company]);return {rows:[{count:3,private:'Never copied'}]};}};
 const data=await bossSummary(db,ctx);assert.equal(data.activeQuotations,3);assert.deepEqual(data.team,{activeEmployees:3,overdueTasks:3});assert.equal(queries.length,3);
 const quote=queries[0].sql;assert.match(quote,/count\(DISTINCT q.quotation_id\)/);assert.match(quote,/valid_until>=/);assert.match(quote,/NOT EXISTS/);assert.match(quote,/o.company_id=q.company_id/);assert.match(quote,/o.status<>'cancelled'/);
 assert.match(queries[1].sql,/u.status='active'/);assert.match(queries[2].sql,/r.company_id=\$1/);assert.match(queries[2].sql,/due_date</);assert.equal(JSON.stringify(data).includes('Never copied'),false);
});

test('company active list uses exactly the KPI predicate and retains company binding',async()=>{
 const queries=[],db={async query(sql,args){queries.push({sql,args});return {rows:sql.includes('AS total')?[{total:0}]:[]};}},ctx={companyId:company,userId:user,permissions:['quotations.read']};
 await quoteList(db,{page:1,active:true},{ctx});assert.equal(queries.length,2);
 for(const query of queries){assert.ok(query.sql.includes(activeQuotationSql));assert.equal(query.args[0],company);assert.match(query.sql,/q.company_id=\$1/);}
 assert.match(activeQuotationSql,/ce.status IN \('cancelled','closed'\)/);assert.match(activeQuotationSql,/newer.version>q.version/);
 queries.length=0;await quoteList(db,{page:1,active:true},{user:{id:user}});
 for(const query of queries){assert.equal(query.sql.includes(activeQuotationSql),false);assert.equal(query.args[0],user);assert.match(query.sql,/e.customer_id=\$1/);}
});

function ui(permissions=[]){
 const allowed=new Set(permissions),account={activeCompany:{id:company,name:'Company <unsafe>',role:'owner',lifecycle:'active'},session:{companies:[],permissions},isDemo:()=>false,navAllowed:url=>!url.includes('accounts')||allowed.has('finance.read'),person:()=>({name:'Owner <unsafe>',role:'Owner'}),feedback:()=>''};
 const ctx={window:{},Account:account,Workspace:{navigationMarkup:()=>''},Intl,Date,BigInt,document:{addEventListener(){}},escapeHTML:x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),t:x=>x,icon:x=>`<svg data-icon="${x}"></svg>`,I18n:{money:x=>'INR '+x},button:()=>'',link:(url,label,css='')=>`<a class="${css}" href="#${url}">${label}</a>`};
 ctx.location={hash:'#/distributor/dashboard'};
 ctx.URLSearchParams=URLSearchParams;
 vm.runInNewContext(readFileSync(new URL('../client/features/business/boss-dashboard.js',import.meta.url),'utf8'),ctx);return {boss:ctx.window.BossDashboard,account,location:ctx.location};
}
test('owner Home opens chat while company selection, setup and overview keep their destinations',()=>{
 const {boss,account,location}=ui();
 assert.equal(boss.assistantPage('/distributor/dashboard'),true);
 assert.equal(boss.assistantPage('/distributor/customers'),false);
 for(const query of ['companies=1','setup=1','view=business','access=read-only']){
  location.hash='#/distributor/dashboard?'+query;
  assert.equal(boss.assistantPage('/distributor/dashboard'),false,query);
 }
 location.hash='#/distributor/dashboard';
 account.activeCompany.role='sales';
 assert.equal(boss.assistantPage('/distributor/dashboard'),false);
 assert.equal(boss.assistantPage('/distributor/vceo'),false);
 account.activeCompany=null;
 account.businessAccount=true;
 account.session.companies=[{role:'owner'}];
 assert.equal(boss.assistantPage('/distributor/dashboard'),false);
 assert.equal(boss.assistantPage('/distributor/vceo'),true);
 account.session.companies=[];
 assert.equal(boss.assistantPage('/distributor/dashboard'),true);
 account.isDemo=()=>true;
 assert.equal(boss.assistantPage('/distributor/dashboard'),false);
});
test('owner view preserves role boundary and uses real values with honest unavailable states',()=>{
 const {boss,account}=ui(['customers.manage','quotations.manage','members.read']);assert.equal(boss.enabled(),true);
 const html=boss.page({cards:[],priorities:[],outstanding:null,boss:{sales:null,activeQuotations:0,team:{activeEmployees:0,overdueTasks:null}}});
 assert.match(html,/Unavailable/);assert.match(html,/Business overview/);assert.match(html,/Ask Ummukulsu/);assert.doesNotMatch(html,/Attendance and leave tracking|Coming soon|Not connected/i);assert.doesNotMatch(html,/href="#\/distributor\/new\?kind=invoices"/);assert.doesNotMatch(html,/href="#\/distributor\/accounts"/);
 assert.match(html,/href="#\/distributor\/quotation\/new"/);assert.doesNotMatch(html,/4,86,000|1,24,500/);
 assert.match(html,/href="#\/distributor\/sales-booster"/);assert.match(html,/Sales Booster/);assert.doesNotMatch(html,/channels are connected|automatically generates leads/i);
 account.activeCompany.role='sales';assert.equal(boss.enabled(),false);account.activeCompany.role='owner';account.activeCompany.lifecycle='draft';assert.equal(boss.enabled(),true);
});
test('Sales Booster discovery stays role-gated and makes no integration claim',()=>{
 const {boss,account}=ui(['customers.manage']);account.navAllowed=url=>url!=='/distributor/sales-booster';const html=boss.page({cards:[],priorities:[],outstanding:null,boss:{sales:null,activeQuotations:0,team:null}});assert.doesNotMatch(html,/href="#\/distributor\/sales-booster"/);
 account.navAllowed=url=>url==='/distributor/sales-booster';const visible=boss.page({cards:[],priorities:[],outstanding:null,boss:{sales:null,activeQuotations:0,team:null}});assert.match(visible,/href="#\/distributor\/sales-booster"/);assert.doesNotMatch(visible,/connected to Facebook|connected to WhatsApp/i);
});
test('all inactive owner states use the Boss design without pretending activation or fetching operational totals',()=>{
 const {boss,account}=ui([]);
 for(const [lifecycle,label] of [['draft','Setup not started'],['onboarding','Setup in progress'],['pending_review','Awaiting activation review'],['suspended','Company suspended']]){
  account.activeCompany.lifecycle=lifecycle;assert.equal(boss.enabled(),true);
  const html=boss.setupPage({company:{name:'Company <unsafe>',lifecycle,storefront_published:false},onboarding:{profile_saved_at:'2026-10-28'}});
  assert.match(html,/boss-setup/);assert.ok(html.includes(label));assert.match(html,/1 \/ 3/);assert.match(html,/Unpublished/);assert.match(html,/Company &lt;unsafe>/);
  assert.doesNotMatch(html,/Confirmed orders this month|Payments to Collect|Company active|kind=orders|kind=invoices/);
  if(['pending_review','suspended'].includes(lifecycle)){assert.match(html,/View review status/);assert.doesNotMatch(html,/href="#\/distributor\/setup\?step=profile"/);}
 }
});
test('chart displays exact server totals, period boundaries and a text equivalent',()=>{
 const {boss}=ui(['orders.read','finance.read']);const html=boss.page({cards:[],priorities:[],outstanding:'5000',boss:{sales:{current:'15000',previous:'10000',periods:{current:{from:'2026-10-01',to:'2026-10-28'}}},activeQuotations:2}});
 assert.match(html,/<figure[^>]+data-owner-sales-chart[^>]+aria-label="Confirmed order value"/);assert.match(html,/data-paise="15000"/);assert.match(html,/<dd>INR 15000<\/dd>/);assert.match(html,/Previous full month/);assert.match(html,/no growth percentage implied/);assert.match(html,/2026-10-01/);assert.doesNotMatch(html,/height:150%/);
});
test('dashboard separates planned positions from actual employee counts',()=>{
 const {boss}=ui(['members.read']);const plan={products:['inverters','solar_panels'],team:[{role:'telecaller',count:6}]};
 const html=boss.page({cards:[],priorities:[],boss:{team:{activeEmployees:0,overdueTasks:null},workspacePlan:plan}});
 assert.match(html,/2 product \/ service choices/);assert.match(html,/6 planned positions/);assert.match(html,/Planned positions are not active employees/);assert.match(html,/<strong>0<\/strong><span>Active employees/);
});

test('owner alerts open the matching lists and retain all priority categories', () => {
 const {boss}=ui(['finance.read','tasks.own','inventory.read']);
 const html=boss.page({
  cards:[{kind:'inventory',value:1},{kind:'invoices',label:'Overdue invoices',value:2}],
  priorities:['leads','funding','tasks','projects','service'].map(kind=>({kind,title:kind,items:[{label:'<Private record>'}]})),
  outstanding:'1500',boss:{team:{activeEmployees:2,overdueTasks:1}}
 });
 for(const target of ['accounts?view=outstanding','accounts?view=overdue','inventory?view=low','tasks?view=overdue','crm?view=attention','funding?view=attention','tasks?view=attention','projects?view=attention','service?view=attention']){
  assert.ok(html.includes('href="#/distributor/'+target+'"'),target);
 }
 assert.ok(html.includes('&lt;Private record>'));
});
