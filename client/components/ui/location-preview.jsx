import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Button} from '@heroui/react';
import {LocateFixed} from 'lucide-react';

function mapSource({latitude,longitude,accuracy}){
  const latPad=Math.min(0.05,Math.max(0.0025,(accuracy||0)/111000*2.2));
  const lonPad=latPad/Math.max(0.2,Math.cos(latitude*Math.PI/180));
  const round=value=>value.toFixed(6);
  const bbox=[longitude-lonPad,latitude-latPad,longitude+lonPad,latitude+latPad].map(round).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${round(latitude)},${round(longitude)}`;
}

const hint='Fill empty fields using your location. Photon uses rounded coordinates to find your street.';

export function LocationPreview({onLocation}){
  const [point,setPoint]=useState(null);
  const [message,setMessage]=useState(hint);
  const [busy,setBusy]=useState(false);
  const request=useRef(null);
  // Use the latest form values, including edits made while waiting for GPS or the address.
  const apply=useRef(onLocation);
  useLayoutEffect(()=>{apply.current=onLocation;},[onLocation]);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function find(){
    if(request.current)return;
    if(!window.isSecureContext){setMessage('Location access needs HTTPS or localhost.');return;}
    if(!navigator.geolocation){setMessage('Location is unavailable in this browser.');return;}
    const controller=new AbortController();
    request.current=controller;
    const {signal}=controller;
    setPoint(null);
    setBusy(true);setMessage('Finding your location…');
    try{
      const {coords}=await new Promise((resolve,reject)=>{
        navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:12000,maximumAge:0});
      });
      if(signal.aborted)return;
      const {latitude,longitude,accuracy}=coords;
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude)){
        setMessage('Your location is unavailable. Try again or enter your address manually.');
        return;
      }
      setPoint({latitude,longitude,accuracy:Number.isFinite(accuracy)?accuracy:0});
      setMessage('Looking up your business address…');
      const {location}=await window.Account.api('/auth/setup-draft/location','POST',{latitude,longitude},{signal,timeout:10000});
      if(signal.aborted)return;
      if(!location){
        setMessage('We couldn’t match this location to an Indian address. Enter it manually.');
        return;
      }
      if(!apply.current(location)){
        setMessage('This location differs from your entries. Clear the conflicting fields to use it.');
        return;
      }
      const metres=accuracy>0?` within about ${accuracy<100?Math.ceil(accuracy/10)*10:Math.round(accuracy/50)*50} m`:'';
      const review=location.hasStreetAndCity?'Check the address and PIN, then add your building number.':
        'Check the location details and add your street and city if missing.';
      setMessage(`Location found${metres}. ${review}`);
    }catch(error){
      if(signal.aborted)return;
      setMessage(error.code===1?'Allow location access or enter your address manually.':
        error.code===3?'Location request timed out. Try again.':
        'We couldn’t look up your address. Try again or enter it manually.');
    }finally{
      if(request.current===controller){
        request.current=null;
        if(!signal.aborted)setBusy(false);
      }
    }
  }
  function hide(){
    request.current?.abort();request.current=null;
    setBusy(false);setPoint(null);
    setMessage(hint);
  }
  return <div className="cr-location" data-location-preview>
    <div className="cr-location-bar">
      <Button type="button" variant="flat" radius="full" className="cr-locate" isDisabled={busy} isLoading={busy}
        onPress={find} startContent={!busy&&<LocateFixed size={17} aria-hidden="true"/>}>Find me</Button>
      <p className="cr-note" role="status">{message}</p>
    </div>
    {point&&<figure className="cr-map">
      <div className="cr-map-frame">
        <iframe title="OpenStreetMap preview of your current location" src={mapSource(point)}
          loading="lazy" referrerPolicy="no-referrer"/>
      </div>
      <figcaption>
        <span>Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></span>
        <Button type="button" size="sm" variant="light" className="cr-map-hide" onPress={hide}>Hide map</Button>
      </figcaption>
    </figure>}
  </div>;
}
