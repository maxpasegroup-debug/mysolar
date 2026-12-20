import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {companyLocation} from '../server/setup/location.js';
import {setupAddressAt} from '../server/setup/address-lookup.js';

test('setup resolves the street and city separately from Indian district and PIN boundaries',async t=>{
 const point={latitude:9.966713,longitude:76.242512};
 let lookup;
 t.mock.method(globalThis,'fetch',async url=>{
  lookup=url;
  return Response.json({features:[
   {properties:{countrycode:'IN',postcode:'600001',street:'Wrong PIN Road'}},
   {properties:{countrycode:'IN',name:'Unrelated shop',housenumber:'55',district:'Fort Kochi',city:'Kochi'}},
   {properties:{countrycode:'IN',type:'street',name:'Princess Street',locality:'Fort Kochi',city:'Kochi'}}
  ]});
 });
 assert.deepEqual(await setupAddressAt(point),{
  address:'Princess Street, Fort Kochi, Kochi',state:'Kerala',district:'Ernakulam',pin:'682001',hasStreetAndCity:true
 });
 assert.equal(lookup.searchParams.get('lat'),'9.9667');
 assert.equal(lookup.searchParams.get('lon'),'76.2425');
});

test('setup keeps a nearby street and uses the local postal boundary when postcodes disagree',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({features:[{properties:{
  countrycode:'IN',street:'Wayanad Road',city:'Kozhikode',postcode:'673032'
 }}]}));
 assert.deepEqual(await setupAddressAt({latitude:11.2588,longitude:75.7804}),{
  address:'Wayanad Road, Kozhikode',state:'Kerala',district:'Kozhikode',pin:'673001',hasStreetAndCity:true
 });
});

test('setup keeps local fields when street lookup fails and skips unsupported locations',async t=>{
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
 assert.equal(await setupAddressAt({latitude:51.507,longitude:-0.128}),null);
 await assert.rejects(setupAddressAt({latitude:'9.9667',longitude:76.2425}),{status:400});
 assert.equal(fetch.mock.callCount(),0);
 assert.deepEqual(await setupAddressAt({latitude:9.9667,longitude:76.2425}),{
  address:'',state:'Kerala',district:'Ernakulam',pin:'682001',hasStreetAndCity:false
 });
});

test('India directory contains all states/UTs, Kerala districts and unique labels',()=>{
 assert.equal(Object.keys(globalThis.IndiaGeography).length,36);
 assert.equal(globalThis.IndiaGeography.Kerala.length,14);
 assert.ok(globalThis.IndiaGeography.Kerala.includes('Kozhikode'));
 for(const districts of Object.values(globalThis.IndiaGeography)){assert.ok(districts.length);assert.equal(new Set(districts).size,districts.length);}
});
test('server validates country/state, supports new districts and legacy forms',()=>{
 assert.deepEqual(companyLocation({countryCode:'IN',state:'Kerala',district:'Kozhikode'}),{state:'Kerala',district:'Kozhikode'});
 assert.equal(companyLocation({city:'Kochi'}),null);
 for(const input of [{countryCode:'US',state:'Kerala',district:'Kozhikode'},{countryCode:'IN',state:'Unknown',district:'Kozhikode'},{countryCode:'IN',state:'Kerala',district:''},{countryCode:'IN',state:'Kerala',district:'<script>'}])assert.throws(()=>companyLocation(input));
 assert.equal(companyLocation({countryCode:'IN',state:'Kerala',district:'Newly named district'}).district,'Newly named district');
});
test('form uses required dependent controls, restores values and escapes legacy text',()=>{
 const listeners={},ctx={IndiaGeography:globalThis.IndiaGeography,t:value=>value,escapeHTML:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),window:{},document:{addEventListener:(event,fn)=>listeners[event]=fn}};
 vm.runInNewContext(readFileSync(new URL('../client/features/business/company-location.js',import.meta.url),'utf8'),ctx);
 const ui=ctx.window.CompanyLocation;
 assert.match(ui.fields(),/value="IN" selected/);assert.match(ui.fields(),/name="district" required disabled/);
 const saved=ui.fields({state:'kerala',district:'KOZHIKODE'});
 assert.match(saved,/value="Kerala" selected/);assert.match(saved,/value="Kozhikode" selected/);
 assert.match(ui.fields({state:'Kerala',district:'<Renamed>'}),/value="&lt;Renamed>"/);
 let content='';const host={querySelector:()=>({set innerHTML(value){content=value;}})};
 listeners.change({target:{name:'state',value:'Tamil Nadu',closest:selector=>selector==='[data-company-location]'?host:null}});
 assert.match(content,/Chennai/);assert.doesNotMatch(content,/Kozhikode/);assert.doesNotMatch(content,/selected/);
 const values=ui.values({querySelector:()=>true,elements:{countryCode:{value:'IN'},state:{value:'Kerala'},district:{value:'__other__'},districtOther:{value:' New district '}}});
 assert.equal(values.district,'New district');
 const enquiry=ui.enquiryFields();
 assert.equal((enquiry.match(/role="combobox"/g)||[]).length,2);
 assert.doesNotMatch(enquiry,/data-location-search|<select|Search state|Search district/);
 assert.match(enquiry,/id="solar-choice-1"[^>]*disabled/);
 const searches=enquiry.match(/<input[^>]+role="combobox"[^>]*>/g);
 assert.equal(searches.length,2);
 for(const input of searches){assert.match(input,/type="search" inputmode="search"/);assert.match(input,/autocomplete="off"/);assert.match(input,/aria-haspopup="listbox"/);assert.doesNotMatch(input,/name=|address-level|id="[^"]*(?:state|district)/);}
 assert.match(ui.enquiryFields({state:'Kerala',district:'Kozhikode'}),/name="district" value="Kozhikode"/);
});
