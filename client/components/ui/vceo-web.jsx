import {useId, useState} from 'react';
import {Button, Link, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow} from '@heroui/react';
import {ArrowUpRight, Check, ChevronDown, GitCompareArrows, Globe, ListChecks, PenLine, TriangleAlert} from 'lucide-react';
import {publicWebLink} from '../../../shared/web-search.js';
import {listingPrices,listingSpecs} from '../../../shared/web-presentation.js';
import {ui} from './vceo-copy.js';

const stages = {
  searching: [Globe, 'Searching the web…'],
  comparing: [GitCompareArrows, 'Comparing sources…'],
  checking: [ListChecks, 'Checking information…'],
  writing: [PenLine, 'Preparing your answer…']
};

export function WebProgress({stage,count,deep=false}) {
  const [Icon,label] = Object.hasOwn(stages,stage) ? stages[stage] : stages.searching;
  const total = Number.isInteger(count) && count>0 ? count : null;
  const description = stage==='comparing' && total>1
    ? ui('Comparing {count} sources…').replace('{count}',total)
    : ui(label);
  return <div className="vc-message vceo vc-web-progress" role="status" aria-atomic="true"
    data-stage={stage} data-count={total}>
    <span className="vc-web-symbol" aria-hidden="true"><Icon size={18}/></span>
    <span>
      <strong>{description}</strong>
      <small>{total && stage!=='comparing'
        ? ui(total===1?'1 source found':'{count} sources found').replace('{count}',total)
        : deep ? 'DeepSearch' : ui('Public web sources')}</small>
    </span>
  </div>;
}

const checked = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
const published = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeZone:'UTC'});
function SourceDate({value,publication=false}) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return <time dateTime={value} title={publication ? value : new Date(value).toLocaleString()}>
    {ui(publication?'Published':'Checked')} {(publication?published:checked).format(new Date(value))}
  </time>;
}

function WebSource({source,number,expanded}) {
  // History can outlive a source. Validate each link without renumbering the
  // later citations, and keep external content out of the workspace router.
  const url=publicWebLink(source.url);
  if (!url) return null;
  return <li>
    <Link className="vc-web-source" href={url.href} target="_blank" rel="noopener noreferrer"
      referrerPolicy="no-referrer" title={source.title || url.hostname}>
      <span className="vc-web-index">{number}</span>
      <bdi>{source.publisher || url.hostname}</bdi>
      <ArrowUpRight size={14} aria-hidden="true"/>
      <span className="sr-only">{ui('Opens in a new tab')}</span>
    </Link>
    {expanded && <div className="vc-web-excerpt">
      <strong dir="auto">{source.title}</strong>
      {source.snippet && <small>{ui('Search excerpt')}</small>}
      {source.excerpt && <blockquote dir="auto">{source.excerpt}</blockquote>}
      <div><bdi>{url.hostname}</bdi>
        <SourceDate value={source.publishedAt} publication/>
        <SourceDate value={source.retrievedAt}/>
      </div>
    </div>}
  </li>;
}

export function WebSources({web}) {
  const [expanded,setExpanded] = useState(false);
  const listId = useId();
  if (!web.sources?.length) return null;
  if (web.mode==='prices') return <PriceTable web={web}/>;
  return <section className="vc-web-sources" aria-label={ui('Web sources')}
    data-comparison={web.comparison} data-mode={web.mode}>
    <div className="vc-web-meta">
      <Globe size={15} aria-hidden="true"/>
      <strong>{web.deep && 'DeepSearch · '}{ui(web.mode==='library'?'Solar library':web.mode==='extracts'?'Source excerpts':'Web sources')}</strong>
      {web.mode==='library' && Number.isFinite(Date.parse(web.reviewed))
        ? <time dateTime={web.reviewed}>{ui('Reviewed')} {published.format(new Date(web.reviewed))}</time>
        : <SourceDate value={web.checkedAt}/>}
    </div>
    {web.indexUnavailable &&
      <div className="vc-web-comparison"><TriangleAlert size={16} aria-hidden="true"/>
        {ui('The wider web index was unavailable. Only solar sources were checked.')}</div>}
    {web.comparison==='conflict' &&
      <div className="vc-web-comparison"><TriangleAlert size={16} aria-hidden="true"/>
        {ui('Sources differ. Check the original terms before deciding.')}</div>}
    {web.regionUnsupported &&
      <div className="vc-web-comparison"><TriangleAlert size={16} aria-hidden="true"/>
        {ui('These sources do not confirm Kerala-specific terms.')}</div>}
    {web.comparison==='agreement' &&
      <div className="vc-web-comparison"><Check size={16} aria-hidden="true"/>
        {ui('At least one subsidy amount matches across sources.')}</div>}
    {web.mode==='library' && web.view==='details' && web.points?.length>0 &&
      <div className="vc-prices">
        <Table removeWrapper aria-label={ui('Solar explanation')} classNames={{base:'vc-prices-wrap',table:'vc-prices-table vc-library-table'}}>
          <TableHeader><TableColumn isRowHeader>#</TableColumn><TableColumn>{ui('Details')}</TableColumn></TableHeader>
          <TableBody>{web.points.map((point,i)=><TableRow key={i}>
            <TableCell>{i+1}</TableCell><TableCell><bdi>{point}</bdi></TableCell>
          </TableRow>)}</TableBody>
        </Table>
      </div>}
    {web.view==='details' && web.mode!=='library'?<SourceTable sources={web.sources}/>:<>
    <ol id={listId} data-expanded={expanded}>
      {web.sources.map((source,index)=>
        <WebSource key={index} source={source} number={index+1} expanded={expanded}/>)}
    </ol>
    <Button type="button" size="sm" variant="light" className="vc-web-details"
      aria-expanded={expanded} aria-controls={listId} onPress={()=>setExpanded(value=>!value)}>
      {ui(expanded?'Hide details':'View source details')}<ChevronDown size={14} aria-hidden="true"/>
    </Button></>}
  </section>;
}

function SourceTable({sources}){
  return <div className="vc-prices">
    <Table removeWrapper aria-label={ui('Source comparison')} classNames={{base:'vc-prices-wrap',table:'vc-prices-table vc-citations'}}>
      <TableHeader>
        <TableColumn isRowHeader>{ui('Source')}</TableColumn>
        <TableColumn>{ui('Source excerpt')}</TableColumn>
      </TableHeader>
      <TableBody>{sources.map((row,index)=>{
        const url=publicWebLink(row.url);
        return <TableRow key={index}>
          <TableCell>
            <span className="vc-web-index">{index+1}</span>
            {url && <Link className="vc-retail-link" href={url.href} target="_blank" rel="noopener noreferrer"
              referrerPolicy="no-referrer" title={row.title}>{row.publisher || url.hostname}<ArrowUpRight size={13}/></Link>}
            <SourceDate value={row.publishedAt} publication/>
          </TableCell>
          <TableCell><strong dir="auto">{row.title}</strong>
            {row.snippet && <small>{ui('Search excerpt')}</small>}
            <span dir="auto" className="vc-item-detail">{row.excerpt}</span>
          </TableCell>
        </TableRow>;
      })}</TableBody>
    </Table>
  </div>;
}

const productNames={panel:'Solar panel',battery:'Battery',inverter:'Inverter'};
const showRate=web=>web.panelsOnly || (web.view && web.sources.some(row=>row.kind==='panel'));
const asTable=rows=>rows.map(row=>row.map(value=>String(value??'').replace(/[\t\r\n]+/gu,' ')
  .replace(/^([=+@-])/,"’$1")).join('\t')).join('\n');

export function copyWebReply(text,web){
  if(!web?.sources?.length)return text;
  if(web.mode!=='prices'){
    if(web.view!=='details')return text;
    return text+'\n\n'+asTable([['Source','Title','Excerpt','Link'],...web.sources.map(row=>
      [row.publisher,row.title,row.excerpt,publicWebLink(row.url)?.href])]);
  }
  const detailed=web.view && web.view!=='summary';
  const columns=['Product',...(detailed?['Seller','Rating']:[]),'Listed price',...(showRate(web)?['Per watt']:[]),'Source'];
  const rows=web.sources.map(row=>[row.title,...(detailed?[row.publisher,listingSpecs(row)]:[]),
    ...listingPrices(row).slice(0,showRate(web)?2:1),publicWebLink(row.url)?.href]);
  return text+'\n\n'+asTable([columns,...rows]);
}

function PriceTable({web}){
  const {sources,panelsOnly,view}=web;
  const [expanded,setExpanded]=useState(false);
  const listId=useId();
  const detailed=!!view;
  const rate=showRate(web);
  const columns=[panelsOnly?'Panel':'Product','Price',...(rate?['Per watt']:[])];
  const title=ui(panelsOnly?'Individual solar panel rates':'Solar product prices');
  return <section className="vc-web-sources vc-prices" aria-label={title} data-mode="prices" data-view={view}>
    <div className="vc-web-meta">
      <Globe size={15} aria-hidden="true"/>
      <strong>{web.deep && 'DeepSearch · '}{ui('Retail listings')}</strong>
      <SourceDate value={web.checkedAt}/>
    </div>
    {view==='summary' && <Button size="sm" variant="light" className="vc-web-details" onPress={()=>setExpanded(value=>!value)}
      aria-expanded={expanded} aria-controls={listId}>
      {ui(expanded?'Hide details':'View listings')}<ChevronDown size={14} aria-hidden="true"/>
    </Button>}
    <div id={listId} hidden={view==='summary'&&!expanded}>
    <Table removeWrapper aria-label={title} classNames={{base:'vc-prices-wrap',table:'vc-prices-table'}}>
      <TableHeader>{columns.map((label,i)=><TableColumn key={label} isRowHeader={!i}>{ui(label)}</TableColumn>)}</TableHeader>
      <TableBody>{sources.map(row=>{
        const url=publicWebLink(row.url);
        const label=<span><span className="vc-product-kind">{row.watts && !detailed ? row.watts+' W' : ui(productNames[row.kind])}</span> · {row.publisher}</span>;
        const specs=detailed && listingSpecs(row);
        const description=detailed ? row.title : row.title.replace(/^(?:waaree|loom solar)\s+/i,'')
          .replace(row.watts?/^\d+\s*(?:wp?|watts?)\s+/i:/^$/,'').trim();
        return <TableRow key={row.url}>
          <TableCell>
            {url ? <Link href={url.href} className="vc-retail-link" target="_blank" rel="noopener noreferrer"
              referrerPolicy="no-referrer" aria-label={row.title+' · '+ui('Opens in a new tab')} title={row.title}>
              {label}<ArrowUpRight size={13} aria-hidden="true"/>
            </Link> : label}
            {specs && <span className="vc-item-specs">{specs}</span>}
            <span className="vc-item-detail">{description}</span>
          </TableCell>
          {listingPrices(row).slice(0,columns.length-1).map((price,i)=><TableCell key={i}>{price||'—'}</TableCell>)}
        </TableRow>;
      })}</TableBody>
    </Table>
    </div>
    <small>{rate && ui('Price per watt is the listed panel price divided by its rated watts.')+' '}
      {ui('These are sample retail listings. Check delivery and installation costs with the seller.')}</small>
    {web.missingKinds?.length>0 && <small>{ui('No verified listing for')+' '+
      web.missingKinds.map(kind=>ui(productNames[kind])).join(', ')}</small>}
  </section>;
}
