import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {companyDirectionsUrl} from '../client/lib/company-directions.js';

test('company directions request driving navigation from the current device location to the published pin',()=>{
 const url=new URL(companyDirectionsUrl({public_latitude:0,public_longitude:-12.345678}));
 assert.equal(url.origin+url.pathname,'https://www.google.com/maps/dir/');
 assert.equal(url.searchParams.get('api'),'1');
 assert.equal(url.searchParams.get('destination'),'0,-12.345678');
 assert.equal(url.searchParams.get('travelmode'),'driving');
 assert.equal(url.searchParams.get('dir_action'),'navigate');
 assert.equal(url.searchParams.has('origin'),false);
});

test('a city match, service area or invalid pin cannot become a directions destination',()=>{
 const cityMatch={city:'Kochi',service_areas:['Ernakulam'],matchType:'city',distanceKm:0};
 for(const pair of [[undefined,undefined],[null,null],[9.92,null],['',76.25],[91,76.25],[9.92,-181]]) {
  assert.equal(companyDirectionsUrl({...cityMatch,public_latitude:pair[0],public_longitude:pair[1]}),null);
 }
});

test('partial directory results are identified as declarations requiring quotation eligibility review',()=>{
 const vendor={id:'6c701eb4-2163-4dab-8415-5de02a2f3115',name:'[TEST] Named locality company',city:'Kannur',description:'Published profile',service_areas:['[TEST] Harbour'],offered_categories:[]};
 const data={items:[vendor],total:1,page:1,pageSize:20,categories:[],locationMatch:'declared_only'};
 const context={window:{addEventListener(){}},document:{addEventListener(){}},location:{hash:'#/vendors?state=Kerala'},URLSearchParams,escapeHTML:s=>String(s),icon:()=>'',link:(href,label)=>`<a href="#${href}">${label}</a>`,heading:(a,b,c)=>`<h1>${b}</h1><p>${c}</p>`,status:s=>s,Organization:{logo:()=>''},Account:{field:()=>'',resource:(key,url,draw)=>draw(data)}};
 vm.runInNewContext(readFileSync(new URL('../shared/india-geography.js',import.meta.url),'utf8'),context);
 vm.runInNewContext(readFileSync(new URL('../client/features/marketplace/marketplace.js',import.meta.url),'utf8'),context);
 const html=context.window.Marketplace.page('/vendors');
 assert.match(html,/Named locality company/);
 assert.match(html,/declare coverage in the searched area/);
 assert.match(html,/eligibility for your installation is checked/);
 assert.doesNotMatch(html,/eligible compan(?:y|ies)/i);
});
