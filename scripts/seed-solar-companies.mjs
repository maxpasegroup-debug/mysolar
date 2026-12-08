import { pool, transaction } from '../server/db/pool.js';
import { demoCompanyLocations } from './demo-company-locations.mjs';
import { definitionId, ensureDemoUser, ensureSeedPublisher, insertDemoCompany, requireLocalDatabase } from './local-marketplace-seed.mjs';

const specialties = [
  {
    name: 'Sunline Solar Supply', type: 'distributor', services: ['solar_panels', 'inverters'],
    description: 'Supplies rooftop panels and matching string inverters for residential installations.'
  },
  {
    name: 'Daycrest Rooftops', type: 'installer', services: ['rooftop_installation', 'maintenance'],
    description: 'Designs residential rooftop systems and provides scheduled maintenance after installation.'
  },
  {
    name: 'Brightbank Storage', type: 'distributor', services: ['batteries', 'inverters', 'energy_consultation'],
    description: 'Supplies solar batteries and hybrid inverters and helps households size their backup systems.'
  },
  {
    name: 'Courtyard Solar Works', type: 'both', services: ['solar_panels', 'rooftop_installation', 'maintenance'],
    description: 'Supplies panels, fits rooftop arrays and services shared solar systems for apartment buildings.'
  },
  {
    name: 'Daymark Solar Services', type: 'installer', services: ['maintenance', 'energy_consultation'],
    description: 'Inspects existing solar installations and helps owners understand changes in energy output.'
  },
  {
    name: 'Sunstead Energy', type: 'both', services: ['batteries', 'inverters', 'rooftop_installation'],
    description: 'Installs solar and battery backup systems sized for small shops and home offices.'
  },
  {
    name: 'Morningray Components', type: 'distributor', services: ['solar_panels', 'inverters', 'batteries'],
    description: 'Supplies solar modules, inverters and storage components to local installation teams.'
  },
  {
    name: 'Clearroof Solar', type: 'installer', services: ['rooftop_installation', 'energy_consultation'],
    description: 'Surveys roof space and household energy use, then designs and installs rooftop arrays.'
  }
];

try {
  requireLocalDatabase();
  const added = await transaction(async db => {
    const actor = await ensureSeedPublisher(db);
    const owner = definitionId('directory/owner');
    await ensureDemoUser(db, owner, 'directory-owner@seed.invalid', 'Demo directory owner', 'business');

    let count = 0;
    for (const { city, state, district } of demoCompanyLocations) {
      const id = definitionId(`directory/company/${state}/${district}/${city}`);
      const specialty = specialties[Number.parseInt(id.slice(0, 8), 16) % specialties.length];
      const created = await insertDemoCompany(db, actor, owner, {
        id, city, state, district,
        name: `${city} ${specialty.name} (Demo)`,
        email: `info-${id.slice(0, 8)}@directory.seed.invalid`,
        description: specialty.description,
        type: specialty.type,
        services: specialty.services,
        coverage: `${district}, ${state}`,
        reason: 'Fictional company for the local MY SOLAR directory.',
        membershipId: definitionId('directory/membership/' + id),
        areaId: definitionId('directory/area/' + id)
      });
      if (created) count++;
    }
    return count;
  });
  console.log(`Added ${added} demo companies. ${demoCompanyLocations.length - added} already existed.`);
} finally {
  await pool.end();
}
