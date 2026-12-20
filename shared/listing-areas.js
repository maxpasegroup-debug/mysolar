// The private registration draft stores these names in a single text field.
export const listingAreasMaxLength=2020;

export function formatAreas(names){
  const readable=names.join(', ');
  return readable.length<=listingAreasMaxLength?readable:names.join(',');
}

// Keep manual entries and add missing names in the same order as the search.
export function nearbySelection(selected,names){
  const keys=new Set(selected.map(name=>name.toLowerCase()));
  const additions=[];
  let used=selected.join(',').length;
  for(const name of names){
    if(keys.has(name.toLowerCase()))continue;
    used+=name.length+(used?1:0);
    if(used>listingAreasMaxLength)break;
    additions.push(name);
    keys.add(name.toLowerCase());
  }
  return additions;
}
