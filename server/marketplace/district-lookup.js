import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {polygonContains} from './point-in-polygon.js';

const dataset = new URL('./data/india-district-boundaries.geojson.gz',import.meta.url);
let boundaries;

export function districtAt(latitude,longitude) {
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)) return null;
  boundaries ??= JSON.parse(gunzipSync(readFileSync(dataset))).features;
  let area = null;
  for(const {bbox,geometry,properties} of boundaries) {
    const [west,south,east,north] = bbox;
    if(longitude<west || longitude>east || latitude<south || latitude>north) continue;
    const contained = geometry.coordinates.some(rings=>polygonContains(longitude,latitude,rings));
    if(!contained) continue;
    if(!area) area = {state:properties.state,district:properties.district};
    // In an overlap, only return the level on which the source polygons agree.
    else if(area.state!==properties.state) return {state:'',district:''};
    else if(area.district!==properties.district) area.district='';
  }
  return area;
}
