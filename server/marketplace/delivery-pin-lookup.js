import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';
import {polygonContains} from './point-in-polygon.js';

const dataset = new URL('./data/india-delivery-pins.sqlite', import.meta.url);
let candidates;

function prepareLookup() {
  const db = new DatabaseSync(fileURLToPath(dataset), {readOnly: true});
  return db.prepare(`
    SELECT areas.pin, areas.rings FROM bounds JOIN areas ON areas.id = bounds.id
    WHERE bounds.west <= ? AND bounds.east >= ? AND bounds.south <= ? AND bounds.north >= ?
  `);
}

export async function deliveryPinAt(latitude, longitude) {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
  candidates ??= prepareLookup();
  let pin = null;
  for (const area of candidates.all(longitude, longitude, latitude, latitude)) {
    const rings = JSON.parse(inflateSync(area.rings).toString('utf8'));
    if (!polygonContains(longitude, latitude, rings)) continue;
    // Where two published postal areas overlap, let the customer choose their PIN.
    if (pin && pin !== area.pin) return null;
    pin = area.pin;
  }
  return pin;
}
