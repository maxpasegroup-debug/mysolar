import { normalize } from '../../marketplace/validation.js';
import { HttpError } from '../../errors.js';

export function reviewedRegion(state, district) {
  const canonical = Object.keys(globalThis.IndiaGeography).find((s) => normalize(s) === normalize(state));
  const area =
    canonical && globalThis.IndiaGeography[canonical].find((d) => normalize(d) === normalize(district));
  if (!area)
    throw new HttpError(
      400,
      'INVALID_REGION',
      'Choose a valid Indian State and its District for the postal reference.'
    );
  return { state: canonical, district: area };
}
