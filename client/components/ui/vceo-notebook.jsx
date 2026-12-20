import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {getImageProps} from 'next/image';

const {props:portrait}=getImageProps({
  src:'/assets/ummukulsu-notes.png',width:320,height:342,alt:''
});

// Capture the very first edit, which starts the trip from the header. Focusing
// an existing draft, dictation and moving the caret don't count as writing.
export function useNoteTaking(field,atInput,reading,landed) {
  const [editing,setEditing]=useState(false);
  const [ready,setReady]=useState(false);
  const active=editing && ready && atInput && landed && !reading;
  useEffect(()=>{
    let timeout;
    function pause() { setEditing(false); }
    function extend() {
      clearTimeout(timeout);
      // The first stroke waits for both the landing and the image load.
      if (active) timeout=setTimeout(pause,1550);
    }
    function input(event) {
      if (event.target!==field.current || reading) return;
      setEditing(Boolean(field.current.value.trim()));
      extend();
    }
    if (!atInput || reading) pause();
    else extend();
    document.addEventListener('input',input,true);
    document.addEventListener('visibilitychange',pause);
    return ()=>{
      clearTimeout(timeout);
      document.removeEventListener('input',input,true);
      document.removeEventListener('visibilitychange',pause);
    };
  },[field,active,atInput,reading]);
  // Keep the optimized sprite available after the first use.
  return useMemo(()=>editing || ready ? {active,onReady:setReady} : null,[active,editing,ready]);
}

// The marks are decorative. No draft text is copied into the artwork.
const lines=[
  'M692 792 q18 -28 11 -6 t18 -5 q12 -20 8 -1 t14 0 q24 -24 14 -3 t20 -3 l20 -4',
  'M705 815 q12 -24 11 -11 t18 -4 q24 -27 10 -3 t21 -4 q7 -10 9 0 t35 -3'
];

function write(hand,ink) {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const paths=Array.from(ink.children);
  const lengths=paths.map(path=>path.getTotalLength());
  let frame,start;
  function draw(now) {
    start??=now;
    const elapsed=now-start;
    const row=Math.floor(elapsed/760)%paths.length;
    const t=(elapsed%760)/760;
    const progress=Math.min(1,t/.78);
    const point=paths[row].getPointAtLength(lengths[row]*progress);
    // Lift the lead clear of the page between lines. Rotate around the nib so
    // the pencil always meets the newest stroke, even at a low frame rate.
    const lift=(t-.78)/.22;
    if (lift>0) {
      const next=paths[(row+1)%paths.length].getPointAtLength(0);
      const ease=lift*lift*(3-2*lift);
      point.x+=(next.x-point.x)*ease;
      point.y+=(next.y-point.y)*ease-30*Math.sin(Math.PI*lift);
    }
    const angle=(741-point.x)*.13+3*Math.sin(elapsed/37);
    hand.setAttribute('transform','translate('+(point.x-741)+' '+(point.y-803)+') rotate('+angle+' 741 803)');
    paths.forEach((path,index)=>path.style.strokeDashoffset=index<row ? 0 : index===row ? 1-progress : 1);
    frame=requestAnimationFrame(draw);
  }
  function reset() {
    cancelAnimationFrame(frame);
    start=undefined;
    hand.removeAttribute('transform');
    paths.forEach(path=>path.style.removeProperty('stroke-dashoffset'));
    if (!reduced.matches) frame=requestAnimationFrame(draw);
  }
  reduced.addEventListener('change',reset);
  reset();
  return ()=>{
    reduced.removeEventListener('change',reset);
    cancelAnimationFrame(frame);
  };
}

export function Notebook({active,onReady}) {
  const id=useId();
  const hand=useRef(null);
  const ink=useRef(null);
  useEffect(()=>{
    if (active) return write(hand.current,ink.current);
  },[active]);
  return <g className="vc-mascot-notebook">
    <defs>
      <image id={id} width="1213" height="1296" href={portrait.src} onLoad={()=>onReady(true)}/>
      {/* Replace the resting hand with the hand supporting the book. Keep
          the head, brooch and feet from the same portrait throughout. */}
      <clipPath id={id+'-book'}>
        <path d="M230 937Q291 794 483 742L733 722L747 759L822 764L902 841
          Q914 859 894 860L826 864L702 908L598 1020L472 1103L308 1084Z"/>
      </clipPath>
      <clipPath id={id+'-pen'}>
        <path d="M741 803L755 750L776 717Q750 688 799 676L867 572
          C881 551 914 579 895 596L846 674C899 631 951 677 957 723
          C961 772 934 811 894 824L837 774Q814 781 804 773
          L790 761L779 773Z"/>
      </clipPath>
      <linearGradient id={id+'-paper'} x2=".15" y2="1">
        <stop stopColor="#f5d9bb"/><stop offset=".45" stopColor="#fff0dc"/>
        <stop offset="1" stopColor="#fffaf0"/>
      </linearGradient>
    </defs>
    <use href={'#'+id} clipPath={'url(#'+id+'-book)'}/>
    <path d="M656 788Q691 752 820 762L879 825Q736 805 687 849Z" fill={'url(#'+id+'-paper)'}/>
    <g ref={ink} fill="none" stroke="#865037" strokeWidth="5" strokeLinecap="round">
      {lines.map(d=><path key={d} d={d} pathLength="1" strokeDasharray="1"/>)}
    </g>
    <g ref={hand} className="vc-mascot-pencil">
      <ellipse cx="746" cy="804" rx="15" ry="4" fill="#8e482d" opacity=".18"/>
      <use href={'#'+id} clipPath={'url(#'+id+'-pen)'}/>
    </g>
  </g>;
}
