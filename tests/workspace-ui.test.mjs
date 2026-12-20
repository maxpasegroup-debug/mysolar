import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile(new URL('../client/features/workspace/workspace.js',import.meta.url),'utf8');
function workspace(permissions=[],preset='distributor'){const context={window:{},Account:{isDemo:()=>false,activeCompany:{lifecycle:'active',business_preset:preset},session:{permissions},navAllowed:url=>permissions.includes('company.setup.read')||url==='/distributor/dashboard'},FormData:class{constructor(form){this.form=form;}getAll(){return this.form.types;}},escapeHTML:value=>String(value).replaceAll('<','&lt;'),link:(url,label)=>`<a href="#${url}">${label}</a>`,icon:()=>'',t:x=>x};vm.runInNewContext(source,context);return context.window.Workspace;}
test('business presets retain the existing supported company types',()=>{assert.deepEqual(Object.keys(workspace().presets),['distributor','dealer','installer','both']);});
test('unsaved services follow the business preset without mutating input',()=>{const w=workspace(),data={profile:{business_type:'installer'},business:{services:[],rooftop_available:false},onboarding:{}};const result=w.businessDefaults(data);assert.ok(result.services.includes('rooftop_installation'));assert.equal(result.rooftop_available,true);assert.equal(data.business.services.length,0);});
test('saved business choices are preserved when a preset changes',()=>{const data={profile:{business_type:'installer'},business:{services:['energy_consultation'],rooftop_available:false},onboarding:{business_saved_at:'2026-10-01'}};assert.equal(workspace().businessDefaults(data),data.business);});
test('role navigation excludes all destinations not granted by existing permissions',()=>{const allowed=new Set(['/distributor/tasks','/distributor/projects']);const groups=workspace().navigation(url=>allowed.has(url),'/distributor/tasks');assert.deepEqual(Array.from(groups.flatMap(g=>g.items.map(i=>i[0]))),[...allowed]);assert.equal(groups[0].open,true);});
test('inactive companies retain setup access while operational navigation is hidden',()=>{const groups=workspace().navigation(()=>true,'/distributor/setup',false);const urls=groups.flatMap(g=>g.items.map(i=>i[0]));assert.ok(urls.includes('/distributor/setup'));assert.ok(!urls.includes('/distributor/crm'));assert.ok(!urls.includes('/distributor/accounts'));});
test('pending activation explains independent review without claiming activation',()=>{const result=workspace().activation({company:{lifecycle:'pending_review'},onboarding:{}});assert.match(result,/independent platform review/);assert.match(result,/step=review/);assert.doesNotMatch(result,/workspace is active/);});
test('first quotation guidance uses a real customer enquiry and private draft',()=>{const result=workspace(['quotations.manage']).firstSteps({gettingStarted:{quotations:0}});assert.match(result,/#\/distributor\/leads/);assert.match(result,/customer request is required/);assert.doesNotMatch(result,/Invite your team/);});
test('employee guidance excludes customer and management actions',()=>{const result=workspace(['tasks.own']).firstSteps({gettingStarted:{}});assert.match(result,/Open my tasks/);assert.doesNotMatch(result,/Add your first customer|Invite your team|quotation draft/);});
test('getting started collapses only after real recorded milestones',()=>{const w=workspace(['crm.manage']);assert.match(w.firstSteps({gettingStarted:{leads:0}}),/panel" open/);assert.doesNotMatch(w.firstSteps({gettingStarted:{leads:1}}),/panel" open/);});

test('four explicit presets map to existing marketplace classifications',()=>{const w=workspace();for(const [preset,type] of Object.entries({distributor:'distributor',dealer:'distributor',installer:'installer',both:'both'})){assert.equal(w.selectedPreset({types:[preset]}),preset);assert.equal(w.selectedBusinessType({types:[preset]}),type);}assert.throws(()=>w.selectedPreset({types:[]}));assert.throws(()=>w.selectedPreset({types:['supplier']}));assert.throws(()=>w.selectedPreset({types:['dealer','installer']}));assert.equal((w.presetChoices('dealer').match(/type="radio"/g)||[]).length,4);assert.match(w.presetChoices('dealer'),/value="dealer" required checked/);});

test('navigation keeps the five workspace sections and a single permission-filtered V-CEO destination',()=>{
  const w=workspace(),sections=['Customers','Sales','Stock & purchases','My work','More'];
  const regular=w.navigation(url=>url!=='/distributor/vceo','/distributor/dashboard');
  assert.deepEqual(Array.from(regular,g=>g.title),sections);
  const groups=w.navigation(()=>true,'/distributor/vceo');
  assert.deepEqual(Array.from(groups,g=>g.title),[...sections,'V-CEO']);
  assert.deepEqual(Array.from(groups.at(-1).items,item=>item[0]),['/distributor/vceo']);
  assert.ok(!groups.find(group=>group.title==='More').items.some(([url])=>url==='/sia'));
  assert.equal(groups.at(-1).open,true);
  const urls=groups.flatMap(g=>g.items.map(i=>i[0]));
  assert.equal(new Set(urls).size,urls.length);
});
test('owner sidebar embeds the permitted business groups without duplicate Home or V-CEO links',()=>{
 const options={groupsOnly:true};
 const merged=workspace(['company.setup.read']).navigationMarkup('/distributor/customers',options);
 assert.equal((merged.match(/<details/g)||[]).length,5);
 assert.match(merged,/href="#\/distributor\/customers"/);
 assert.match(merged,/href="#\/distributor\/team"/);
 assert.doesNotMatch(merged,/href="#\/distributor\/(?:dashboard|vceo)"/);
 assert.equal(workspace().navigationMarkup('/distributor/dashboard',options),'');
});
test('facility states use publication and lifecycle facts rather than invented plan dates',()=>{const w=workspace(['company.setup.read']);assert.match(w.facilities({lifecycle:'active',marketplace_status:'pending',storefront_published:false}),/Awaiting marketplace review/);assert.doesNotMatch(w.facilities({lifecycle:'pending_review',marketplace_status:'approved',storefront_published:true}),/>Published</);assert.match(w.facilities({lifecycle:'active',marketplace_status:'approved',storefront_published:true}),/>Published</);assert.doesNotMatch(w.facilities({}),/ELITE|renew|Live|₹/);assert.doesNotMatch(workspace().facilities({}),/Manage public profile|Request a consultation/);});
test('WhatsApp prepares a correctly encoded message without claiming submission',()=>{const markup=workspace().consultation({name:'Company & Sons'});const url=markup.match(/href="([^"]+)"/)[1];assert.equal(new URL(url).pathname,'/918136906653');assert.match(new URL(url).searchParams.get('text'),/Company & Sons/);assert.match(markup,/does not submit or record/);assert.match(markup,/noopener noreferrer/);});
test('entry journey has exactly three stages and truthful current step',()=>{const result=workspace().journey(2);assert.equal((result.match(/<li /g)||[]).length,3);assert.match(result,/aria-current="step"/);assert.match(result,/Your company/);});

test('preset emphasis never removes authorized tools',()=>{const w=workspace();assert.equal(w.preferred('/distributor/inventory','installer'),false);assert.equal(w.preferred('/distributor/projects','dealer'),false);assert.equal(w.preferred('/distributor/projects','both'),true);assert.equal(w.navigation(()=>true,'/distributor/projects').flatMap(g=>g.items).filter(([url])=>url==='/distributor/projects').length,1);});
test('dealer defaults and legacy type fallback are resumable',()=>{const w=workspace();assert.equal(w.currentPreset({profile:{business_type:'distributor',business_preset:'dealer'}}),'dealer');assert.equal(w.currentPreset({profile:{business_type:'installer',business_preset:null}}),'installer');});

test('all six primary destinations remain permission-filtered with no nested catch-all menu',()=>{for(const preset of ['distributor','dealer','installer','both']){const html=workspace(['company.setup.read'],preset).navigationMarkup('/distributor/dashboard');for(const group of ['Home','Customers','Sales','Stock & purchases','My work','More'])assert.match(html,new RegExp(group.replace(/[&]/g,'&')));assert.match(html,/#\/distributor\/projects/);assert.match(html,/#\/distributor\/inventory/);assert.equal((html.match(/href="#\/distributor\/inventory"/g)||[]).length,1);assert.doesNotMatch(html,/Other permitted tools/);assert.doesNotMatch(workspace([],preset).navigationMarkup('/distributor/dashboard'),/#\/distributor\/inventory|#\/distributor\/accounts/);}});
test('mobile shortcuts target real role-permitted business routes and expose More',()=>{const w=workspace(['company.setup.read']);const html=w.mobileNavigation('/distributor/crm');for(const destination of ['/distributor/dashboard','/distributor/customers','/distributor/quotation/new'])assert.ok(html.includes(destination));assert.match(html,/aria-label="Open more business sections"/);assert.match(html,/Customers<\/span><\/a>/);assert.doesNotMatch(html,/customer\/dashboard/);});

test('branded web offer shows the approved setup price and real consultation without checkout',()=>{
 const html=workspace().brandedOffer({name:'Company & Sons'});
 for(const copy of ['35,000','applicable GST','WEB ONLY','Your brand name','Your own domain','A custom landing page'])assert.ok(html.includes(copy),copy);
 assert.equal((html.match(/<article /g)||[]).length,3);
 assert.match(html,/does not transfer ownership/);
 assert.match(html,/does not activate a service or collect payment/);
 assert.doesNotMatch(html,/<form|data-ba-checkout|Pay now/i);
 const draft=new URL(html.match(/href="([^"]+)"/)[1]).searchParams.get('text');
 assert.match(draft,/Company & Sons/);assert.match(draft,/35,000 plus applicable GST/);
 assert.match(html,/does not submit or record a request/);
});
