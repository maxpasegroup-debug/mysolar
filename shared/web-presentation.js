// Render only already-checked evidence. The server gets this object from a
// visible, sealed turn. Visitors can reformat their own in-memory answer, but
// their browser never gets to submit citations or prices for the server to use.
const rupees=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0});
const rate=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const money=paise=>rupees.format(paise/100);
const pricePerWatt=paise=>rate.format(paise/100);
const productNames={panel:'Panels',inverter:'Inverters',battery:'Batteries'};

export function listingPrices(row){
  return [money(row.pricePaise),row.kind==='panel' && row.watts && row.perWattPaise ? pricePerWatt(row.perWattPaise) : ''];
}

// Use only measurements present in the seller's title. In particular, never
// convert Ah to Wh without a voltage, or treat an inverter as a panel.
export function listingSpecs(row){
  const units={kw:'kW',kwp:'kWp',w:'W',wp:'Wp',kwh:'kWh',wh:'Wh',v:'V',ah:'Ah'};
  const specs=new Set();
  for(const [,amount,raw] of row.title.matchAll(/\b(\d+(?:\.\d+)?)\s*[-‑]?\s*(kwp?|kwh|kilowatts?|wp?|watts?|wh|v|volts?|ah)\b/gi)){
    const key=raw.toLowerCase().replace('kilo','k').replace(/watts?/,'w').replace(/volts?/,'v');
    specs.add(amount+' '+units[key]);
  }
  return [...specs].join(' · ');
}

function range(values,format){
  const low=Math.min(...values),high=Math.max(...values);
  return format(low)+(low===high?'':' – '+format(high));
}

export function panelSummary(rows){
  const band=group=>range(group.map(s=>s.perWattPaise),pricePerWatt)+
    ' per watt for '+range(group.map(s=>s.watts),String)+' W.';
  return [rows.filter(s=>s.watts>=400),rows.filter(s=>s.watts<400)]
    .filter(group=>group.length).map(band).join('\n');
}

function priceView(web,view,kinds){
  const byWatt=view==='lowestPerWatt'||view==='highestPerWatt';
  const descending=view==='highest'||view==='highestPerWatt';
  const ordered=byWatt || view==='lowest' || descending;
  const groups=Object.entries(productNames).flatMap(([kind,label])=>{
    if(kinds && !kinds.includes(kind))return [];
    const rows=web.sources.filter(row=>row.kind===kind);
    if(!rows.length || (byWatt && kind!=='panel'))return [];
    const value=row=>byWatt ? row.perWattPaise : row.pricePaise;
    if(ordered)rows.sort((a,b)=>descending?value(b)-value(a):value(a)-value(b));
    const figures=ordered ? (byWatt ? pricePerWatt(value(rows[0]))+' per watt' : money(value(rows[0])))+
        ' · '+rows[0].publisher+(rows[0].watts?' · '+rows[0].watts+' W':'')
      : kind==='panel' ? panelSummary(rows) : range(rows.map(value),money);
    return [{rows,line:label+' · '+figures}];
  });
  if(!groups.length)return null;
  const title=ordered?(descending?'Highest':'Lowest')+' listed prices in this sample by category':
    view==='summary'?'Price ranges in this sample':'Breakdown of the same retail listings';
  const sources=groups.flatMap(g=>g.rows);
  return {answer:[title,...groups.map(g=>g.line)].join('\n'),
    web:{...web,view,sources,panelsOnly:sources.every(row=>row.kind==='panel')}};
}

export function presentWebAnswer(web,view,kinds){
  if(!web?.sources?.length || !view)return null;
  if(web.mode==='prices')return priceView(web,view,kinds);
  if(!['details','summary'].includes(view))return null;
  if(web.mode==='library'){
    if(!web.points?.length)return null;
    const answer=view==='summary'?web.points.slice(0,2).join(' '):web.title;
    return {answer,web:{...web,view}};
  }
  // Keep the numbering and comparison flags. A short answer must not
  // conceal a disagreement by selecting only one of the conflicting claims.
  const table=view==='details'||web.comparison==='conflict';
  const count=web.sources.length;
  const answer=table ? (count===1?'1 source':count+' sources')+' from the previous answer.' :
    '“'+web.sources[0].excerpt+'” [1]';
  return {answer,web:{...web,view:table?'details':'summary'}};
}
