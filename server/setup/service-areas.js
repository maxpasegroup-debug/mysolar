import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {matchingCities} from '../marketplace/city-distance.js';
import {districtAt} from '../marketplace/district-lookup.js';
import {badInput} from '../errors.js';
import {body,text} from '../validation.js';
import {listingAreasMaxLength} from '../../shared/listing-areas.js';

const scale=100000;
const earth=6371000; // metres, same sphere as Leaflet's circle
const radians=Math.PI/180;
const pageSize=6;
let index;
function directory(){
  if(index)return index;
  const file=new URL('../marketplace/data/india-service-areas.sqlite',import.meta.url);
  const db=new DatabaseSync(fileURLToPath(file),{readOnly:true});
  index={
    pin:db.prepare('SELECT pin AS name,lat/1e5 AS lat,lon/1e5 AS lon FROM pins WHERE pin=?'),
    prefix:db.prepare('SELECT name,lat/1e5 AS lat,lon/1e5 AS lon FROM places WHERE name>=? AND name<? ORDER BY name LIMIT 12'),
    // Index the bounding box first. Compare the haversine before rounding or
    // paging, and keep the nearest point for each distinct listing name.
    nearby:db.prepare(`
      WITH distances AS (
        SELECT name,lat,lon,
          pow(sin((lat/1e5-$lat)*$rad/2),2) +
          $cosLat*cos(lat/1e5*$rad)*pow(sin((lon/1e5-$lon)*$rad/2),2) AS d
        FROM places WHERE lat BETWEEN $south AND $north AND lon BETWEEN $west AND $east
      ), nearest AS (
        SELECT name,lat,lon,min(d) AS distance FROM distances WHERE d<=$max GROUP BY name
      )
      SELECT name,lat/1e5 AS lat,lon/1e5 AS lon,distance,count(*) OVER() AS total
      FROM nearest ORDER BY distance,name LIMIT $limit OFFSET $offset`)
  };
  return index;
}

function centres(query){
  const db=directory();
  const matches=[];
  if(/^\d+$/.test(query)){
    if(!/^[1-9]\d{5}$/.test(query))throw badInput('Enter a six-digit Indian PIN.');
    const place=db.pin.get(query);
    if(place)matches.push({...place,exact:true});
  }else{
    for(const place of [...matchingCities(query),...db.prefix.all(query,query+'\uffff')]){
      if(matches.some(p=>p.lat===place.lat&&p.lon===place.lon))continue;
      const exact=place.exact||place.name.toLowerCase()===query.toLowerCase();
      matches.push({...place,exact});
    }
    matches.sort((a,b)=>Number(b.exact)-Number(a.exact));
  }
  const options=[];
  for(const place of matches){
    const {lat,lon,name}=place;
    const {district,state}=districtAt(lat,lon)||{};
    // The city and its main post office often share the same label.
    if(options.some(p=>p.name===name&&p.district===district&&p.state===state))continue;
    options.push({name,lat,lon,district,state});
    if(options.length===8)break;
  }
  return {matches:options};
}

export function serviceAreas(input){
  if(input?.query!==undefined){
    body(input,['query']);
    return centres(text(input.query,'city or PIN',100,2));
  }
  const {lat,lon,radius,page}=body(input,['lat','lon','radius','page']);
  if(!Number.isFinite(lat)||lat<6||lat>38||!Number.isFinite(lon)||lon<68||lon>98)
    throw badInput('Choose a centre in India.');
  if(!Number.isSafeInteger(radius)||radius<1||radius>Math.ceil(Math.PI*earth))
    throw badInput('Enter a positive radius in whole metres.');
  if(!Number.isSafeInteger(page)||page<1||page>1000000)throw badInput('Choose a valid page.');
  const angle=Math.min(Math.PI,radius/earth);
  const cosLat=Math.cos(lat*radians);
  const dy=angle/radians;
  const dx=lat+dy>=90?180:Math.asin(Math.sin(angle)/cosLat)/radians;
  // Include the selectable names on the first page. Even a country-wide
  // search only has to return the names that could fit a single draft.
  const rows=directory().nearby.iterate({
    lat,lon,cosLat,rad:radians,max:Math.sin(angle/2)**2,
    south:Math.floor((lat-dy)*scale),north:Math.ceil((lat+dy)*scale),
    west:Math.floor((lon-dx)*scale),east:Math.ceil((lon+dx)*scale),
    limit:page===1?Math.ceil(listingAreasMaxLength/2):pageSize,offset:(page-1)*pageSize
  });
  const items=[],names=[];
  let total=0,length=0;
  for(const row of rows){
    total=row.total;
    if(items.length<pageSize)items.push({
      name:row.name,lat:row.lat,lon:row.lon,metres:Math.round(2*earth*Math.asin(Math.sqrt(row.distance)))
    });
    if(page===1){
      length+=row.name.length+(names.length?1:0);
      if(length>listingAreasMaxLength)break;
      names.push(row.name);
    }
  }
  return {page,pageSize,total,items,...(page===1?{names}:{})};
}
