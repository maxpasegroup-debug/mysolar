import {readFileSync} from 'node:fs';
import {districtAt} from './district-lookup.js';
import '../../shared/india-geography.js';

function nameKey(value) {
  return (value || '').normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1')
    .normalize('NFC').toLowerCase().replace(/[.\s’-]+/gu,' ').trim();
}

const districtKeys = new Set(Object.values(globalThis.IndiaGeography).flat().map(nameKey));
let index;
function cityNames() {
  if (index) return index;
  const entries = new Map();
  const source = readFileSync(new URL('data/india-city-centres.tsv',import.meta.url),'utf8');
  for (const row of source.split('\n')) {
    if (!row || row.startsWith('#')) continue;
    const [name,state,district,lat,lon,aliases=''] = row.split('\t');
    const point = {label:name,name:nameKey(name),state:nameKey(state),district:nameKey(district.replace(/\bdistrict\b/gi,'')),
      lat:Number(lat),lon:Number(lon)};
    for (const key of new Set([point.name,...aliases.split('|').map(nameKey)])) {
      if (!key) continue;
      if (!entries.has(key)) entries.set(key,[]);
      entries.get(key).push(point);
    }
  }
  index = entries;
  return index;
}

export function matchingCities(query) {
  const key=nameKey(query);
  if (!key) return [];
  const entries=cityNames();
  const matches=new Set(entries.get(key));
  for (const [name,points] of entries) {
    if (matches.size>=8) break;
    if (name.startsWith(key)) for (const point of points) matches.add(point);
  }
  return Array.from(matches,point=>({name:point.label,lat:point.lat,lon:point.lon,exact:entries.get(key)?.includes(point)}));
}

function companyCity({city,state,district}) {
  const key = nameKey(city);
  let candidates = cityNames().get(key) || [];
  const stateKey = nameKey(state), districtKey = nameKey(district);
  if (stateKey) candidates = candidates.filter(point=>point.state===stateKey);
  // Older profiles copied the city into the district field at signup. Only a
  // recognized administrative district can disambiguate a published city name.
  if (districtKeys.has(districtKey)) {
    candidates = candidates.filter(point=>{
      if (point.district===districtKey) return true;
      point.boundaryDistrict ??= nameKey(districtAt(point.lat,point.lon)?.district);
      return point.boundaryDistrict===districtKey;
    });
  }
  // Prefer an exact place name over a different place's alias. Repeated names
  // still need a distinguishing state or district before we can rank a company.
  const exact = candidates.filter(point=>point.name===key);
  const matches = exact.length ? exact : candidates;
  return matches.length===1 ? matches[0] : null;
}

export function cityDistanceKm(vendor,latitude,longitude) {
  const point = companyCity(vendor);
  if (!point) return null;
  const rad = Math.PI/180;
  const h = Math.sin((point.lat-latitude)*rad/2)**2 +
    Math.cos(latitude*rad)*Math.cos(point.lat*rad)*Math.sin((point.lon-longitude)*rad/2)**2;
  return 6371.0088*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
