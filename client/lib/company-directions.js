export function companyDirectionsUrl(company) {
  const {public_latitude: latitude, public_longitude: longitude} = company;
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;

  const directions = new URL('https://www.google.com/maps/dir/');
  directions.searchParams.set('api', '1');
  directions.searchParams.set('destination', `${latitude},${longitude}`);
  directions.searchParams.set('travelmode', 'driving');
  // Google Maps uses the device's current location when origin is omitted.
  directions.searchParams.set('dir_action', 'navigate');
  return directions.href;
}
