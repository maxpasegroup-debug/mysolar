'use client';

import {useRef, useState} from 'react';
import {Button, Link} from '@heroui/react';
import {SolarModelViewer} from './solar-model-viewer.jsx';

function Arrow({previous = false}) {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={previous ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'}/>
  </svg>;
}

export function LandingProductDeck({categories, initialIndex}) {
  const [selected, setSelected] = useState(initialIndex);
  const region = useRef(null), touch = useRef(null);
  const count = categories.length;
  function step(delta) {
    setSelected(index => (index + delta + count) % count);
  }
  function onKeyDown(event) {
    if (event.target.closest('canvas,.solar-model-actions')) return;
    if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
    else if (event.key === 'Home') setSelected(0);
    else if (event.key === 'End') setSelected(count - 1);
    else return;
    event.preventDefault();
    region.current.focus({preventScroll:true});
  }
  function touchStart(event) {
    touch.current = null;
    if (event.touches.length !== 1 || event.target.closest('.solar-model-viewer,button,a')) return;
    touch.current = {x:event.touches[0].clientX, y:event.touches[0].clientY};
  }
  function touchEnd(event) {
    if (!touch.current) return;
    const dx = event.changedTouches[0].clientX - touch.current.x;
    const dy = event.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }
  return <section className="lp-product-deck" aria-label="Solar product categories" aria-roledescription="carousel"
    ref={region} tabIndex={0} onKeyDown={onKeyDown}>
    <div className="lp-deck-stage" onTouchStart={touchStart} onTouchEnd={touchEnd} onTouchCancel={() => { touch.current = null; }}>
      {categories.map((category, index) => {
        let offset = (index - selected + count) % count;
        if (offset > count / 2) offset -= count;
        const active = offset === 0, adjacent = Math.abs(offset) === 1;
        const poster = category.path ? category.image : '/assets/solar-models/' + category.key + '.webp';
        return <article key={category.key} className="lp-deck-card" data-offset={offset} data-category={category.key}
          aria-label={category.name} aria-hidden={!active && !adjacent} inert={!active && !adjacent}>
          <div className="lp-deck-face">
            <div className="lp-deck-art">
              {active && !category.path ? <SolarModelViewer model={category.key} poster={poster}/> :
                <img className={category.path ? 'lp-deck-photo' : 'lp-deck-poster'} src={poster} alt="" decoding="async"/>}
            </div>
            <div className="lp-deck-copy">
              <p className="lp-deck-label">{category.label}</p>
              <h3>{category.name}</h3>
              <p className="lp-deck-tagline">{category.title}</p>
            </div>
            {adjacent && <Button type="button" isIconOnly variant="light" disableRipple disableAnimation
              aria-label={'View ' + category.name.toLowerCase()} className="lp-deck-select"
              onPress={() => { setSelected(index); region.current.focus({preventScroll:true}); }}>
              <Arrow previous={offset < 0}/>
            </Button>}
          </div>
          <div className="lp-deck-details" inert={!active} aria-hidden={!active}>
            <p>{category.text}</p>
            <Link className="lp-deck-link" href={'#' + (category.path || '/search?search=' + encodeURIComponent(category.search))}>
              {category.path ? 'Explore distributors' : 'Explore ' + category.name.toLowerCase()} <Arrow/>
            </Link>
          </div>
        </article>;
      })}
    </div>
    <div className="lp-deck-nav">
        <Button isIconOnly type="button" variant="light" aria-label="Previous category" onPress={() => step(-1)}><Arrow previous/></Button>
        <span aria-hidden="true">{String(selected + 1).padStart(2,'0')} / {String(count).padStart(2,'0')}</span>
        <Button isIconOnly type="button" variant="light" aria-label="Next category" onPress={() => step(1)}><Arrow/></Button>
    </div>
    <span className="sr-only" aria-live="polite" aria-atomic="true">{categories[selected].name}, {selected + 1} of {count}</span>
  </section>;
}
