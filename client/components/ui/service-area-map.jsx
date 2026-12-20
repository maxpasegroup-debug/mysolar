import {useEffect,useEffectEvent,useRef,useState} from 'react';
import {Button} from '@heroui/react';
import {LocateFixed,Minus,Plus} from 'lucide-react';

// Capture a drag only when it starts inside the radius. Outside the circle
// Leaflet still owns panning. Keep the original grab offset as the pin moves.
function enableDrag({map,circle,pin},move){
  const canvas=map.getContainer();
  const controller=new AbortController();
  const options={capture:true,signal:controller.signal};
  let drag,ignoreClick=false;
  const point=event=>map.mouseEventToContainerPoint(event);
  function withinMap(position){
    const {x,y}=map.getSize();
    return map.containerPointToLatLng([
      Math.max(12,Math.min(position.x,x-12)),Math.max(12,Math.min(position.y,y-12))
    ]);
  }
  function draw(latlng){
    circle.setLatLng(latlng);
    pin.setLatLng(latlng);
  }
  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0)return;
    ignoreClick=false;
    if(!map.hasLayer(circle))return;
    const start=point(event);
    const origin=circle.getLatLng();
    if(map.distance(origin,map.containerPointToLatLng(start))>circle.getRadius())return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    map.dragging.disable();
    drag={id:event.pointerId,origin,start,offset:map.latLngToContainerPoint(origin).subtract(start)};
  },options);
  canvas.addEventListener('pointermove',event=>{
    if(drag?.id!==event.pointerId)return;
    const current=point(event);
    if(!ignoreClick&&current.distanceTo(drag.start)<4)return;
    ignoreClick=true;
    canvas.classList.add('sa-dragging');
    draw(withinMap(current.add(drag.offset)));
  },options);
  function finish(event){
    if(drag?.id!==event.pointerId)return;
    const {origin}=drag;
    drag=null;
    canvas.classList.remove('sa-dragging');
    map.dragging.enable();
    if(event.type!=='pointerup')draw(origin);
    else if(ignoreClick)move(circle.getLatLng(),true);
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,finish,options);
  canvas.addEventListener('click',event=>{
    if(ignoreClick)event.stopPropagation();
  },options);
  canvas.addEventListener('keydown',event=>{
    const step={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
    if(!event.shiftKey||!step||!map.hasLayer(circle))return;
    event.preventDefault();
    event.stopPropagation();
    const next=withinMap(map.latLngToContainerPoint(circle.getLatLng()).add(step));
    draw(next);
    move(next,true);
  },options);
  return ()=>controller.abort();
}

export function ServiceAreaMap({centre,radius,items,picked,onMove}){
  const host=useRef(null);
  const [view,setView]=useState(null);
  const [offline,setOffline]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let disposed=false,map,resize;
    import('leaflet').then(module=>{
      if(disposed)return;
      const L=module.default||module;
      map=L.map(host.current,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,
        zoomAnimation:false,fadeAnimation:false,zoomSnap:0.25,minZoom:2,maxZoom:19});
      const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,referrerPolicy:'origin',updateWhenIdle:true,keepBuffer:1
      }).on('tileerror',()=>setOffline(true)).on('tileload',()=>setOffline(false));
      const circle=L.circle([0,0],{className:'sa-radius',color:'#15552c',weight:2,fillColor:'#99df4a',fillOpacity:.24});
      const pin=L.circleMarker([0,0],{className:'sa-centre',radius:8,color:'#fff',weight:3,fillColor:'#123d1c',fillOpacity:1,interactive:false});
      const markers=L.layerGroup().addTo(map);
      resize=new ResizeObserver(()=>map.invalidateSize({animate:false}));
      resize.observe(host.current);
      setView({L,map,tiles,circle,pin,markers});
    }).catch(()=>{if(!disposed)setFailed(true);});
    return ()=>{disposed=true;resize?.disconnect();map?.remove();};
  },[]);
  useEffect(()=>{
    if(!view)return;
    const {map,tiles,circle,pin}=view;
    if(!centre){
      circle.remove();pin.remove();
      // Keep the current viewport when editing a query. Give the initial
      // PIN lookup time to finish before requesting country-wide tiles.
      if(map.hasLayer(tiles))return;
      const timer=setTimeout(()=>{
        map.setView([22.6,79],4,{animate:false});
        tiles.addTo(map);
      },650);
      return ()=>clearTimeout(timer);
    }
    const point=[centre.lat,centre.lon];
    // Keep the user's zoom and map position after dropping the circle.
    if(map.hasLayer(circle)&&circle.getLatLng().equals(point)&&circle.getRadius()===radius)return;
    const firstView=!map.hasLayer(tiles);
    if(firstView)map.setView(point,12,{animate:false});
    pin.setLatLng(point).addTo(map);
    if(radius){
      circle.setLatLng(point).setRadius(radius).addTo(map).bringToBack();
      const fit=()=>map.fitBounds(circle.getBounds(),{padding:[18,18],animate:false,maxZoom:19});
      // Redraw immediately, but avoid fetching a new zoom level per digit.
      if(!firstView){
        const timer=setTimeout(fit,220);
        return ()=>clearTimeout(timer);
      }
      fit();
    }else{
      circle.remove();
      map.panTo(point,{animate:false});
    }
    tiles.addTo(map);
  },[view,centre,radius]);
  const move=useEffectEvent((latlng,dragged=false)=>{
    onMove({lat:latlng.lat,lon:latlng.lng,name:'Map pin'},dragged);
  });
  useEffect(()=>{
    if(!view)return;
    const click=({latlng})=>move(latlng);
    const disableDrag=enableDrag(view,move);
    view.map.on('click',click);
    return ()=>{disableDrag();view.map.off('click',click);};
  },[view]);
  useEffect(()=>{
    if(!view)return;
    view.markers.clearLayers();
    for(const item of items||[]){
      const selected=picked.has(item.name.toLowerCase());
      const label=document.createElement('span');
      label.textContent=item.name;
      view.L.circleMarker([item.lat,item.lon],{className:'sa-dot',radius:selected?5:4,color:'#123d1c',weight:2,
        fillOpacity:1,fillColor:selected?'#b3ed70':'#fff'})
        .bindTooltip(label,{direction:'top'}).addTo(view.markers);
    }
    view.pin.bringToFront();
  },[view,items,picked]);
  return <div className="sa-map">
    <div className="sa-canvas" ref={host} role="region" aria-label="Map of the service radius. Use Shift and arrow keys to move the circle."/>
    {view&&<div className="sa-map-tools">
      <Button isIconOnly type="button" size="sm" aria-label="Zoom in" onPress={()=>view.map.zoomIn()}><Plus size={16}/></Button>
      <Button isIconOnly type="button" size="sm" aria-label="Zoom out" onPress={()=>view.map.zoomOut()}><Minus size={16}/></Button>
      {centre&&radius>0&&<Button isIconOnly type="button" size="sm" aria-label="Show entire radius"
        onPress={()=>view.map.fitBounds(view.circle.getBounds(),{padding:[18,18],animate:false})}><LocateFixed size={16}/></Button>}
    </div>}
    {(offline||failed)&&<span className="sa-map-note">Map unavailable. Area search still works.</span>}
    <span className="sa-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
      {' · '}<a href="/assets/location-data.html" target="_blank" rel="noreferrer">Location data</a></span>
  </div>;
}
