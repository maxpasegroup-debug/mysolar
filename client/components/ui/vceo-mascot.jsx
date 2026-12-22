import {memo, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {getImageProps} from 'next/image';
import {animateSpeech,idleBlinks,mouthPath,speechMotion} from './vceo-lips.js';
import {Notebook,useNoteTaking} from './vceo-notebook.jsx';
import {moveMascot} from './vceo-rope.js';
import {animateDance} from './vceo-dance.js';

const {props:portrait}=getImageProps({
  src:'/assets/ummukulsu-empty.png',width:320,height:342,alt:''
});
const {props:largePortrait}=getImageProps({
  src:'/assets/ummukulsu-empty.png',width:540,height:577,alt:''
});
const {props:frontPortrait}=getImageProps({
  src:'/assets/ummukulsu-front.png',width:540,height:540,alt:''
});
const {props:fabric}=getImageProps({
  src:'/assets/ummukulsu-fabric.png',width:320,height:342,alt:''
});

// Textareas don't expose a caret rectangle. Measure the wrapping in a temporary
// mirror, including the trailing line break and any scroll in a long draft.
function caretPoint(field) {
  const box=field.getBoundingClientRect();
  const style=getComputedStyle(field);
  const position=field.selectionDirection==='backward' ? field.selectionStart : field.selectionEnd;
  const mirror=document.createElement('div');
  mirror.setAttribute('aria-hidden','true');
  Object.assign(mirror.style,{
    position:'fixed',left:0,top:0,visibility:'hidden',pointerEvents:'none',
    width:field.clientWidth+'px',font:style.font,lineHeight:style.lineHeight,
    letterSpacing:style.letterSpacing,direction:style.direction,whiteSpace:'pre-wrap',
    overflowWrap:'break-word',wordBreak:style.wordBreak,tabSize:style.tabSize
  });
  const marker=document.createElement('span');
  marker.textContent=field.value.slice(position)||'\u200b';
  mirror.append(field.value.slice(0,position),marker);
  document.body.append(mirror);
  const first=marker.getClientRects()[0];
  const x=box.left+(style.direction==='rtl' ? first.right : first.left)-field.scrollLeft;
  const y=box.top+first.top+first.height/2-field.scrollTop;
  mirror.remove();
  return {x,y:Math.max(box.top,Math.min(box.bottom,y))};
}

function focusPose(svg,x,y,turn,arm,wrist) {
  svg.style.setProperty('--look-x',x+'px');
  svg.style.setProperty('--look-y',y+'px');
  svg.style.setProperty('--head-turn',turn+'deg');
  svg.style.setProperty('--head-nod',Math.max(-3,y*1.25)+'px');
  svg.style.setProperty('--rest-arm',arm+'deg');
  svg.style.setProperty('--rest-wrist',wrist+'deg');
}

function useMascotGaze(root,{field,atInput,landing,reading,faceForward,tracking}) {
  useEffect(()=>{
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const svg=root.current;
    if (faceForward) {
      focusPose(svg,0,0,0,86,14);
      return;
    }
    let frame=0,timer=0;
    let target=null;
    let towardChat=Math.random()<.5;
    function later(action,delay) {
      clearTimeout(timer);
      if (!reduced.matches && !document.hidden) timer=setTimeout(action,delay);
    }
    // Brief glances have destinations in the scene. Return to the reader or
    // the insertion point instead of staring at the last mouse coordinate.
    function glance() {
      if (towardChat) focusPose(svg,10,atInput ? -7 : 7,atInput ? -7 : 4,46,-20);
      else focusPose(svg,-12,10,10,86,14);
      towardChat=!towardChat;
      later(rest,550+Math.random()*430);
    }
    function rest() {
      if (atInput && !reading && document.activeElement===field.current) {
        aim('caret');
      } else {
        focusPose(svg,-5+Math.random()*4,3,2,86,14);
        later(glance,reading ? 1070+Math.random()*850 : 2000+Math.random()*2300);
      }
    }
    function update() {
      frame=0;
      const caret=target==='caret';
      const point=caret ? field.current && caretPoint(field.current) : target;
      if (!point) return rest();
      const box=(atInput && landing.current ? landing.current : svg).getBoundingClientRect();
      if (tracking) {
        if (!box.width) return;
        // Ease into the limits of the eye sockets, even near a screen edge.
        const x=Math.tanh((point.x-box.left-box.width*.52)/Math.max(120,innerWidth*.35));
        const y=Math.tanh((point.y-box.top-box.height*.29)/Math.max(110,innerHeight*.4));
        focusPose(svg,x*16,y*12,x*11,82-x*10,8);
        return;
      }
      const clamp=n=>Math.max(-1,Math.min(1,n));
      const rangeX=atInput && field.current ? Math.max(180,field.current.clientWidth*.85) : innerWidth*.55;
      const x=clamp((point.x-box.left-box.width*.52)/rangeX);
      const y=clamp((point.y-box.top-box.height*.3)/(atInput ? 120 : innerHeight*.72));
      focusPose(svg,x*13,y*10,x*5+y*7,caret ? 72-x*20 : 82-x*12,caret ? -14 : 8);
      if (caret && atInput && !reading) later(glance,1800+Math.random()*1000);
      else later(rest,reading ? 850 : 1550);
    }
    function aim(next) {
      clearTimeout(timer);
      target=next;
      if (!frame) frame=requestAnimationFrame(update);
    }
    function followPointer(event) {
      if (!reduced.matches && event.pointerType!=='touch') aim({x:event.clientX,y:event.clientY});
    }
    function followCaret(event) {
      if (!reduced.matches && event.target===field.current) aim('caret');
    }
    function reset() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame=0;
      if (!reduced.matches && !document.hidden) rest();
    }
    const events=new AbortController();
    const options={signal:events.signal,passive:true};
    window.addEventListener('pointermove',followPointer,options);
    document.documentElement.addEventListener('pointerleave',reset,options);
    window.addEventListener('blur',reset,options);
    document.addEventListener('visibilitychange',reset,options);
    reduced.addEventListener('change',reset,options);
    if(field) {
      for (const name of ['input','selectionchange','focusin','scroll']) {
        document.addEventListener(name,followCaret,{...options,capture:true});
      }
    }
    reset();
    return ()=>{
      events.abort();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  },[root,field,atInput,landing,reading,faceForward,tracking]);
}

export function SupportMascot({onPortrait}) {
  const root=useRef(null);
  useMascotGaze(root,{tracking:true});
  return <UmmukulsuMascot root={root} onPortrait={onPortrait}/>;
}

// Keep a single portal target throughout the trip. Moving its container leaves
// the SVG, its clip paths and the audio-driven mouth animation mounted.
export function MascotJourney({headingHost,welcome,onPortrait,landing,field,atInput,reading,lipSource}) {
  const id=useId();
  const header=useRef(null);
  const root=useRef(null);
  const stage=useRef(null);
  const [carrier]=useState(()=>document.createElement('div'));
  const [position,setPosition]=useState('home');
  const faceForward=Boolean(welcome && !atInput && position==='home');
  const notes=useNoteTaking(field,atInput,reading,position==='input');
  useMascotGaze(root,{field,atInput,landing,reading,faceForward});
  useLayoutEffect(()=>{
    carrier.className='vc-mascot-carrier';
    return ()=>carrier.remove();
  },[carrier]);
  useLayoutEffect(()=>{
    const home=welcome ? welcome.current : header.current;
    return moveMascot({carrier,stage:stage.current,home,headingHost,
      destination:atInput && landing.current ? landing.current : home,onPosition:setPosition});
  },[carrier,headingHost,welcome,atInput,landing]);

  return <>
    {!welcome && createPortal(<div className="vc-mascot-home" data-away={atInput} aria-hidden="true">
      <div ref={header} className="vc-mascot-slot"/>
    </div>,headingHost)}
    {createPortal(<div ref={stage} className="vc-mascot-flight" hidden aria-hidden="true">
      <svg width="100%" height="100%" fill="none" strokeLinecap="round" focusable="false">
        <defs><path id={id}/></defs>
        <use href={'#'+id} stroke="#371e0c" strokeOpacity=".14" strokeWidth="6" transform="translate(1 2)"/>
        <use href={'#'+id} stroke="#67301c" strokeWidth="5.5"/>
        <use href={'#'+id} stroke="#e4a041" strokeWidth="4"/>
        <use href={'#'+id} stroke="#ffe5a2" strokeWidth="3" strokeDasharray="1 5"/>
        <g className="vc-rope-end">
          <path d="M-2 0Q-2 5-5 12Q0 14 5 12Q2 5 2 0" fill="#ae3328"/>
          <rect x="-4" y="-3" width="8" height="6" rx="2" fill="#ffc95d" stroke="#984e22"/>
        </g>
      </svg>
    </div>,document.body)}
    {createPortal(<UmmukulsuMascot root={root} reading={reading} lipSource={lipSource} notes={notes}
      onPortrait={onPortrait} faceForward={faceForward}/>,carrier)}
  </>;
}

export function VoiceMascot({reading,lipSource,tempo}) {
  const root=useRef(null);
  useMascotGaze(root,{reading});
  useLayoutEffect(()=>{
    if (tempo) return animateDance(root.current,tempo);
  },[tempo]);
  return <UmmukulsuMascot root={root} reading={reading} lipSource={lipSource} dancing={Boolean(tempo)} large/>;
}

function Eyelids({root,source,front=false}) {
  const id=useId();
  useEffect(()=>{
    if (!source) return idleBlinks(root.current);
  },[root,source]);
  return <g className="vc-mascot-blink" opacity="0">
    <defs>
      <radialGradient id={id+'-lid'} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="87">
        <stop stopColor="#ffbb8b"/><stop offset=".77" stopColor="#ffcc9f"/>
        <stop offset="1" stopColor="#ffcd9f" stopOpacity="0"/>
      </radialGradient>
      <g id={id+'-blink'}>
        <path className="vc-mascot-lids" fill={'url(#'+id+'-lid)'} fillRule="evenodd"/>
        <path className="vc-mascot-lash" stroke="#31160e" strokeWidth="8" strokeLinecap="round" fill="none"/>
      </g>
    </defs>
    <use href={'#'+id+'-blink'} transform={front ? 'translate(518 388) scale(1.12 1)' : 'translate(537 381) rotate(-22)'}/>
    <use href={'#'+id+'-blink'} transform={front ? 'translate(750 388) scale(1.12 1)' : 'translate(756 300) rotate(-28) scale(.72 1)'}/>
  </g>;
}

function TalkingMouth({source,nextAdjustment,front=false}) {
  const id=useId();
  const lips=useRef(null);
  const [motion]=useState(()=>speechMotion(Math.random,nextAdjustment));
  useEffect(()=>animateSpeech(lips.current,source,motion),[source,motion]);
  return <g className="vc-mascot-mouth" transform={front ? 'translate(635 446) scale(.9)' : 'translate(683 379) rotate(-19)'}>
    <defs>
      <radialGradient id={id+'-skin'}>
        <stop stopColor={front ? '#fbc49e' : '#ffc99b'}/>
        <stop offset=".8" stopColor={front ? '#fcc59f' : '#ffcc9f'}/>
        <stop offset="1" stopColor={front ? '#fcc59f' : '#ffcd9f'} stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id+'-smile'} x2="0" y2="1">
        <stop stopColor="#4d0000"/><stop offset=".65" stopColor="#720304"/><stop offset="1" stopColor="#bb2118"/>
      </linearGradient>
      <radialGradient id={id+'-pink'} cx=".48" cy=".7" r=".7">
        <stop stopColor="#ff9a8e"/><stop offset=".75" stopColor="#ff6159"/><stop offset="1" stopColor="#ce3023"/>
      </radialGradient>
      <clipPath id={id+'-inside'}><use href={'#'+id+'-lips'}/></clipPath>
    </defs>
    <ellipse cy={front ? 14 : 24} rx={front ? 62 : 77} ry={front ? 32 : 54} fill={'url(#'+id+'-skin)'}/>
    <path ref={lips} id={id+'-lips'} d={mouthPath(0,0)} fill={'url(#'+id+'-smile)'}
      stroke="#d65b30" strokeOpacity=".55" strokeWidth="2.5"/>
    <g clipPath={'url(#'+id+'-inside)'}>
      <ellipse cx="-5" cy="52" rx="33" ry="21" fill={'url(#'+id+'-pink)'}/>
    </g>
  </g>;
}

// Blender rendered one continuous shoulder, elbow, wrist and finger movement.
// Select whole frames from the 12 × 8 sheet and hold the resting frame between
// greetings. The animation runs on the browser clock without React updates.
const waveDuration=18000;
const waveFrames=Array.from({length:96},(_,i)=>({
  offset:i/(30*waveDuration/1000),easing:'steps(1,end)',
  transform:'translate(' + (-(i%12)*512) + 'px,' + (-Math.floor(i/12)*688) + 'px)'
}));
waveFrames.push({...waveFrames.at(-1),offset:1});

function WelcomeArm({visible,onStatus}) {
  const sheet=useRef(null);
  useEffect(()=>{
    if (!visible) return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const animation=sheet.current.animate(waveFrames,{duration:waveDuration,iterations:Infinity});
    function update() {
      if (reduced.matches) animation.cancel();
      else if (document.hidden) animation.pause();
      else animation.play();
    }
    update();
    reduced.addEventListener('change',update);
    document.addEventListener('visibilitychange',update);
    return ()=>{
      animation.cancel();
      reduced.removeEventListener('change',update);
      document.removeEventListener('visibilitychange',update);
    };
  },[visible]);
  return <svg className="vc-welcome-arm" x="684" y="391" width="512" height="688" overflow="hidden">
    <image ref={sheet} width="6144" height="5504" href="/assets/ummukulsu-wave.webp"
      onLoad={()=>onStatus('ready')} onError={()=>onStatus('failed')}/>
  </svg>;
}

// The boots stay on the floor. The hood pivots behind the scarf, carrying
// the lips and eyelids with it.
function WelcomePose({id,root,source,children}) {
  const image='#'+id+'-front';
  const collar='M367 594Q393 562 586 582Q630 594 690 581Q830 563 857 594';
  return <g className="vc-mascot-front" transform="translate(11 39) scale(.94)">
    <defs>
      <clipPath id={id+'-boots'}>
        <path d="M387 1068H819V1254H378V1124Z"/>
      </clipPath>
      <clipPath id={id+'-bonnet'}>
        <path d="M0 0H1254V474H938Q894 552 831 582V608H390L354 581H0Z"/>
      </clipPath>
      <clipPath id={id+'-outfit'}>
        <path d={collar+'Q791 668 741 678L795 738L854 740L880 746H1254V1254H819V1080Q615 1101 386 1081V1254H0V593Z'}/>
      </clipPath>
      <clipPath id={id+'-cape-fold'}>
        <path d="M727 605H849Q879 680 862 754L775 737L729 684Z"/>
      </clipPath>
      <clipPath id={id+'-greeting-arm'}>
        <path d="M740 678Q801 667 858 594L908 542L928 501L953 475H1060V655L871 739Q830 748 797 738Z"/>
      </clipPath>
      <clipPath id={id+'-collar'}>
        <path d={collar+'Q792 679 731 680L612 670Z'}/>
      </clipPath>
    </defs>
    <use className="vc-welcome-boots" href={image} clipPath={'url(#'+id+'-boots)'}/>
    <g className="vc-mascot-stance">
      <g className="vc-welcome-body">
        <path d="M423 545H795L829 628H387Z" fill="#841b0e"/>
        <g className="vc-welcome-head">
          <use href={image} clipPath={'url(#'+id+'-bonnet)'}/>
          <Eyelids root={root} source={source} front/>
          {source && <TalkingMouth source={source} front/>}
        </g>
        {/* The opposite fold of the same cape fills the area behind the sleeve. */}
        <g clipPath={'url(#'+id+'-cape-fold)'}>
          <use href={image} transform="translate(1200 0) scale(-1 1)"/>
        </g>
        <use href={image} clipPath={'url(#'+id+'-outfit)'}/>
        {children ?? <use href={image} clipPath={'url(#'+id+'-greeting-arm)'}/>}
        <use href={image} clipPath={'url(#'+id+'-collar)'}/>
      </g>
    </g>
  </g>;
}

// Keep the original fingers, cuff and petals. Sample the embroidered
// fabric for both sleeve sections and expose the cape underneath the arm.
function FlowerLayers({id}) {
  return <>
    <image className="vc-mascot-fabric" id={id+'-fabric'} width="1213" height="1296"
      href={fabric.src} onLoad={event=>{event.currentTarget.dataset.ready='true';}}/>
    <clipPath id={id+'-scarf'}><ellipse cx="303" cy="469" rx="109" ry="141"/></clipPath>
    <clipPath id={id+'-daisy'}>
      <path d="M225 389Q252 382 269 393L287 367L293 400Q312 390 324 420
        Q356 395 354 426L351 449Q383 442 379 478Q377 498 347 494
        Q370 520 355 543Q375 550 367 578Q343 559 345 545Q332 546 317 524
        Q304 558 281 545L251 568L246 531L237 529L250 502Q226 488 246 463
        Q229 441 257 429Z"/>
    </clipPath>
    <clipPath id={id+'-emerge'}>
      <path className="vc-mascot-fold" d="M-40 970L211 960Q276 852 423 821L600 775V1900H-40Z"/>
    </clipPath>
    <clipPath id={id+'-fingers'}>
      <path d="M327 973C320 929 391 907 414 939L415 972
        Q443 1022 416 1021Q416 1038 397 1033Q388 1040 378 1036Q345 1041 327 973Z"/>
    </clipPath>
    <clipPath id={id+'-thumb'}>
      <path d="M395 930Q410 926 420 942Q450 982 433 985Q424 988 415 972L407 968Z"/>
    </clipPath>
    <linearGradient id={id+'-sleeve-light'}>
      <stop stopColor="#7e2a10" stopOpacity=".64"/><stop offset=".24" stopColor="#d97640" stopOpacity=".2"/>
      <stop offset=".67" stopColor="#ffecd1" stopOpacity=".49"/><stop offset="1" stopColor="#e68845" stopOpacity=".27"/>
    </linearGradient>
    <clipPath id={id+'-rib'}>
      <path d="M299 966C296 915 390 872 423 910Q427 921 424 938L417 939
        C402 900 308 940 327 987Q311 986 299 966Z"/>
    </clipPath>
    <clipPath id={id+'-upper-arm'}>
      <path d="M-67 65C-75 18 -68 -18 -67 -78C-66 -166 68 -166 67 -75
        Q71 -39 68 15Q73 25 68 42C86 171 -65 174 -67 65Z"/>
    </clipPath>
    <clipPath id={id+'-shoulder-edge'}>
      <path d="M0 512H220C210 660 309 684 342 725C403 798 355 833 262 848L128 980H0Z"/>
    </clipPath>
    <clipPath id={id+'-sleeve-root'}>
      <path d="M284 884Q349 839 436 825C428 883 374 897 324 889Z"/>
    </clipPath>
    <filter id={id+'-contact'} colorInterpolationFilters="sRGB" filterUnits="userSpaceOnUse" x="0" y="270" width="560" height="850">
      <feDropShadow dx="6" dy="10" stdDeviation="9" floodColor="#67200a" floodOpacity=".29"/>
    </filter>
    <clipPath id={id+'-forearm'}>
      <path d="M-66 -9Q-74 -50 -71 -107Q-79 -121 -72 -139C-68 -229 77 -229 73 -132L66 -8Q0 12 -66 -9Z"/>
    </clipPath>
    <g id={id+'-material'}>
      <use href={'#'+id+'-fabric'} transform="scale(1.56) translate(-221 -446)"/>
      <rect x="-76" y="-210" width="152" height="365" fill={'url(#'+id+'-sleeve-light)'}/>
    </g>
  </>;
}

const UmmukulsuMascot=memo(function UmmukulsuMascot({root,reading,lipSource,large=false,notes,dancing=false,onPortrait,faceForward=false}) {
  const id=useId();
  const nextAdjustment=useRef(0);
  // Keep all the cutouts on the cached portrait until the larger one loads.
  // Don't paint the eye and mouth overlays in isolation on a cold load.
  const [art,setArt]=useState(null);
  const [frontStatus,setFrontStatus]=useState('loading');
  const [waveStatus,setWaveStatus]=useState('loading');
  const front=faceForward && frontStatus!=='failed';
  const loaded=front ? frontStatus==='ready' && waveStatus!=='loading' : Boolean(art);
  useEffect(()=>{
    if (!loaded || !onPortrait) return;
    onPortrait(true);
    return ()=>onPortrait(false);
  },[loaded,onPortrait]);
  const source='#'+id+(art || '-art');
  return <svg ref={root} className="vc-mascot" data-reading={reading} data-notes={notes?.active} visibility={loaded ? 'visible' : 'hidden'}
    viewBox="97 -20 1020 1260" aria-hidden="true" focusable="false">
    <defs>
      <image id={id+'-art'} width="1213" height="1296" href={portrait.src} onLoad={()=>setArt(prev=>prev || '-art')}/>
      {(front || frontStatus==='ready') && <image id={id+'-front'} width="1254" height="1254" href={frontPortrait.src}
        onLoad={()=>setFrontStatus('ready')} onError={()=>setFrontStatus('failed')}/>}
      {(large || art==='-large') && <image id={id+'-large'} width="1213" height="1296" href={largePortrait.src} onLoad={()=>setArt('-large')}/>}
      {(large || (reading && !front)) && <FlowerLayers id={id}/>}
      {dancing && <>
        <clipPath id={id+'-hem'}>
          <path d="M-100 -100H1400V1125H900L868 1080Q753 1097 696 1093
            Q690 1102 665 1098Q547 1076 489 1102L376 1177L411 1182H-100Z"/>
        </clipPath>
        <clipPath id={id+'-shoe-left'}>
          <path d="M410 1184Q405 1138 487 1091Q555 1050 672 1062
            C689 1160 711 1209 650 1212Q548 1220 427 1207Q410 1203 410 1184Z"/>
        </clipPath>
        <clipPath id={id+'-shoe-right'}>
          <path d="M674 1060L860 1060Q936 1154 884 1194Q861 1211 682 1204Z"/>
        </clipPath>
      </>}
      <clipPath id={id+'-hood'}>
        <path d="M345 660C208 637 132 532 152 411C169 296 235 176 330 102
          C417 34 523 16 613 43C724 77 813 187 866 289
          C921 397 891 491 790 556L668 614L413 650Z"/>
      </clipPath>
      <clipPath id={id+'-body'}>
        <path d="M209 962Q180 854 323 731Q300 655 408 619Q585 549 707 585
          Q743 557 760 582Q805 537 832 555Q854 587 794 657Q829 677 851 701
          L858 728Q949 866 978 952Q1021 1018 982 1035
          Q971 1085 899 1129C908 1176 892 1203 855 1205Q759 1209 683 1204
          C655 1220 462 1217 427 1207Q410 1203 410 1184Q325 1184 267 1136
          Q255 1125 261 1108Q196 1038 209 962Z"/>
      </clipPath>
      <clipPath id={id+'-sleeve'}>
        <path d="M778 591L848 517Q861 504 875 511L920 469Q934 453 951 467
          Q984 495 1009 537Q1023 562 1009 570Q1020 581 1005 596
          Q924 679 851 701L836 708L775 651Z"/>
      </clipPath>
      <clipPath id={id+'-shoulder'}>
        <path d="M778 591L848 517Q861 504 875 511C946 519 974 586 945 636
          Q889 682 851 701L836 708L775 651Z"/>
      </clipPath>
      <clipPath id={id+'-hand'}>
        <path d="M936 482L951 467Q962 439 962 411C964 385 994 387 1000 426
          Q1052 388 1076 416C1108 457 1054 515 1009 537L989 555Z"/>
      </clipPath>
      <clipPath id={id+'-eyes'}>
        <path d="M493 417C481 373 519 331 558 341C605 354 607 412 560 425Q505 441 493 417ZM721 300C716 264 742 253 769 277C798 302 803 343 775 345C748 346 725 326 721 300Z"/>
      </clipPath>
      <clipPath id={id+'-left'}><ellipse cx="551" cy="384" rx="42" ry="41"/></clipPath>
      <clipPath id={id+'-right'}><ellipse cx="752" cy="307" rx="28" ry="39" transform="rotate(-28 752 307)"/></clipPath>
      <linearGradient id={id+'-white'} x2="0" y2="1">
        <stop stopColor="#c89e91"/><stop offset=".45" stopColor="#fff4ee"/><stop offset="1" stopColor="#f4dad2"/>
      </linearGradient>
      <radialGradient id={id+'-shadow'}>
        <stop stopColor="#482410" stopOpacity=".28"/><stop offset="1" stopColor="#482410" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx={front ? 607 : 643} cy="1206" rx="364" ry="34" fill={'url(#'+id+'-shadow)'}/>
    {dancing && <>
      <path className="vc-mascot-lining" d="M380 1031H868L907 1108Q731 1184 381 1146Z" fill="#701809"/>
      <g className="vc-mascot-step-right"><use href={source} clipPath={'url(#'+id+'-shoe-right)'}/></g>
      <g className="vc-mascot-step-left"><use href={source} clipPath={'url(#'+id+'-shoe-left)'}/></g>
    </>}
    {front ? <WelcomePose id={id} root={root} source={lipSource}>
      {waveStatus==='failed' ? null : <WelcomeArm visible={loaded} onStatus={setWaveStatus}/>}
    </WelcomePose>
    : <g className="vc-mascot-stance" clipPath={dancing ? 'url(#'+id+'-hem)' : undefined}>
      <path d="M460 527H750L789 600L430 656Z" fill="#682018"/>
      <g className="vc-mascot-head">
        <use href={source} clipPath={'url(#'+id+'-hood)'}/>
        {(reading || dancing) && <g className="vc-mascot-adjust">
          <use href={'#'+id+'-fabric'} clipPath={'url(#'+id+'-scarf)'}/>
          <g className="vc-mascot-flower"><use href={source} clipPath={'url(#'+id+'-daisy)'}/></g>
        </g>}
        <g clipPath={'url(#'+id+'-eyes)'}>
          <rect x="480" y="250" width="323" height="190" fill={'url(#'+id+'-white)'}/>
          <g className="vc-mascot-gaze">
            <g transform="translate(-10 0)"><use href={source} clipPath={'url(#'+id+'-left)'}/></g>
            <g transform="translate(6 -2)"><use href={source} clipPath={'url(#'+id+'-right)'}/></g>
          </g>
        </g>
        <Eyelids root={root} source={lipSource}/>
        {reading && <TalkingMouth source={lipSource} nextAdjustment={nextAdjustment}/>}
      </g>
      <g className="vc-mascot-arm">
        <g className="vc-mascot-hand">
          <use href={source} clipPath={'url(#'+id+'-hand)'}/>
        </g>
        <use href={source} clipPath={'url(#'+id+(notes?.active ? '-shoulder' : '-sleeve')+')'}/>
      </g>
      <use href={source} clipPath={'url(#'+id+'-body)'}/>
      {(reading || dancing) && <g className="vc-mascot-adjust vc-mascot-reach">
        <use href={'#'+id+'-fabric'} clipPath={'url(#'+id+'-body)'}/>
        <g clipPath={'url(#'+id+'-emerge)'} filter={'url(#'+id+'-contact)'}>
          {dancing ? <g clipPath={'url(#'+id+'-shoulder-edge)'}>
            <g className="vc-mascot-elbow" clipPath={'url(#'+id+'-upper-arm)'}>
              <use href={'#'+id+'-material'}/>
            </g>
          </g> : <g clipPath={'url(#'+id+'-sleeve-root)'}>
            <use href={'#'+id+'-material'} transform="translate(363 850) rotate(-14) scale(1.15)"/>
            <path d="M270 815H455V910H270Z" fill="#6a2003" opacity=".38"/>
          </g>}
          <g className="vc-mascot-forearm" clipPath={'url(#'+id+'-forearm)'}>
            <use href={'#'+id+'-material'}/>
            <path d="M-72 -136Q-57 -128 -23 -141Q-58 -118 -72 -121Z" fill="#923908" opacity=".24"/>
            <path d="M-72 -119Q-43 -124 -26 -139Q-44 -114 -70 -110Z" fill="#fff1da" opacity=".55"/>
          </g>
          <ellipse className="vc-mascot-opening" cy="-3" rx="63" ry="18" fill="#b4663c"/>
          <g className="vc-mascot-fingers">
            <g className="vc-mascot-thumb"><use href={source} clipPath={'url(#'+id+'-thumb)'}/></g>
            <use href={source} clipPath={'url(#'+id+'-fingers)'}/>
          </g>
          <g className="vc-mascot-cuff">
            <use href={source} transform="rotate(26) translate(-367 -944)" clipPath={'url(#'+id+'-rib)'}/>
          </g>
        </g>
      </g>}
      {notes && <Notebook active={notes.active} onReady={notes.onReady}/>}
    </g>}
  </svg>;
});
