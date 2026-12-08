// These unbranded illustrations represent catalogue families across their sizes.
const families = [
  'monocrystalline solar panel', 'bifacial solar panel',
  'grid-tied string inverter', 'hybrid solar inverter',
  '12 v deep-cycle agm battery', '12.8 v lithium iron phosphate battery',
  'grid-tied rooftop solar kit', 'hybrid rooftop solar kit',
  'evacuated-tube solar water heater', 'flat-plate solar water heater',
  'aluminium module mounting rail', 'solar module end-clamp set',
  'red solar dc cable', 'black solar dc cable',
  'submersible solar water pump', 'surface solar water pump'
];
export const productFamilyArt = new Map(families.map(family => [
  family, 'assets/product-families/' + family.replace(/[^a-z0-9]+/g, '-') + '.webp'
]));
