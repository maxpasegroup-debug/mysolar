import {useEffect,useRef,useState} from 'react';
import {Button} from '@heroui/react';
import {LocateFixed} from 'lucide-react';

function mapSource({latitude,longitude,accuracy}){
  const latPad=Math.min(0.05,Math.max(0.0025,(accuracy||0)/111000*2.2));
  const lonPad=latPad/Math.max(0.2,Math.cos(latitude*Math.PI/180));
  const round=value=>value.toFixed(6);
  const bbox=[longitude-lonPad,latitude-latPad,longitude+lonPad,latitude+latPad].map(round).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${round(latitude)},${round(longitude)}`;
}

export function LocationPreview(){
  const [point,setPoint]=useState(null);
  const [message,setMessage]=useState('Use your exact current location to preview it on a map.');
  const [busy,setBusy]=useState(false);
  const mounted=useRef(true);
  const request=useRef(0);
  useEffect(()=>()=>{mounted.current=false;request.current++;},[]);
  function find(){
    if(busy)return;
    if(!window.isSecureContext){setMessage('Location access needs HTTPS or localhost.');return;}
    if(!navigator.geolocation){setMessage('Location is unavailable in this browser.');return;}
    const id=++request.current;
    const current=()=>mounted.current&&request.current===id;
    setBusy(true);setMessage('Finding your exact location…');
    navigator.geolocation.getCurrentPosition(position=>{
      if(!current())return;
      const {latitude,longitude,accuracy}=position.coords;
      setBusy(false);
      if(!Number.isFinite(latitude)||!Number.isFinite(longitude)){
        setMessage('Your location is unavailable. Try again or enter your address manually.');
        return;
      }
      setPoint({latitude,longitude,accuracy:Number.isFinite(accuracy)?accuracy:0});
      const metres=accuracy>0?` within about ${accuracy<100?Math.ceil(accuracy/10)*10:Math.round(accuracy/50)*50} m`:'';
      setMessage(`Location found${metres}. Confirm it matches your street address and city.`);
    },error=>{
      if(!current())return;
      setBusy(false);
      setMessage(error.code===1?'Allow location access or enter your address manually.':
        error.code===3?'Location request timed out. Try again.':
        'Your location is unavailable. Try again or enter your address manually.');
    },{enableHighAccuracy:true,timeout:12000,maximumAge:0});
  }
  function hide(){
    request.current++;setBusy(false);setPoint(null);
    setMessage('Use your exact current location to preview it on a map.');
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
