import {animate, motionValue} from 'framer-motion';

const clamp = value => Math.max(0,Math.min(1,value));
const gap = 12;
const spring = {type:'spring',stiffness:300,damping:34,restSpeed:.025,restDelta:.001};

export function createProductPanels(market) {
  const discovery = market.querySelector('#marketplace-categories');
  const results = document.createElement('section');
  results.className = 'sm-results-panel';
  results.setAttribute('aria-labelledby','sm-results-title');
  results.append(market.querySelector('.sm-content'),market.querySelector('.sm-guide'));
  market.append(results);

  const panels = [discovery,results];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const {signal} = listeners;
  // One shared position keeps both edges together, including when a drag reverses.
  const position = motionValue(0);
  let current, destination, drag;

  function paint(value) {
    const offset = clamp(value);
    for (const [i,panel] of panels.entries()) {
      const distance = i-offset;
      panel.style.transform = `translate3d(calc(${distance*100}% + ${distance*gap}px),0,0)`;
    }
  }
  position.on('change',paint);

  function prepare() {
    if (market.hasAttribute('data-sliding')) return;
    const incoming = panels[1-current];
    // Keep the outgoing page at its scroll position until it has left the viewport.
    incoming.style.top = window.scrollY+'px';
    market.dataset.sliding = '';
    paint(position.get());
    incoming.hidden = false;
  }

  function finish(index,focus) {
    current = index;
    position.jump(index);
    for (const [i,panel] of panels.entries()) {
      panel.hidden = panel.inert = i!==index;
      panel.style.removeProperty('transform');
      panel.style.removeProperty('top');
    }
    delete market.dataset.sliding;
    if (focus) {
      window.scrollTo({top:0,behavior:'instant'});
      panels[index].querySelector(index ? '#sm-results-title' : 'h1').focus({preventScroll:true});
    }
  }

  function settle(index,velocity=0,focus=true) {
    position.stop();
    destination = index;
    market.dataset.panel = index ? 'results' : 'search';
    if (current===undefined || reduced.matches || position.get()===index) {
      finish(index,focus);
      return;
    }
    prepare();
    animate(position,index,{
      ...spring,velocity:Math.max(-4,Math.min(4,velocity)),
      onComplete:()=>finish(index,focus)
    });
  }

  function show(showResults) {
    const index = Number(showResults);
    // Navigation may confirm a swipe while the spring is already settling.
    if (destination===index && (position.isAnimating() || drag?.active)) return;
    drag = undefined;
    settle(index,0,current!==undefined);
  }

  function cancel() {
    if (drag?.active) settle(destination,0,current!==destination);
    drag = undefined;
  }

  function down(event) {
    cancel();
    if (event.pointerType!=='touch' || !event.isPrimary ||
        event.clientX<24 || event.clientX>innerWidth-24 ||
        event.target.closest('input,textarea,select,[role=slider],[role=listbox],.sm-suggestions')) return;
    drag = {x:event.clientX,y:event.clientY,id:event.pointerId,width:market.clientWidth+gap};
  }

  function move(event) {
    if (drag?.id!==event.pointerId) return;
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    if (!drag.active) {
      if (Math.max(Math.abs(dx),Math.abs(dy))<6) return;
      if (Math.abs(dx)<Math.abs(dy)*1.35 || clamp(position.get()-dx/drag.width)===position.get()) {
        drag=undefined;
        return;
      }
      drag.active=true;
      drag.origin=position.get();
      position.stop();
      market.setPointerCapture(event.pointerId);
      if (!reduced.matches) prepare();
    }
    if (!reduced.matches) position.set(clamp(drag.origin-dx/drag.width));
  }

  function up(event) {
    if (drag?.id!==event.pointerId) return;
    const gesture=drag;
    drag=undefined;
    if (!gesture.active) return;
    const distance=(gesture.x-event.clientX)/gesture.width;
    const velocity=reduced.matches ? 0 : position.getVelocity();
    // Short taps and small sideways movements should never become a fast flick.
    const projected=clamp(gesture.origin+distance)+velocity*.14;
    const index=Math.abs(distance)*gesture.width<28 ? destination :
      Number(projected>=(destination===0 ? .36 : .64));
    const changed=index!==destination;
    // Continue from the finger's last position immediately, even on a slow route update.
    settle(index,velocity,changed || current!==index);
    if (!changed) return;
    if (index) discovery.querySelector('#sm-search').requestSubmit();
    else window.SolarMarketplace.switchPanel(false);
  }

  market.addEventListener('pointerdown',down,{signal});
  market.addEventListener('pointermove',move,{signal,passive:true});
  market.addEventListener('pointerup',up,{signal});
  market.addEventListener('pointercancel',cancel,{signal});
  window.addEventListener('blur',cancel,{signal});
  reduced.addEventListener('change',()=>{
    if (reduced.matches) {
      drag=undefined;
      settle(destination,0,current!==destination);
    }
  },{signal});
  return {
    show,
    destroy(){listeners.abort();position.destroy();}
  };
}
