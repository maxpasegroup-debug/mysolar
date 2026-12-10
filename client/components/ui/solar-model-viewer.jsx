'use client';

import {useEffect, useRef, useState} from 'react';
import {Button} from '@heroui/react';
import {modelNames} from './solar-product-models.js';

export function SolarModelViewer({model, poster}) {
  const surface = useRef(null), controls = useRef(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const canvas = surface.current;
    const events = new AbortController(), options = {signal:events.signal};
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let view, pointer = null, started = false, visible = false, contextLost = false;
    let wantsRotation = !motion.matches;

    function syncPlayback() {
      view?.setSpinning(wantsRotation && visible && !document.hidden && !contextLost);
      setPlaying(wantsRotation);
    }
    function setPlayback(active) {
      wantsRotation = active;
      syncPlayback();
    }
    function reset() {
      setPlayback(false);
      view?.reset();
    }
    controls.current = {reset, toggle:() => setPlayback(!wantsRotation)};
    async function start() {
      started = true;
      try {
        const {createProductView} = await import('./solar-model-renderer.js');
        if (events.signal.aborted) return;
        view = createProductView(canvas, model);
        setReady(true);
        syncPlayback();
      } catch {
        if (!events.signal.aborted) setReady(false);
      }
    }
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible && !started) void start();
      else syncPlayback();
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', syncPlayback, options);
    motion.addEventListener('change', event => { if (event.matches) setPlayback(false); }, options);
    canvas.addEventListener('webglcontextlost', () => {
      contextLost = true;
      syncPlayback();
      setReady(false);
    }, options);
    canvas.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      view?.update();
      syncPlayback();
      setReady(Boolean(view));
    }, options);
    canvas.addEventListener('pointerdown', event => {
      if (!view || event.button !== 0 || pointer) return;
      setPlayback(false);
      pointer = {id:event.pointerId, x:event.clientX, y:event.clientY};
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({preventScroll:true});
    }, options);
    canvas.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return;
      const speed = Math.PI / Math.max(96, canvas.clientHeight * .65);
      view.rotate((event.clientX - pointer.x) * speed, (event.clientY - pointer.y) * speed);
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }, options);
    const release = event => { if (event.pointerId === pointer?.id) pointer = null; };
    for (const name of ['lostpointercapture','pointerup','pointercancel']) canvas.addEventListener(name, release, options);
    canvas.addEventListener('keydown', event => {
      const steps = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]};
      if (!view) return;
      if (event.key === 'Home') reset();
      else if (steps[event.key]) {
        setPlayback(false);
        view.rotate(...steps[event.key].map(step => step * Math.PI / 12));
      } else return;
      event.preventDefault();
    }, options);
    return () => { events.abort(); observer.disconnect(); view?.dispose(); controls.current = null; };
  }, [model]);
  return <div className="solar-model-viewer">
    <div className="solar-model-stage">
      <canvas ref={surface} tabIndex={ready ? 0 : -1} role="img" aria-label={modelNames[model]+' · rotatable 3D illustration'} aria-description={ready ? 'Drag or use arrow keys to rotate. Press Home to reset.' : undefined} aria-hidden={!ready}/>
      {!ready && <img src={poster} alt={modelNames[model]+' illustration'}/>}
    </div>
    {ready && <div className="solar-model-actions" role="group" aria-label="3D view controls">
      <Button isIconOnly type="button" variant="light" radius="full" disableRipple
        aria-label={playing ? 'Pause rotation' : 'Start rotation'} onPress={() => controls.current?.toggle()}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d={playing ? 'M7 5h3v14H7zm7 0h3v14h-3z' : 'M8 5v14l11-7z'}/>
        </svg>
      </Button>
      <Button isIconOnly type="button" variant="light" radius="full" disableRipple
        aria-label="Reset view" onPress={() => controls.current?.reset()}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5v5h5M4.8 9a7.5 7.5 0 1 1-.2 5"/>
        </svg>
      </Button>
    </div>}
  </div>;
}
