import test from 'node:test';
import assert from 'node:assert/strict';
import {serviceAreas} from '../server/setup/service-areas.js';
import {searchServiceAreas} from '../server/setup/service-area-worker.js';
import {formatAreas,listingAreasMaxLength,nearbySelection} from '../shared/listing-areas.js';

test('service area search resolves Indian cities, aliases, prefixes and PIN centres',()=>{
  const first=query=>serviceAreas({query}).matches[0];
  assert.equal(first('Calicut').name,'Kozhikode');
  assert.equal(first('bangalore').name,'Bengaluru');
  assert.ok(serviceAreas({query:'Kozhi'}).matches.some(item=>item.name==='Kozhikode'));
  assert.equal(first('673001').district,'Kozhikode');
  assert.equal(first('682001').district,'Ernakulam');
  const options=serviceAreas({query:'Kochi'}).matches;
  assert.equal(options.filter(place=>place.name==='Kochi'&&place.district==='Ernakulam').length,1);
  assert.ok(options.some(place=>place.name==='Kochi'&&place.state==='Maharashtra'));
  assert.deepEqual(serviceAreas({query:'999999'}).matches,[]);
});

test('concurrent area lookups keep their own results and validation errors',async()=>{
  const [city,invalid,pin]=await Promise.allSettled([
    searchServiceAreas({query:'Calicut'}),
    searchServiceAreas({query:'00000'}),
    searchServiceAreas({query:'682001'})
  ]);
  assert.equal(city.value.matches[0].name,'Kozhikode');
  assert.equal(invalid.reason.status,400);
  assert.equal(pin.value.matches[0].district,'Ernakulam');
});

test('the circle uses metres, excludes out-of-range points and pages all distinct localities in order',()=>{
  const {lat,lon}=serviceAreas({query:'Kozhikode'}).matches[0];
  const page=(radius,page=1)=>serviceAreas({lat,lon,radius,page});
  assert.deepEqual(page(370).items.map(item=>item.name),['Kozhikode']);
  assert.deepEqual(page(372).items.map(item=>item.name),['Kozhikode','Calicut']);
  const {total,pageSize}=page(5000);
  assert.ok(total>pageSize);
  const all=Array.from({length:Math.ceil(total/pageSize)},(_,i)=>page(5000,i+1).items).flat();
  assert.deepEqual(page(5000).names,all.map(item=>item.name));
  assert.equal(page(5000,2).names,undefined);
  assert.equal(all.length,total);
  assert.equal(new Set(all.map(item=>item.name.toLowerCase())).size,total);
  for(const [i,item] of all.entries()){
    assert.ok(item.metres<=5000 && (!i||item.metres>=all[i-1].metres));
    const rad=Math.PI/180;
    const d=Math.sin((item.lat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(item.lat*rad)*Math.sin((item.lon-lon)*rad/2)**2;
    assert.equal(item.metres,Math.round(12742000*Math.asin(Math.sqrt(d))));
  }
});

test('select all includes every page, retains manual areas and bounds very large searches',()=>{
  const {lat,lon}=serviceAreas({query:'682001'}).matches[0];
  const {names,total}=serviceAreas({lat,lon,radius:12000,page:1});
  assert.ok(total>20);
  assert.equal(names.length,total);
  const existing=['Manual zone','kochi'];
  const added=nearbySelection(existing,names);
  assert.equal(added.length,total-1);
  assert.ok(!added.includes('Kochi'));
  assert.deepEqual(nearbySelection([...existing,...added],names),[]);
  const wide=serviceAreas({lat,lon,radius:50000,page:1});
  assert.ok(wide.names.length<wide.total);
  const nearest=nearbySelection(existing,wide.names);
  assert.ok(formatAreas([...existing,...nearest]).length<=listingAreasMaxLength);
  assert.equal(formatAreas([...existing,...nearest]).split(',').length,existing.length+nearest.length);
});

test('rejects incomplete or malformed map and search requests',()=>{
  const point={lat:11,lon:76,radius:5000,page:1};
  for(const invalid of [{query:'673'},{query:''},{query:'Kochi',...point},{...point,lat:91},{...point,lon:0},
    {...point,page:0},{...point,radius:'5000'},{...point,radius:-5},{...point,radius:1.5}]){
    assert.throws(()=>serviceAreas(invalid),{status:400});
  }
});
