import {animate} from 'framer-motion';

const preference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
let scrolling;

function stop() {
  scrolling?.controls.stop();
  scrolling = undefined;
}

export function scrollWorkspaceTo(element, top) {
  stop();
  if (!element) return;
  const target = Math.max(0,Math.min(top,element.scrollHeight-element.clientHeight));
  const start = element.scrollTop;
  const move = value=>element.scrollTo({top:value,behavior:'instant'});
  if (preference?.matches || Math.abs(target-start)<2) {
    move(target);
    return;
  }
  const controls = animate(start,target,{
    duration:Math.min(.42,.18+Math.abs(target-start)/6000),ease:[.22,.75,.25,1],
    onUpdate:move,onComplete:()=>{scrolling=undefined;}
  });
  scrolling = {element,target,controls};
}

function wheel(event) {
  const delta = event.deltaY;
  // Touchpads supply their own momentum. Only ease coarse, vertical wheel steps.
  if (preference?.matches || event.defaultPrevented || !event.cancelable || event.ctrlKey || event.shiftKey ||
      event.deltaX || !delta || (!event.deltaMode && (Math.abs(delta)<48 || !Number.isInteger(delta)))) {
    stop();
    return;
  }
  const origin = event.target;
  if (!(origin instanceof Element) || origin.closest('input,textarea,select,[contenteditable=true]')) {stop();return;}
  const root = document.scrollingElement;
  const dialog = origin.closest('[role=dialog],dialog');
  if (!dialog && document.querySelector('[aria-modal=true]')) return;
  for (let node=origin;node;node=node.parentElement) {
    const style = getComputedStyle(node);
    if (node===root || /^(auto|scroll|overlay)$/.test(style.overflowY)) {
      const max = node.scrollHeight-node.clientHeight;
      const remaining = scrolling?.element===node ? scrolling.target-node.scrollTop : 0;
      const position = remaining*delta>0 ? scrolling.target : node.scrollTop;
      if (max>0 && (delta<0 ? position>0 : position<max-1)) {
        const unit = event.deltaMode===1 ? parseFloat(style.lineHeight)||16 : event.deltaMode===2 ? node.clientHeight : 1;
        event.preventDefault();
        scrollWorkspaceTo(node,position+delta*unit);
        return;
      }
      if (remaining*delta>0) {
        event.preventDefault();
        return;
      }
      if (style.overscrollBehaviorY==='contain' || style.overscrollBehaviorY==='none') return;
    }
    if (node===dialog) return;
  }
}

export function enableWorkspaceScroll() {
  document.addEventListener('wheel',wheel,{passive:false});
  document.addEventListener('pointerdown',stop,true);
  document.addEventListener('keydown',stop,true);
  window.addEventListener('pagehide',stop);
  window.addEventListener('hashchange',stop);
  preference?.addEventListener('change',stop);
  return ()=>{
    stop();
    document.removeEventListener('wheel',wheel);
    document.removeEventListener('pointerdown',stop,true);
    document.removeEventListener('keydown',stop,true);
    window.removeEventListener('pagehide',stop);
    window.removeEventListener('hashchange',stop);
    preference?.removeEventListener('change',stop);
  };
}
