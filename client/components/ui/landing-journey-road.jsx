'use client';

import {useEffect, useRef, useState} from 'react';
import {Button} from '@heroui/react';

export function JourneyRoad({steps}) {
  const stage = useRef(null);
  const anchor = useRef(null);
  const [position, setPosition] = useState(0);
  const last = steps.length - 1;
  const selected = Math.round(position);
  useEffect(() => {
    const element = stage.current;
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    function update() {
      frame = 0;
      const bounds = element.getBoundingClientRect();
      if (bounds.bottom < 0 || bounds.top > innerHeight) {
        anchor.current = null;
        return;
      }
      if (preference.matches || element.querySelector('[role=tab]:focus-visible')) return;
      const span = Math.min(innerHeight * .7, bounds.height + innerHeight * .22);
      const start = anchor.current;
      const value = start
        ? start.index + (window.scrollY - start.scrollY) / span * last
        : (innerHeight * .73 - bounds.top) / span * last;
      setPosition(Math.min(last,Math.max(0,value)));
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    schedule();
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    preference.addEventListener('change',schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll',schedule);
      window.removeEventListener('resize',schedule);
      preference.removeEventListener('change',schedule);
    };
  }, [last]);

  function choose(index) {
    anchor.current = {index,scrollY:window.scrollY};
    setPosition(index);
  }
  function handleKey(event,index) {
    let next;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      case 'ArrowLeft': next = (index + last) % steps.length; break;
      case 'ArrowRight': next = (index + 1) % steps.length; break;
      default: return;
    }
    event.preventDefault();
    choose(next);
    stage.current.querySelector('#lp-road-stop-' + next).focus({preventScroll:true});
  }

  return <div ref={stage} className="lp-road" style={{'--road-turn':(7 - position * 14 / last) + 'deg'}}>
    <div className="lp-road-window">
      <div className="lp-road-wheel" role="tablist" aria-label="Solar journey steps">
        {steps.map(([title,text],index) =>
          <div className="lp-road-spoke" key={title} role="presentation" style={{'--stop-angle':(-28.5 + index * 19) + 'deg'}}>
            <Button className="lp-road-stop" type="button" variant="light" disableRipple disableAnimation
              role="tab" id={'lp-road-stop-' + index} aria-label={'Step ' + (index+1) + ', ' + title}
              aria-selected={selected===index} aria-controls={'lp-road-detail-' + index}
              tabIndex={selected===index ? 0 : -1} onPress={() => choose(index)} onKeyDown={event => handleKey(event,index)}>
              <span className="lp-road-marker" aria-hidden="true">{index + 1}</span>
              <span className="lp-road-name">{title}</span>
            </Button>
            <div className="lp-road-note-anchor" aria-hidden="true"><span className="lp-road-note">{text}</span></div>
          </div>
        )}
      </div>
    </div>
    <div className="lp-road-details">
      {steps.map(([title,text],index) =>
        <div className="lp-road-detail" role="tabpanel" key={title} id={'lp-road-detail-' + index}
          aria-labelledby={'lp-road-stop-' + index} hidden={selected!==index}>
          <span className="lp-road-ordinal" aria-hidden="true">0{index+1}</span>
          <div><h3>{title}</h3><p>{text}</p></div>
        </div>
      )}
    </div>
  </div>;
}
