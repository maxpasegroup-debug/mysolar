function insideRing(longitude, latitude, ring) {
  // GeoJSON coordinates are ordered longitude, latitude.
  let inside = false;
  let previous = ring[ring.length - 1];
  for (const vertex of ring) {
    const [x, y] = vertex;
    const [previousX, previousY] = previous;
    if ((y > latitude) !== (previousY > latitude) &&
        longitude < (previousX - x) * (latitude - y) / (previousY - y) + x) inside = !inside;
    previous = vertex;
  }
  return inside;
}

export function polygonContains(longitude, latitude, [outer, ...holes]) {
  return insideRing(longitude, latitude, outer) &&
    !holes.some(hole => insideRing(longitude, latitude, hole));
}
