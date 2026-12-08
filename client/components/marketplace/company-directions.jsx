import { companyDirectionsUrl } from '../../lib/company-directions';
import { ActionLink } from './controls';

export function CompanyDirections({company}) {
  const href = companyDirectionsUrl(company);
  if (!href) return null;
  return <ActionLink href={href} className="mp-button" target="_blank" rel="noopener noreferrer"
    aria-label={`Directions to ${company.name} in Google Maps`}>
    Directions
  </ActionLink>;
}
