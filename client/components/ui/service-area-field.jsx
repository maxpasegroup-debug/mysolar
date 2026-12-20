import {useEffect,useMemo,useRef,useState} from 'react';
import {Button,Checkbox,FreeSoloPopover,Input} from '@heroui/react';
import {Check,CheckCheck,ChevronLeft,ChevronRight,MapPin,MapPinned,Move,PencilLine,Search,Undo2,X} from 'lucide-react';
import {formatAreas,listingAreasMaxLength,nearbySelection} from '../../../shared/listing-areas.js';
import {areas} from './company-registration.js';
import {ServiceAreaMap} from './service-area-map.jsx';

const slots={base:'auth-field',label:'business-signin-label',inputWrapper:'business-signin-control',input:'business-signin-input'};
const search=(body,signal)=>window.Account.api('/auth/setup-draft/service-areas','POST',body,{signal,timeout:10000});
const placeLabel=place=>place.name==='Map pin'?place.lat.toFixed(4)+', '+place.lon.toFixed(4):
  [place.name,place.district,place.state].filter(Boolean).join(', ');

function AreaPicker({pin,value,close,apply}){
  const [query,setQuery]=useState(pin||'');
  const [place,setPlace]=useState(null);
  const [matches,setMatches]=useState([]);
  const [suggest,setSuggest]=useState(false);
  const [range,setRange]=useState('5000');
  const [selected,setSelected]=useState(()=>areas(value));
  const [beforeBulk,setBeforeBulk]=useState(null);
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const request=useRef(null);
  const radius=/^\d+$/.test(range)&&Number(range)<=Math.ceil(Math.PI*6371000)?Number(range):0;
  const centre=place||matches[0];
  const term=query.trim();
  const canSearch=term.length>=2&&(!/^\d+$/.test(term)||/^[1-9]\d{5}$/.test(term));
  const names=result?.names||[];
  const additions=nearbySelection(selected,names);
  const picked=useMemo(()=>new Set(selected.map(item=>item.toLowerCase())),[selected]);
  const fits=names.length===result?.total&&names.filter(name=>!picked.has(name.toLowerCase())).length===additions.length;
  const allPicked=fits&&!additions.length;
  const clearBulk=beforeBulk||allPicked;
  const bulkLabel=beforeBulk?'Undo selection':allPicked?'Clear nearby':fits?'Select all':
    additions.length?'Select nearest '+additions.length:'Listing full';
  const remaining=listingAreasMaxLength-selected.join(',').length-(selected.length?1:0);

  function toggleBulk(){
    if(beforeBulk){
      setSelected(beforeBulk);
      setBeforeBulk(null);
    }else if(allPicked){
      const nearby=new Set(names.map(name=>name.toLowerCase()));
      setSelected(current=>current.filter(name=>!nearby.has(name.toLowerCase())));
    }else{
      setBeforeBulk(selected);
      setSelected(current=>[...current,...additions]);
    }
  }

  function clearResults(){
    request.current?.abort();
    setResult(null);setBeforeBulk(null);setBusy(false);setError('');
  }
  function choose(item){
    clearResults();
    setQuery(item.name);setPlace(item);setSuggest(false);setMatches([]);
  }
  function movePin(item,dragged){
    if(!dragged||!result)return choose(item);
    setBeforeBulk(null);
    setMatches([]);
    find(1,item);
  }
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if(place||!canSearch)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const data=await search({query:term},controller.signal);
        if(!controller.signal.aborted)setMatches(data.matches);
      }catch{/* Find areas retries the lookup and reports any error. */}
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[term,canSearch,place]);

  async function find(page=1,location=centre){
    if(!radius)return setError('Enter a positive radius in whole metres.');
    if(!location&&!canSearch)return setError('Enter a city or a six-digit Indian PIN.');
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    const {signal}=controller;
    setSuggest(false);setError('');setBusy(true);
    try{
      const match=location||(await search({query:term},signal)).matches[0];
      if(signal.aborted)return;
      if(!match)return setError('No match found. Try another city or PIN code.');
      setPlace(match);setQuery(match.name);
      const data=await search({lat:match.lat,lon:match.lon,radius,page},signal);
      if(!signal.aborted)setResult(previous=>page===1?data:{...data,names:previous.names});
    }catch(err){
      if(!signal.aborted){
        if(page===1)setResult(null);
        setError(err.message||'Could not find areas. Try again.');
      }
    }finally{
      if(!signal.aborted)setBusy(false);
    }
  }
  function onKeyDown(event){
    if(event.key==='Enter'&&event.target.tagName==='INPUT'&&event.target.type!=='checkbox'){
      event.preventDefault();
      if(!busy)find();
    }
  }
  const first=result?(result.page-1)*result.pageSize:0;
  return <div className="sa-picker" id="service-area-picker" onKeyDown={onKeyDown}>
    <div className="sa-head">
      <span className="sa-badge"><MapPinned size={18}/></span><strong>Service areas</strong>
      <Button type="button" size="sm" variant="light" onPress={()=>close(true)}><PencilLine size={14}/>Manual entry</Button>
      <Button type="button" size="sm" variant="light" isIconOnly aria-label="Close area finder" onPress={()=>close(true)}><X size={17}/></Button>
    </div>
    <div className="sa-search">
      <Input label="City or PIN code" placeholder="City or 6-digit PIN" labelPlacement="outside-top" classNames={slots}
        value={query} autoComplete="off" maxLength={100} onFocus={event=>event.target.select()}
        onValueChange={text=>{clearResults();setQuery(text);setPlace(null);setSuggest(true);setMatches([]);}}/>
      <Input label="Radius (m)" labelPlacement="outside-top" classNames={slots} inputMode="numeric" maxLength={8}
        value={range} onFocus={event=>{event.target.select();setSuggest(false);}}
        onValueChange={text=>{clearResults();setRange(text);}}/>
      <Button className="sa-find" type="button" isLoading={busy} onPress={()=>find()}>{!busy&&<Search size={16}/>}Find areas</Button>
    </div>
    <div className="sa-preview">
      <ServiceAreaMap centre={centre} radius={radius} items={busy?null:result?.items} picked={picked} onMove={movePin}/>
      {suggest&&matches.length>0&&!/^\d+$/.test(term)&&<div className="sa-matches" role="group" aria-label="Matching locations">
        {matches.map(item=><Button key={item.lat+','+item.lon} type="button" size="sm" variant="light" onPress={()=>choose(item)}>
          <MapPin size={14}/><span>{placeLabel(item)}</span>
        </Button>)}
      </div>}
    </div>
    <div className="sa-caption" aria-live="polite">
      {centre&&<strong><MapPin size={13}/>{placeLabel(centre)}</strong>}
      <span><Move size={13}/>Drag the circle or tap the map</span>
    </div>
    {error&&<div className="sa-error" role="alert">{error}</div>}
    {result&&(result.total?<div className="sa-results" aria-busy={busy}>
      <div className="sa-pages">
        <strong>Nearby areas</strong>
        <span className="sa-count">{result.total}</span>
        <Button type="button" size="sm" variant="flat" className="sa-bulk" onPress={toggleBulk}
          isDisabled={busy||(!clearBulk&&!additions.length)}>
          {clearBulk?<Undo2 size={15}/>:<CheckCheck size={16}/>}
          {bulkLabel}
        </Button>
        {result.total>result.pageSize&&<div className="sa-pager">
          <Button type="button" isIconOnly size="sm" aria-label="Previous areas" isDisabled={busy||!first}
            onPress={()=>find(result.page-1)}><ChevronLeft size={16}/></Button>
          <span aria-live="polite">{first+1}–{first+result.items.length} of {result.total}</span>
          <Button type="button" isIconOnly size="sm" aria-label="Next areas" isDisabled={busy||first+result.items.length>=result.total}
            onPress={()=>find(result.page+1)}><ChevronRight size={16}/></Button>
        </div>}
      </div>
      {!fits&&<div className="sa-limit" role="status">These names exceed the listing’s {listingAreasMaxLength.toLocaleString('en-IN')}-character limit. Reduce the radius or choose individual areas.</div>}
      <div className="sa-grid">{result.items.map(item=>{
        const checked=picked.has(item.name.toLowerCase());
        return <Checkbox key={item.name} size="sm" classNames={{base:'sa-item',label:'sa-name',wrapper:'sa-check'}}
          isSelected={checked} isDisabled={busy||(!checked&&item.name.length>remaining)}
          onValueChange={added=>{
            setBeforeBulk(null);
            setSelected(current=>added?[...current,item.name]:current.filter(name=>name.toLowerCase()!==item.name.toLowerCase()));
          }}>
          <span>{item.name}</span><small>{item.metres>=1000?(item.metres/1000).toFixed(1)+' km':item.metres+' m'}</small>
        </Checkbox>;
      })}</div>
    </div>:<div role="status">No areas found. Try a wider radius or enter names manually.</div>)}
    <div className="sa-foot">
      <span aria-live="polite"><strong>{selected.length}</strong> selected</span>
      <Button type="button" className="sa-apply" isDisabled={!selected.length||busy}
        onPress={()=>apply(selected)}><Check size={16}/>Apply areas</Button>
    </div>
  </div>;
}

export function ServiceAreaField({value,pin,pending,onChange}){
  const [open,setOpen]=useState(false);
  const anchor=useRef(null);
  const input=useRef(null);
  const restoring=useRef(false);
  function show(){
    if(pending||open)return;
    setOpen(true);
  }
  function close(focus=false){
    restoring.current=true;
    setOpen(false);
    if(focus)input.current?.focus({preventScroll:true});
    requestAnimationFrame(()=>{restoring.current=false;});
  }
  function onKeyDown(event){
    if(open&&event.key==='Escape'){
      event.preventDefault();event.stopPropagation();close(true);
    }else if(event.key==='ArrowDown'&&event.target===input.current){
      event.preventDefault();show();
      requestAnimationFrame(()=>document.querySelector('#service-area-picker input')?.focus());
    }
  }
  return <div className="sa-field" ref={anchor} onKeyDownCapture={onKeyDown}>
    <Input ref={input} name="serviceAreas" label="Service areas" labelPlacement="outside-top" variant="flat" radius="md"
      isRequired maxLength={listingAreasMaxLength} value={value} autoComplete="off" classNames={slots} placeholder="Enter areas separated by commas"
      onFocus={()=>{if(!restoring.current)show();}} onClick={show} onValueChange={text=>{if(open)close();onChange(text);}}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open?'service-area-picker':undefined}
      endContent={<Button type="button" variant="light" isIconOnly size="sm" aria-label="Find service areas on map"
        className="auth-visibility" onPress={show}><MapPinned size={18}/></Button>}/>
    {open&&!pending&&<FreeSoloPopover isOpen triggerRef={anchor} isNonModal disableDialogFocus
      placement="top" shouldCloseOnBlur={false} shouldCloseOnScroll={false}
      portalContainer={document.getElementById('onboarding-dialog')} onOpenChange={next=>{if(!next)close();}}
      classNames={{base:'sa-pop',content:'sa-panel'}} dialogProps={{'aria-label':'Find service areas'}}>
      <AreaPicker pin={pin} value={value} close={close} apply={items=>{
        onChange(formatAreas(items));
        close(true);
      }}/>
    </FreeSoloPopover>}
  </div>;
}
