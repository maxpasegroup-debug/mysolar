import {districtAt} from '../marketplace/district-lookup.js';
import {deliveryPinAt} from '../marketplace/delivery-pin-lookup.js';
import {badInput} from '../errors.js';

function part(value) {
  if (typeof value!=='string' || value.length>100 || /[<>\u0000-\u001f\u007f]/u.test(value)) return '';
  return value.trim().replace(/\s+/gu,' ');
}

async function streetAt(latitude,longitude,pin) {
  const endpoint=process.env.SETUP_PHOTON_URL || 'https://photon.komoot.io/reverse';
  if (endpoint==='off') return null;
  const url=new URL(endpoint);
  if (url.protocol!=='https:' || url.username || url.password) return null;
  // Send only rounded coordinates. Never forward account, draft or session details.
  url.search=new URLSearchParams({lat:latitude.toFixed(4),lon:longitude.toFixed(4),lang:'en',radius:'0.1',limit:'5'});
  const response=await fetch(url,{
    headers:{'User-Agent':'MY-SOLAR/0.2 (business address lookup)'},redirect:'error',signal:AbortSignal.timeout(4000)
  });
  if (!response.ok) return null;
  const {features}=await response.json();
  const places=[];
  for (const feature of features) {
    const p=feature?.properties;
    if (p?.countrycode!=='IN') continue;
    const postcode=/^[1-9]\d{5}$/.test(p.postcode) ? String(p.postcode) : '';
    // A nearby shop's name and house number do not identify these premises.
    const street=part(p.street) || (p.type==='street' ? part(p.name) : '');
    places.push({street,locality:part(p.locality)||part(p.district),city:part(p.city),postcode});
  }
  // Adjacent premises can have a different postal code. Prefer a matching street,
  // but keep a nearby street suggestion when the local PIN boundary disagrees.
  const matches=place=>!pin || !place.postcode || place.postcode===pin;
  return places.find(place=>place.street && place.city && matches(place)) ||
    places.find(place=>place.street && matches(place)) || places.find(place=>place.street) ||
    places.find(place=>place.city || place.locality) || places[0];
}

export async function setupAddressAt({latitude,longitude}) {
  if (!Number.isFinite(latitude) || Math.abs(latitude)>90 ||
      !Number.isFinite(longitude) || Math.abs(longitude)>180) throw badInput('Check your location and try again.');
  const region=districtAt(latitude,longitude);
  const pin=await deliveryPinAt(latitude,longitude);
  if (!region && !pin) return null;
  // Photon district is often a neighbourhood or taluk. Use our Indian administrative boundaries.
  const state=region?.state || '', district=region?.district || '';
  const place=await streetAt(latitude,longitude,pin).catch(()=>null);
  // A nearby town centre can be across a river or a city boundary. Leave missing details editable.
  const parts=[place?.street,place?.locality,place?.city].filter(Boolean);
  const address=parts.filter((value,i)=>parts.indexOf(value)===i).join(', ').slice(0,300);
  return {address,state,district,pin:pin || place?.postcode || '',hasStreetAndCity:Boolean(place?.street && place?.city)};
}
