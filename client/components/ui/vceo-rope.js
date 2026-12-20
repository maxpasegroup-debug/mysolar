const mix=(a,b,t)=>a+(b-a)*t;
const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
const smooth=t=>t*t*(3-2*t);

// A taut string with pinned ends. Only transverse motion needs simulating:
// the length hanging above the hand is paid out as she slides.
export function hangingRope(anchor,grip) {
  const count=16;
  const x=Array.from({length:count+1},(_,i)=>mix(anchor,grip,i/count));
  const velocity=new Float64Array(count+1);
  return {
    pluck(px,py,dx,height) {
      if (height<50 || py<0 || py>height) return;
      for (let i=1;i<count;i++) {
        const distance=Math.hypot(px-x[i],py-height*i/count);
        if (distance<48) velocity[i]+=clamp(dx*24,-360,360)*(1-distance/48);
      }
    },
    advance(seconds,handX,height) {
      // Substeps keep the spring stable even after a dropped animation frame.
      const elapsed=clamp(seconds,0,.06);
      const steps=Math.max(1,Math.ceil(elapsed*160));
      const dt=elapsed/steps;
      const damping=Math.exp(-6*dt);
      x[count]=handX;
      for (let step=0;step<steps;step++) {
        for (let i=1;i<count;i++) {
          const acceleration=4800*(x[i-1]+x[i+1]-2*x[i]);
          velocity[i]=(velocity[i]+acceleration*dt)*damping;
        }
        for (let i=1;i<count;i++) x[i]+=velocity[i]*dt;
      }
      const dy=height/count;
      let path='M'+anchor+' 0';
      for (let i=1;i<count;i++) {
        path+=' Q'+x[i]+' '+i*dy+' '+(x[i]+x[i+1])/2+' '+(i+.5)*dy;
      }
      return path+' L'+handX+' '+height;
    }
  };
}

function pose(node) {
  const box=node.getBoundingClientRect();
  return {x:box.left+box.width/2,y:box.top+box.height/2,height:box.height,angle:0};
}

function jointAngle(node) {
  const style=getComputedStyle(node);
  const matrix=new DOMMatrixReadOnly(style.transform==='none' ? undefined : style.transform);
  return Math.atan2(matrix.b,matrix.a)*180/Math.PI+(parseFloat(style.rotate)||0);
}

export function moveMascot({carrier,stage,home,headingHost,destination,onPosition}) {
  if (carrier.parentNode===destination) return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const events=new AbortController();
  let frame=0;
  function cancel() {
    cancelAnimationFrame(frame);
    events.abort();
  }
  function settle() {
    cancel();
    carrier.removeAttribute('style');
    const slot=destination.isConnected ? destination : home;
    slot.append(carrier);
    stage.hidden=true;
    onPosition(slot===home ? 'home' : 'input');
  }

  const from=pose(carrier);
  const to=pose(destination);
  if (reduced.matches || !from.height || !to.height) return settle();
  // A quick clear, blur or second keypress can reverse a trip before it lands.
  // Recover the current scale and tilt without including the rotated corners.
  if (carrier.parentNode===stage) {
    const matrix=new DOMMatrixReadOnly(getComputedStyle(carrier).transform);
    from.height=parseFloat(carrier.style.height)*Math.hypot(matrix.a,matrix.b);
    from.angle=Math.atan2(matrix.b,matrix.a)*180/Math.PI;
  }
  const distance=Math.hypot(to.x-from.x,to.y-from.y);
  if (distance<4) return settle();
  const down=destination!==home;
  const duration=clamp(Math.sqrt(distance)*(down ? 39 : 24),260,down ? 1080 : 680);
  const direction=getComputedStyle(home).direction==='rtl' ? -1 : 1;
  const swing=direction*Math.min(48,distance*.085,innerWidth*.075);
  const width=to.height*1020/1260;
  const hand=carrier.querySelector('.vc-mascot-hand');
  const armStart=jointAngle(hand.parentElement);
  const wristStart=jointAngle(hand);
  const mascot=hand.ownerSVGElement;
  const cord=stage.querySelector('path');
  const knot=stage.querySelector('.vc-rope-end');
  const anchor=home.getBoundingClientRect().right-8;
  const headerBottom=headingHost.getBoundingClientRect().bottom;
  const rope=hangingRope(anchor,from.x+from.height*.32);
  let gripY=0;
  let pointerX=null;
  const options={passive:true,signal:events.signal};
  window.addEventListener('pointermove',event=>{
    if (pointerX!==null) rope.pluck(event.clientX,event.clientY,event.clientX-pointerX,gripY);
    pointerX=event.clientX;
  },options);
  reduced.addEventListener('change',settle,options);

  stage.hidden=false;
  onPosition('flight');
  stage.append(carrier);
  carrier.style.width=width+'px';
  carrier.style.height=to.height+'px';
  const start=performance.now();
  let previous=start;
  function draw(now) {
    const t=clamp((now-start)/duration,0,1);
    if (t===1 || !destination.isConnected) return settle();
    // Re-measure for wrapping drafts, mobile keyboards and viewport changes.
    const end=pose(destination);
    const travel=clamp((t-.07)/.79,0,1);
    const progress=down ? smooth(travel**1.35) : smooth(travel);
    const arc=Math.sin(Math.PI*progress);
    const bounce=Math.sin(Math.PI*clamp((t-.82)/.18,0,1));
    const height=mix(from.height,end.height,progress);
    const x=mix(from.x,end.x,progress)+swing*arc;
    const y=mix(from.y,end.y,progress)-(down ? 1 : -1)*bounce*height*.044;
    const angle=from.angle*(1-progress)+direction*(arc*7*Math.cos(Math.PI*travel)-bounce*2);
    const reach=smooth(clamp(t/.21,0,1));
    const rest=smooth(clamp((t-.8)/.2,0,1));
    const grip=reach*(1-rest);
    carrier.style.transform='translate3d('+(x-width/2)+'px,'+(y-to.height/2)+'px,0) rotate('+angle+'deg) scale('+height/to.height+')';
    // Pick up from the current pose, even in the middle of a spoken gesture.
    const reading=down && mascot.dataset.reading==='true';
    const armEnd=reading ? 86+(parseFloat(mascot.style.getPropertyValue('--speech-arm'))||0) : 0;
    const wristEnd=reading ? 14+(parseFloat(mascot.style.getPropertyValue('--speech-wrist'))||0) : 0;
    carrier.style.setProperty('--reach',(armStart*(1-reach)-18*grip+armEnd*rest)+'deg');
    carrier.style.setProperty('--grip',(wristStart*(1-reach)+wristEnd*rest)+'deg');

    // Use the actual palm after the shoulder, body and viewport transforms.
    const matrix=hand.getScreenCTM();
    if (!matrix) return settle();
    const palm=new DOMPoint(1018,455).matrixTransform(matrix);
    // Let go on landing. The loose end springs back behind the header.
    const release=down ? smooth(clamp((t-.86)/.14,0,1)) : 0;
    gripY=mix(palm.y,headerBottom,release);
    const gripX=mix(palm.x,anchor,release);
    const tail=height*.29;
    const sway=Math.sin(t*Math.PI*3)*tail*.22;
    const endX=gripX+tail*.62+sway;
    const endY=gripY+tail;
    const line=rope.advance((now-previous)/1000,gripX,gripY);
    cord.setAttribute('d',line+' q'+(tail*.65)+' '+(tail*.24)+' '+(endX-gripX)+' '+tail);
    knot.setAttribute('transform','translate('+endX+' '+endY+') rotate('+(-sway)+')');
    const cover=smooth(clamp((palm.y-headerBottom)/40,0,1));
    cord.ownerSVGElement.style.clipPath='inset('+headerBottom*cover+'px 0 0)';
    cord.ownerSVGElement.style.opacity=grip;
    previous=now;
    frame=requestAnimationFrame(draw);
  }
  draw(start);
  return cancel;
}
