import {flowerGesture} from './vceo-flower.js';

// Eight counts: alternate toe taps, pump the arms twice, then lift both
// hands for the hop. Positions are in the existing portrait's SVG units.
const wave=beats=>Math.cos(2*Math.PI*beats);
const clamp=x=>Math.min(1,Math.max(0,x));
export function dancePose(count,strength) {
  const side=wave((count-.12)/2);
  const accent=(1-wave(count/8))/2;
  const pump=wave(count-.18);
  const lift=Math.max(0,-wave((count-.5)/4))**4;
  const air=Math.max(0,-wave(count))**2*lift;
  const tap=clamp((Math.abs(side)-.15)/.85)*strength;
  const drop=wave(count-.07)*strength;
  return {
    x:side*strength*29,y:15*drop-44*air*strength,
    lean:side*strength*(3+accent),hop:air*strength,
    left:side>0 ? tap : 0,right:side<0 ? tap : 0,
    nod:13*strength*wave(count-.16),tilt:8+strength*(6*wave((count-.28)/2)+3*pump),
    look:strength*9*wave((count+.13)/2),
    arm:86-strength*Math.min(94,47+32*side+accent*13+lift*28-10*pump),
    wrist:14+strength*(21*wave(count-.32)-14),
    reach:strength*Math.min(.77,.37-.22*side+.1*accent+.27*lift+.07*pump),
    pulse:strength*(1+drop)/2
  };
}

export function animateDance(svg,tempo) {
  const part=name=>svg.querySelector('.vc-mascot-'+name);
  const stance=part('stance'),head=part('head'),gaze=part('gaze');
  const left=part('step-left'),right=part('step-right'),lining=part('lining'),shadow=svg.querySelector(':scope > ellipse');
  const arm=part('arm'),hand=part('hand'),sleeve=flowerGesture(svg,true);
  const halo=svg.closest('.vc-call-body').querySelector('.vc-call-halo');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let frame,previous,period,count,strength;
  function draw(now) {
    const beat=tempo.current;
    if (!beat || reduced.matches) return;
    const elapsed=Math.max(0,now-previous);
    previous=now;
    // Follow changes of tempo gradually, correcting phase by taking the
    // shortest path to the nearest beat. Never jump to another pose.
    period+=(beat.period-period)*clamp(elapsed/600);
    count+=elapsed/period;
    const error=(now-beat.at)/beat.period-count;
    count+=(error-Math.round(error))*clamp(elapsed/300);
    const target=clamp((1200-beat.quiet)/800);
    strength+=Math.sign(target-strength)*Math.min(Math.abs(target-strength),elapsed/380);
    const p=dancePose(count,strength);
    // Read the joint geometry before writing any transforms for this frame.
    if (sleeve.ready()) sleeve.draw(p.reach,0);
    stance.style.transform=`translate(${p.x}px,${p.y}px) rotate(${p.lean}deg)`;
    lining.style.transform=stance.style.transform;
    head.style.transform=`translateY(${p.nod}px) rotate(${p.tilt}deg)`;
    gaze.style.transform=`translate(${p.look}px,3px)`;
    arm.style.transform=`rotate(${p.arm}deg)`;
    hand.style.transform=`rotate(${p.wrist}deg)`;
    left.style.transform=`translate(${-29*p.left}px,${-28*p.left-45*p.hop}px) rotate(${11*p.left}deg)`;
    right.style.transform=`translate(${29*p.right}px,${-28*p.right-45*p.hop}px) rotate(${-11*p.right}deg)`;
    shadow.style.transform=`scaleX(${1+.04*p.pulse-.18*p.hop})`;
    halo.style.setProperty('--pulse',p.pulse.toFixed(3));
    frame=requestAnimationFrame(draw);
  }
  function stop() {
    cancelAnimationFrame(frame);
    sleeve.rest();
    for (const node of [stance,head,gaze,arm,hand,left,right,lining,shadow]) node.style.removeProperty('transform');
    halo.style.removeProperty('--pulse');
  }
  function run() {
    if (reduced.matches || !tempo.current) return stop();
    previous=performance.now();
    strength=0;
    period=tempo.current.period;
    count=(previous-tempo.current.at)/period;
    frame=requestAnimationFrame(draw);
  }
  reduced.addEventListener('change',run);
  run();
  return ()=>{reduced.removeEventListener('change',run);stop();};
}
