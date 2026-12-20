// Coordinates in the original 736px cottage illustration. The crown, two
// side branches and garden stems have different inertia in the same gust.
const size=736;
const smooth=t=>{
  const k=Math.max(0,Math.min(1,t));
  return k*k*(3-2*k);
};

export function gardenWind() {
  const limbs=[
    {delay:.32,stiffness:19,drag:4.4},
    {delay:0,stiffness:43,drag:6},
    {delay:.68,stiffness:32,drag:5.2},
    {delay:.13,stiffness:95,drag:8}
  ];
  const angles=new Float64Array(limbs.length);
  const speeds=new Float64Array(limbs.length);
  let time=0;
  return elapsed=>{
    // Integrate in small steps. Discard time spent in a background tab.
    const seconds=Math.min(elapsed,.08);
    const steps=Math.max(1,Math.ceil(seconds*120));
    const dt=seconds/steps;
    for (let n=0;n<steps;n++) {
      time+=dt;
      for (let i=0;i<limbs.length;i++) {
        const {delay,stiffness,drag}=limbs[i];
        const t=time-delay;
        const gust=.58*Math.sin(t*1.52)+.24*Math.sin(t*2.63+.7)+.18*Math.sin(t*.63+1.6);
        const rustle=.11*Math.sin(t*5.4+i)+.05*Math.sin(t*8.7);
        const target=gust+rustle;
        speeds[i]+=(stiffness*(target-angles[i])-drag*speeds[i])*dt;
        angles[i]+=speeds[i]*dt;
      }
    }
    return angles;
  };
}

// Flexibility increases towards the tips. Pin both roof slopes, the
// chimney and the ground, even where foliage touches the masonry.
export function gardenBend(x,y,[crown,left,right,stems]) {
  if (y>520) {
    const edge=smooth((Math.abs(x-372)-210)/83);
    const lean=4.8*edge*smooth((655-y)/100)*stems;
    return [lean,lean*.12];
  }
  if (x<222 && y>325) {
    const tip=smooth(Math.max((193-x)/44,(373-y)/32))*smooth((457-y)/64);
    return [tip*5*stems,tip*2*stems];
  }
  const slope=267+1.1*Math.abs(x-366)-y;
  const chimney=Math.max(416-x,x-469,248-y);
  const free=smooth(Math.min(slope,chimney)/54)*smooth((465-y)/90);
  const height=smooth((333-y)/265);
  const west=smooth((369-x)/118)*smooth((375-y)/115);
  const east=smooth((x-456)/132)*smooth((y-158)/142);
  const bend=height*crown;
  return [
    free*(16*bend+7*west*left+8*east*right),
    free*(bend*(x-403)*.032-4*west*left+5*east*right+1.8*bend*bend)
  ];
}

const cell=8;
// Only resample the small patches with flexible branches. Interpolate the
// shifts between joints so adjacent leaves stay joined, including in a gust.
function sway(pixels,frame,wind) {
  const stride=size*4;
  for (const [x0,y0,x1,y1] of patches) {
    for (let y=y0;y<y1;y+=cell) {
      let top=gardenBend(x0,y,wind),bottom=gardenBend(x0,y+cell,wind);
      for (let x=x0;x<x1;x+=cell) {
        const a=top,b=bottom;
        top=gardenBend(x+cell,y,wind);
        bottom=gardenBend(x+cell,y+cell,wind);
        if (!(a[0]||b[0]||top[0]||bottom[0])) continue;
        for (let j=0;j<cell;j++) {
          const t=j/cell;
          const dx=a[0]+(b[0]-a[0])*t,dy=a[1]+(b[1]-a[1])*t;
          const du=1-(top[0]+(bottom[0]-top[0])*t-dx)/cell;
          const dv=-(top[1]+(bottom[1]-top[1])*t-dy)/cell;
          let u=x-dx,v=y+j-dy,out=((y+j)*size+x)*4;
          for (let i=0;i<cell;i++,u+=du,v+=dv,out+=4) {
            const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
            const p=(iy*size+ix)*4;
            for (let c=p;c<p+4;c++) {
              const upper=pixels[c]+(pixels[c+4]-pixels[c])*fx;
              const lower=pixels[c+stride]+(pixels[c+stride+4]-pixels[c+stride])*fx;
              frame[out+c-p]=upper+(lower-upper)*fy;
            }
          }
        }
      }
    }
  }
}

const patches=[[216,48,648,472],[104,320,216,472],[8,520,176,656],[576,520,720,656]];

function paintGarden(canvas,image) {
  const ctx=canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(image,0,0,size,size);
  const original=ctx.getImageData(0,0,size,size);
  const pixels=original.data;
  // Fade the warm paper through to the actual dashboard surface. Protect
  // the pale walls, chimney and stepping stones from the paper mask.
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const p=(y*size+x)*4;
      if ((y>278+Math.abs(x-366)*1.13 && x>211 && x<508 && y<601) ||
          (x>422 && x<464 && y>264 && y<393) || (y>=601 && y<666 && x>310 && x<423)) continue;
      const ink=Math.max(248-pixels[p],245-pixels[p+1],231-pixels[p+2]);
      pixels[p+3]=255*smooth((ink-12)/48);
    }
  }
  ctx.putImageData(original,0,0);
  const frame=new ImageData(pixels.slice(),size,size);
  return wind=>{
    if (!wind) return ctx.putImageData(original,0,0);
    sway(pixels,frame.data,wind);
    for (const [x,y,endX,endY] of patches) ctx.putImageData(frame,0,0,x,y,endX-x,endY-y);
  };
}

export function animateCottage(canvas) {
  const image=new Image();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const advance=gardenWind();
  let draw,raf=0,last=0,visible=true,paused=false;
  function tick(now) {
    const elapsed=now-last;
    if (elapsed>=1000/30-1) {
      draw(advance(elapsed/1000));
      last=now;
    }
    raf=requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(raf);
    if (!draw) return;
    if (reduced.matches) draw(null);
    else if (!document.hidden && !paused && visible) {
      last=performance.now();
      raf=requestAnimationFrame(tick);
    }
  }
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    update();
  });
  observer.observe(canvas);
  reduced.addEventListener('change',update);
  document.addEventListener('visibilitychange',update);
  image.onload=()=>{
    draw=paintGarden(canvas,image);
    if (draw) canvas.dataset.ready='true';
    update();
  };
  image.src='/assets/ummukulsu-cottage.png';
  return {
    pause(value) {paused=value;update();},
    dispose() {
      image.onload=null;
      cancelAnimationFrame(raf);
      observer.disconnect();
      reduced.removeEventListener('change',update);
      document.removeEventListener('visibilitychange',update);
    }
  };
}
