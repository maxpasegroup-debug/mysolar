-- Reuse the eight discovery groups and their specification schemas. No product
-- or listing is created, reclassified, activated or published by this migration.
WITH families(discovery_key, titles) AS (VALUES
  ('panels', ARRAY[
    'Monocrystalline solar panels', 'Polycrystalline solar panels',
    'Bifacial solar panels', 'PERC solar panels', 'TOPCon solar panels',
    'Heterojunction (HJT) panels', 'Back-contact solar panels',
    'Thin-film solar panels', 'Flexible solar panels', 'Foldable solar panels',
    'Solar roof tiles', 'Solar facade modules', 'Solar glazing',
    'Semi-transparent solar panels', 'Marine solar panels', 'Mini solar modules'
  ]),
  ('inverters', ARRAY[
    'Grid-tied string inverters', 'Central solar inverters', 'Microinverters',
    'Hybrid solar inverters', 'Off-grid solar inverters', 'Battery inverters',
    'Inverter chargers', 'Solar pump inverters', 'Grid-forming inverters',
    'Split-phase inverters', 'Three-phase inverters', 'Modular inverter systems'
  ]),
  ('storage', ARRAY[
    'Lithium iron phosphate (LiFePO4) batteries', 'NMC lithium batteries',
    'Sodium-ion batteries', 'AGM batteries', 'Gel batteries',
    'Flooded lead-acid batteries', 'Tubular solar batteries', 'Flow batteries',
    'Portable power stations', 'Home battery systems', 'Rack-mounted batteries',
    'Containerized battery storage', 'Battery management systems',
    'Battery monitors', 'Battery cabinets', 'Battery interconnects'
  ]),
  ('systems', ARRAY[
    'Grid-tied rooftop kits', 'Off-grid solar kits', 'Hybrid rooftop kits',
    'Balcony solar kits', 'Portable solar kits', 'Solar home lighting kits',
    'Commercial rooftop systems', 'Utility-scale solar systems',
    'Floating solar systems', 'Agrivoltaic systems', 'Solar carports',
    'Solar microgrids', 'RV and camper solar kits', 'Marine solar kits',
    'Solar EV charging stations', 'Solar telecom systems',
    'Solar refrigeration systems', 'Solar air conditioners',
    'Solar cold storage systems', 'Solar water purification systems'
  ]),
  ('heating', ARRAY[
    'Flat-plate solar water heaters', 'Evacuated-tube solar water heaters',
    'Thermosiphon water heaters', 'Pumped solar water heaters',
    'Solar pool heaters', 'Solar process heat systems',
    'Solar thermal collectors', 'Hybrid photovoltaic-thermal collectors',
    'Solar hot water tanks', 'Solar heat exchangers',
    'Solar thermal controllers', 'Solar thermal pump stations'
  ]),
  ('mounting', ARRAY[
    'Pitched roof mounts', 'Ballasted flat roof mounts', 'Metal roof mounts',
    'Ground mounts', 'Pole mounts', 'Wall mounts', 'Balcony mounts',
    'Floating solar platforms', 'Single-axis solar trackers',
    'Dual-axis solar trackers', 'Module mounting rails', 'Rail splices',
    'Module end clamps', 'Module mid clamps', 'Roof hooks', 'Roof flashing kits'
  ]),
  ('electrical', ARRAY[
    'MPPT charge controllers', 'PWM charge controllers', 'Solar DC cables',
    'Solar AC cables', 'PV connectors', 'Solar junction boxes',
    'String combiner boxes', 'AC distribution boards', 'DC isolators',
    'DC circuit breakers', 'PV fuses and holders', 'Surge protection devices',
    'Earthing and bonding kits', 'Rapid shutdown devices', 'Power optimizers',
    'Bidirectional energy meters', 'Solar monitoring gateways',
    'Irradiance sensors', 'Solar weather stations', 'PV installation testers'
  ]),
  ('lighting-pumps', ARRAY[
    'Solar street lights', 'Solar floodlights', 'Solar garden lights',
    'Solar lanterns', 'Solar security lights', 'Solar pathway lights',
    'Solar traffic signals', 'Solar navigation lights',
    'Submersible solar water pumps', 'Surface solar water pumps',
    'Solar borewell pumps', 'Solar pool pumps', 'Solar fountain pumps',
    'Solar aerators', 'Solar irrigation kits', 'Solar pump controllers'
  ])
)
INSERT INTO catalogue_categories (id, parent_id, slug, name, kind, attribute_schema, display_order)
SELECT gen_random_uuid(), parent.id,
       trim(both '-' from regexp_replace(lower(item.title), '[^a-z0-9]+', '-', 'g')),
       item.title, parent.kind, parent.attribute_schema, item.position
FROM families
JOIN catalogue_categories parent USING (discovery_key)
CROSS JOIN LATERAL unnest(families.titles) WITH ORDINALITY AS item(title, position)
WHERE parent.parent_id IS NULL AND parent.kind='product'
  AND NOT EXISTS (
    SELECT 1 FROM catalogue_categories existing
    WHERE existing.parent_id=parent.id AND lower(btrim(existing.name))=lower(item.title)
  )
ON CONFLICT (slug) DO NOTHING;
