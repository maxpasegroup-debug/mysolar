import {useEffect, useId, useRef, useState} from 'react';
import Image from 'next/image';
import {Avatar, Button, Card, CardBody, Chip, Form, Input, Link, Select, SelectItem, Skeleton} from '@heroui/react';
import {ArrowRightIcon, CloseIcon, SearchIcon} from '@heroui/shared-icons';
import {MapPin, Search, Store} from 'lucide-react';
import {motion, useReducedMotion} from 'framer-motion';
import {companyDirectionsUrl} from '../../lib/company-directions.js';
import {CataloguePagination} from './catalogue-pagination.jsx';
import {LoadingSkeleton} from './loading-skeleton.jsx';

const routeLocation = globalThis.SolarNavigation || globalThis.location;

const states = Object.keys(globalThis.IndiaGeography || {});
const services = {
  rooftop_installation:'Rooftop installation', maintenance:'Maintenance', energy_consultation:'Energy consultation'
};
const locationKeys = ['state','district','pin','area'];
// Keep the last location in tab memory so Back from a profile restores the search.
let lastLocation;
function recentLocation() {
  const owner = window.Account.user?.id || null;
  return lastLocation?.owner===owner && Date.now()-lastLocation.time<300_000 ? lastLocation : null;
}
function currentQuery() {
  const incoming = new URLSearchParams(routeLocation.hash.split('?').slice(1).join('?'));
  const nearby = incoming.get('nearby')==='1';
  const query = new URLSearchParams();
  for (const key of ['search',...(nearby?[]:locationKeys),'service','page']) {
    if (incoming.get(key)) query.set(key,incoming.get(key));
  }
  if(nearby)query.set('nearby','1');
  return query.toString();
}
function replaceQuery(route, params) {
  const next = withQuery(route, params);
  if (routeLocation.replaceFragment) routeLocation.replaceFragment(next);
  else history.replaceState(history.state, '', next);
}
function withQuery(route, query) {
  return '#'+route+(query.size?'?'+query:'');
}
function matchingChoice(choices, raw) {
  return choices.find(choice=>choice.toLowerCase()===raw?.trim().toLowerCase()) || '';
}
function DirectorySelect({name,label,all,choices,value,onChange,disabled=false,optionLabel=key=>key}) {
  return <Select name={name} label={label} labelPlacement="outside-top" aria-label={label} placeholder={all}
    variant="flat" radius="md" isDisabled={disabled} selectedKeys={value?[value]:[]}
    onSelectionChange={keys=>{const [key]=keys;onChange(key==='*'?'':key || '');}}
    classNames={{base:'cd-company-field',trigger:'cd-company-field-box',label:'cd-company-label',value:'cd-company-value'}}
    listboxProps={{'aria-label':label}} popoverProps={{classNames:{content:'cd-vendor-popover'}}}>
    {['*',...choices].map(key=><SelectItem key={key} textValue={key==='*'?all:optionLabel(key)}>
      {key==='*'?all:optionLabel(key)}
    </SelectItem>)}
  </Select>;
}
function filterValues(query) {
  const params = new URLSearchParams(query);
  const state = matchingChoice(states,params.get('state'));
  return {
    search:params.get('search') || '', state,
    district:matchingChoice(window.IndiaGeography[state] || [],params.get('district')),
    service:Object.hasOwn(services,params.get('service')) ? params.get('service') : ''
  };
}
function DirectoryFilters({query,draft,onChange,onSearch,onClear,locationFilter}) {
  const t = window.CustomerLocale.text;
  const params = new URLSearchParams(query);
  const {search,state,district,service} = draft;
  const districts = window.IndiaGeography[state] || [];
  const [open,setOpen] = useState(()=>['state','district','service'].some(key=>params.has(key)));
  const inputRef = useRef(null);
  const reduced = useReducedMotion();
  const selected = [state,district,service && t(services[service])].filter(Boolean);
  const tags = [locationFilter,params.get('pin'),params.get('area'),...(!open?[state,district]:[])].filter(Boolean);
  const canReset = params.size>0 || selected.length>0;

  function clearKeyword() {
    onChange({search:''});
    inputRef.current?.focus({preventScroll:true});
  }

  function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    onSearch(draft);
  }

  function chooseService(key) {
    const next = params.get('service') === key ? '' : key;
    onChange({service:next});
    onSearch({...draft,service:next});
  }
  return <Card shadow="none" className="cd-company-filter-card">
    <CardBody className="cd-company-body">
      <Form id="market-filter" data-vendor-district-filter className="cd-company-filters" onSubmit={submit}
        aria-labelledby="cd-company-search-title">
        <div className="cd-company-search-surface">
          <div className="cd-company-search-heading">
            <h1 id="cd-company-search-title">{t('Find Solar Companies')}</h1>
          </div>
          <div className="cd-company-hero-art">
            <Image src="/assets/solar-company-finder.jpg" alt="" width={740} height={542}
              sizes="(max-width: 700px) 35vw, (max-width: 1100px) 32vw, 25vw" loading="eager"/>
          </div>
          <div className="cd-company-search-bar">
            <Input ref={inputRef} name="search" type="search" aria-label={t('Search companies')} placeholder={t('Search companies')}
              value={search} onValueChange={value=>onChange({search:value})} maxLength={120} variant="flat" enterKeyHint="search"
              startContent={<SearchIcon aria-hidden="true" width={20} height={20}/>}
              endContent={search && <Button type="button" isIconOnly size="sm" variant="light" radius="full"
                aria-label={t('Clear search')} className="cd-company-clear-search" onPress={clearKeyword}>
                <CloseIcon aria-hidden="true" width={16} height={16}/>
              </Button>}
              classNames={{base:'cd-company-keyword',inputWrapper:'cd-company-keyword-box',innerWrapper:'cd-company-keyword-inner',input:'cd-company-value'}}/>
            <Button type="submit" radius="md" className="cd-company-action cd-company-submit"
              endContent={<ArrowRightIcon aria-hidden="true" width={17}/>}>{t('Search')}</Button>
          </div>
          <div className="cd-company-refinements" role="group" aria-label={t('Filters')}>
            <Button type="button" data-directory-filters-toggle aria-expanded={open} aria-controls="cd-company-filter-options"
              radius="full" variant="flat" className="cd-company-filter-toggle" onPress={()=>setOpen(value=>!value)}
              startContent={<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d="M3 7h7m5 0h6M3 17h3m5 0h10"/><circle cx="12.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>
              </svg>}>
              {t('Filters')}{selected.length>0 && <span className="cd-company-filter-count">{new Intl.NumberFormat(document.documentElement.lang).format(selected.length)}</span>}
            </Button>
            {!open && Object.entries(services).map(([key,label])=><Button key={key} type="button" size="sm" radius="full"
              variant="flat" className="cd-company-service-choice" aria-pressed={params.get('service')===key}
              onPress={()=>chooseService(key)}>{t(label)}</Button>)}
          </div>
        </div>
        <motion.div id="cd-company-filter-options" className="cd-company-filter-options" inert={!open} aria-hidden={!open}
          initial={false} animate={{gridTemplateRows:open?'1fr':'0fr'}} transition={{duration:reduced?0:.22,ease:[.2,.75,.25,1]}}>
          <div><div className="cd-company-selects">
            <DirectorySelect name="state" label={t('State / Union territory')} all={t('All states')}
              choices={states} value={state} onChange={next=>{if(next!==state)onChange({state:next,district:''});}}/>
            <DirectorySelect name="district" label={t('District')} all={t('All districts')}
              choices={districts} value={district} onChange={value=>onChange({district:value})} disabled={!state}/>
            <DirectorySelect name="service" label={t('Service offered')} all={t('All services')}
              choices={Object.keys(services)} value={service} optionLabel={key=>t(services[key])} onChange={value=>onChange({service:value})}/>
          </div></div>
        </motion.div>
        {canReset && <div className="cd-company-applied">
          {tags.map((tag,i)=><Chip key={i} size="sm" variant="flat" className={tag===locationFilter?'cd-company-location-chip':'cd-company-selected-tag'}>{tag}</Chip>)}
          <Button type="button" size="sm" variant="light" onPress={onClear}>{t('Clear filters')}</Button>
        </div>}
      </Form>
    </CardBody>
  </Card>;
}
function distanceLabel(company) {
  const t = window.CustomerLocale.text;
  if (company.matchType==='coverage') return t('Serves this area');
  if (company.matchType!=='city' || !Number.isFinite(company.distanceKm) || !company.city) return '';
  const within = company.distanceKm<1;
  const format = new Intl.NumberFormat(document.documentElement.lang,{style:'unit',unit:'kilometer',maximumFractionDigits:0});
  return t(within?'Within {distance} of {place}':'About {distance} to {place}',{
    distance:format.format(within?1:company.distanceKm),place:company.city
  });
}
function CompanyCard({company,locationQuery}) {
  const t = window.CustomerLocale.text;
  const [expanded,setExpanded] = useState(false);
  const categories = company.offered_categories || [];
  const area = (company.service_areas || []).join(' · ');
  const type = company.business_type==='both'?'Distributor and installer':company.business_type==='installer'?'Solar EPC / installer':'Distributor';
  const distance = distanceLabel(company);
  const directionsUrl = companyDirectionsUrl(company);
  const locationNoteId = useId();
  const directionsProps = directionsUrl ? {
    as:'a', role:'link', href:directionsUrl, target:'_blank', rel:'noopener noreferrer',
    'aria-label':t('Directions to {company} in Google Maps',{company:company.name})
  } : {type:'button', isDisabled:true, 'aria-describedby':locationNoteId};
  return <Card as="article" shadow="none" className="cd-company-card">
    <CardBody className="cd-company-body">
      <div className="cd-company-summary">
        <Avatar aria-hidden="true" radius="md" src={company.logo_url || undefined} name={company.name} getInitials={name=>name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase()}
          classNames={{base:'cd-company-avatar',name:'cd-company-initials',img:'cd-company-logo'}}/>
        <div>
          <h3>{company.name}</h3>
          <p className="cd-company-type">{t(type)}{company.city && ' · '+company.city}</p>
          {distance && <Chip data-nearby-distance={company.matchType} size="sm" variant="flat" className="cd-company-distance">{distance}</Chip>}
        </div>
      </div>
      {company.description && <p className="cd-company-description">{company.description}</p>}
      {area && <div className="cd-company-area"><strong>{t('Service area')}</strong><span>{area}</span></div>}
      {categories.length>0 && <div className="cd-company-categories">
        {(expanded?categories:categories.slice(0,3)).map(category=><Chip key={category.id} size="sm" variant="flat"
          classNames={{base:'cd-company-tag',content:'cd-company-tag-text'}}>{t(category.name)}</Chip>)}
        {categories.length>3 && <Button size="sm" variant="light" aria-expanded={expanded}
          aria-label={t(expanded?'Show fewer categories':'More categories')} className="cd-company-more"
          onPress={()=>setExpanded(value=>!value)}>{expanded?t('Show fewer categories'):'+'+new Intl.NumberFormat(document.documentElement.lang).format(categories.length-3)}</Button>}
      </div>}
      <div className="cd-company-actions">
        <Button as="a" role="link" href={withQuery('/storefront/'+encodeURIComponent(company.id),locationQuery)}
          radius="full" endContent={<ArrowRightIcon aria-hidden="true" width={17}/>} className="cd-company-profile solar-button">
          {t('View profile')}
        </Button>
        <Button {...directionsProps} variant="flat" radius="full" className="cd-company-directions solar-button"
          startContent={<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="m21 3-7 18-3-8-8-3z"/>
          </svg>}>
          {t('Directions')}
        </Button>
        {!directionsUrl && <span id={locationNoteId} className="cd-company-no-pin">{t('Exact location unavailable')}</span>}
      </div>
    </CardBody>
  </Card>;
}

function EmptyDirectory({filters,location,onClear}) {
  const t = window.CustomerLocale.text;
  const nearby = filters.has('nearby');
  const byArea = locationKeys.some(key=>filters.has(key));
  const filtered = filters.size>0;
  const Icon = nearby || byArea ? MapPin : filtered ? Search : Store;
  let title = 'No companies found';
  let message = 'Try another search or clear your filters.';
  if (nearby) {
    title = location ? 'No companies found near your location' : 'Nearby search is available in India.';
    message = 'Try a different area or view all companies.';
  } else if (byArea) {
    title = 'No companies found in this area';
    message = 'Try a different area or view all companies.';
  } else if (!filtered) {
    title = 'No solar companies listed yet';
    message = 'Check back soon for new listings.';
  }
  return <Card shadow="none" className="cd-company-empty">
    <CardBody className="cd-company-body">
      <div className="cd-company-empty-art" aria-hidden="true">
        {nearby || byArea
          ? <Image src="/assets/solar-coast-sketch.webp" alt="" width={1672} height={941} sizes="250px"/>
          : <Image src="/assets/solar-business-storefront.webp" alt="" width={1100} height={733} sizes="200px"/>}
        <Icon size={21} strokeWidth={1.9}/>
      </div>
      <div role="status">
        <h3>{t(title)}</h3>
        <p>{t(message)}</p>
      </div>
      {filtered && <Button type="button" radius="full" className="cd-company-action" onPress={onClear}>
        {t('View all companies')}
      </Button>}
    </CardBody>
  </Card>;
}

export function VendorDirectory() {
  const t = window.CustomerLocale.text;
  const reduced = useReducedMotion();
  const route = routeLocation.hash.slice(1).split('?')[0];
  const [query,setQuery] = useState(currentQuery);
  const params = new URLSearchParams(query);
  const nearby = params.get('nearby')==='1';
  const filterQuery = new URLSearchParams(params);
  filterQuery.delete('page');
  const applied = filterQuery.toString();
  const [draft,setDraft] = useState(()=>filterValues(applied));
  const [origin,setOrigin] = useState(recentLocation);
  const [locating,setLocating] = useState(false);
  const [locationMessage,setLocationMessage] = useState('');
  const requestId = useRef(0);
  const searchOrigin = nearby ? origin : null;
  const [result,setResult] = useState(null);
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>setDraft(filterValues(applied)),[applied]);
  useEffect(()=>{
    const sync = ()=>{
      requestId.current++;
      setLocating(false);
      setLocationMessage('');
      setQuery(currentQuery());
    };
    window.addEventListener('vendor-query-change',sync);
    return ()=>{
      requestId.current++;
      window.removeEventListener('vendor-query-change',sync);
    };
  },[]);
  useEffect(()=>{
    const params = new URLSearchParams(query);
    if(nearby&&!searchOrigin) {
      // A saved link can retain the search, while location belongs to this tab.
      if(currentQuery()===query) {
        params.delete('nearby');
        params.delete('page');
        replaceQuery(route, params);
        setQuery(params.toString());
      }
      return;
    }
    let current = true;
    const payload = searchOrigin && {latitude:searchOrigin.latitude,longitude:searchOrigin.longitude};
    if(payload) {
      for(const key of ['search','service']) if(params.has(key)) payload[key]=params.get(key);
      if(params.has('page')) payload.page=Number(params.get('page'));
    }
    const request = payload ? window.Account.api('/public/vendors/nearby','POST',payload) :
      window.Account.api('/public/vendors'+(query?'?'+query:''));
    request.then(data=>{
      if(!current)return;
      const lastPage = Math.max(1,Math.ceil(data.total/data.pageSize));
      if(data.page>lastPage) {
        const next = new URLSearchParams(query);
        if(lastPage===1)next.delete('page');
        else next.set('page',String(lastPage));
        replaceQuery(route, next);
        setQuery(next.toString());
        return;
      }
      setResult({query,origin:searchOrigin,data});
    }).catch(error=>{if(current)setResult({query,origin:searchOrigin,error:error.message});});
    return ()=>{current=false;};
  },[route,query,nearby,searchOrigin,attempt]);

  function searchParams(filters,useLocation) {
    const next = new URLSearchParams();
    if(filters.search.trim())next.set('search',filters.search.trim());
    if(filters.service)next.set('service',filters.service);
    if(useLocation)next.set('nearby','1');
    else {
      for(const key of locationKeys) {
        const value = filters[key] ?? params.get(key);
        if(value)next.set(key,value);
      }
    }
    return next;
  }
  function cancelLocation() {
    requestId.current++;
    setLocating(false);
    setLocationMessage('');
  }
  function applyFilters(filters) {
    cancelLocation();
    routeLocation.hash = withQuery(route,searchParams(filters,nearby&&!filters.state&&!filters.district));
  }
  function clearFilters() {
    cancelLocation();
    lastLocation=null;
    setOrigin(null);
    setDraft(filterValues(''));
    routeLocation.hash='#'+route;
  }
  function findNearby() {
    if(!window.isSecureContext){setLocationMessage('Location access needs HTTPS or localhost.');return;}
    if(!navigator.geolocation){setLocationMessage('Location is unavailable in this browser.');return;}
    const id=++requestId.current, startedAt=routeLocation.hash;
    const next=searchParams(draft,true);
    setLocating(true);
    setLocationMessage('');
    const isCurrent=()=>requestId.current===id && routeLocation.hash===startedAt;
    function failed(error) {
      if(!isCurrent())return;
      setLocating(false);
      setLocationMessage(error.code===1?'Allow location access to find nearby companies.':
        error.code===3?'Location request timed out. Try again.':'Your location is unavailable. Try again or choose a state and district.');
    }
    try {
      navigator.geolocation.getCurrentPosition(position=>{
        if(!isCurrent())return;
        const {latitude,longitude}=position.coords;
        if(!Number.isFinite(latitude)||!Number.isFinite(longitude)){failed({code:2});return;}
        // City-level search only needs coordinates rounded to roughly 100 metres.
        lastLocation={latitude:Number(latitude.toFixed(3)),longitude:Number(longitude.toFixed(3)),
          owner:window.Account.user?.id || null,time:Date.now()};
        setOrigin(lastLocation);
        setLocating(false);
        setDraft(filterValues(next.toString()));
        routeLocation.hash=withQuery(route,next);
      },failed,{enableHighAccuracy:false,maximumAge:60_000,timeout:12_000});
    } catch {failed({code:2});}
  }

  const locationQuery = new URLSearchParams();
  for(const key of locationKeys) if(params.has(key)) locationQuery.set(key,params.get(key));
  const matches = result?.query===query && result.origin===searchOrigin;
  const data = matches && result.data;
  const error = matches && result.error;
  const place = data?.location;
  const placeName = [place?.city,place?.district,place?.state].filter((name,i,all)=>name && all.indexOf(name)===i).join(', ');
  const locationFilter = nearby&&origin ? (placeName?t('Near {place}',{place:placeName}):t('Using your current location')) : '';
  let status = '';
  if(locating)status=t('Finding your location…');
  else if(locationMessage)status=t(locationMessage);
  else if(nearby && data?.items?.some(company=>company.matchType==='city'))status=t('Companies are sorted by distance to their listed city.');
  function changePage(page) {
    const next = new URLSearchParams(filterQuery);
    if(page>1) next.set('page',String(page));
    routeLocation.hash = withQuery(route,next);
  }
  return <div className="cd-vendor-directory" data-vendor-directory-ready>
    <DirectoryFilters query={applied} draft={draft} onChange={patch=>setDraft(previous=>({...previous,...patch}))}
      onSearch={applyFilters} onClear={clearFilters} locationFilter={locationFilter}/>
    <section className="cd-company-results" aria-labelledby="cd-companies-title">
      <div className="cd-company-results-heading">
        <div className="cd-company-title" role="status">
          <h2 id="cd-companies-title">{t('Companies')}</h2>
          {data && <Chip size="sm" className="cd-company-count">{new Intl.NumberFormat(document.documentElement.lang).format(data.total)}</Chip>}
        </div>
        <Button data-find-nearby type="button" radius="full" size="sm" className="cd-company-nearby"
          aria-busy={locating} isDisabled={locating} onPress={findNearby} aria-describedby="cd-nearby-status"
          startContent={locating ? <Skeleton aria-hidden="true" className="cd-location-skeleton"/> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/>
            <path d="M12 2v3m10 7h-3m-7 10v-3M2 12h3"/></svg>}>{t('Find nearby')}</Button>
      </div>
      <p id="cd-nearby-status" data-nearby-status role="status" className="cd-company-location-status" hidden={!status}>{status}</p>
      {error ? <Card shadow="none" className="cd-company-state"><CardBody className="cd-company-body" role="alert">
        <p>{t(error)}</p><Button className="cd-company-action" onPress={()=>{setResult(null);setAttempt(n=>n+1);}}>{t('Try again')}</Button>
      </CardBody></Card> : !data ? <LoadingSkeleton kind="company" count={2} label={t('Loading this view. Please wait…')}/> :
        data.items.length ? <>
          <motion.div key={query} className="cd-company-list" initial={reduced?false:{opacity:0.65,y:4}}
            animate={{opacity:1,y:0}} transition={{duration:0.18}}>
            {data.items.map(company=><CompanyCard key={company.id} company={company} locationQuery={locationQuery}/>)}
          </motion.div>
          <p className="cd-company-note">{t('Service availability is confirmed when you request a quotation.')}</p>
        </> : <EmptyDirectory filters={filterQuery} location={place} onClear={clearFilters}/>}
      {data && <CataloguePagination label={t('Companies')} page={data.page} pageSize={data.pageSize} total={data.total} onChange={changePage}/>}
      {nearby && data && <Link href="/assets/location-data.html" target="_blank" rel="noopener noreferrer"
        className="cd-company-credits">GeoNames · geoBoundaries</Link>}
    </section>
  </div>;
}
