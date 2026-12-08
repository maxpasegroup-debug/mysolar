import {animate} from 'animejs/animation';
import {onScroll} from 'animejs/events';
import {createTimeline} from 'animejs/timeline';
import {mountBusinessMotion} from './landing-business-motion.js';

export function mountLandingMotion(page, scrubFeatures) {
  const opening = page.querySelector('.lp-opening');
  const stage = opening.querySelector('.lp-landscape');
  const track = opening.querySelector('.lp-feature-track');
  const values = track.querySelector('.lp-values');
  const grid = values.querySelector('.lp-value-grid');
  const cards = [...grid.querySelectorAll('.lp-feature')];
  let frame = 0;
  let lastPosition;

  function measure() {
    opening.style.setProperty('--lp-stage-height', stage.offsetHeight + 'px');
    // Short or narrow viewports need the full document flow to reach every link.
    const fits = matchMedia('(min-width: 781px)').matches && values.offsetHeight <= window.innerHeight + 1;
    track.toggleAttribute('data-pinned', fits);
  }
  function updateCards() {
    frame = 0;
    let progress;
    if (track.hasAttribute('data-pinned')) {
      const travel = Math.max(1, track.offsetHeight - values.offsetHeight);
      progress = -track.getBoundingClientRect().top / travel;
    } else {
      const rect = grid.getBoundingClientRect();
      // Let the handoff begin before the grid is centred and finish as it leaves.
      const margin = window.innerHeight * .25;
      progress = (window.innerHeight * .55 - rect.top + margin) / Math.max(1, rect.height + 2 * margin);
    }
    const position = Math.max(0, Math.min(cards.length - 1, progress * cards.length - .5));
    if (position !== lastPosition) {
      lastPosition = position;
      scrubFeatures(position);
    }
  }
  function queueCards() {
    if (!frame) frame = requestAnimationFrame(updateCards);
  }

  opening.setAttribute('data-motion', '');
  measure();
  updateCards();

  // The meadow belongs to the incoming section. Its irregular upper edge passes
  // in front of the slower skyline and headline as the reader scrolls.
  const landscape = createTimeline({
    autoplay: onScroll({target: stage, enter: 'top top', leave: 'top bottom', sync: true}),
    defaults: {duration: 1000, ease: 'linear'}
  }).add(stage.querySelector('.lp-scene-sky'), {y: ['0%', '-17%']}, 0)
    .add(stage.querySelector('.lp-hero-content'), {y: ['0vh', '-38vh']}, 0);

  const entrance = createTimeline({
    autoplay: onScroll({target: grid, enter: 'bottom top', leave: '55% top', sync: true}),
    defaults: {duration: 70, ease: 'outQuad'}
  });
  cards.forEach((card, i) => entrance.add(card, {
    y: [70 + 32 * i, 0], opacity: [.4, 1], duration: 70 + 12 * i
  }, 0));
  entrance.add(values.querySelector('.lp-feature-aside'), {x: ['38%', '0%'], opacity: [.25, 1], duration: 94}, 0);

  const intro = createTimeline({
    defaults: {ease: 'outQuad'},
    autoplay: onScroll({target: track, enter: 'bottom top', leave: 'top top', sync: true})
  }).add(values.querySelector('#lp-values-title'), {y: ['6vh', '0vh'], opacity: [.65, 1], duration: 75}, 0)
    .add(values.querySelector('.lp-feature-intro p'), {y: ['10vh', '0vh'], opacity: [.5, 1], duration: 100}, 0);
  const resize = new ResizeObserver(() => { measure(); queueCards(); });
  resize.observe(stage);
  resize.observe(values);
  window.addEventListener('scroll', queueCards, {passive: true});
  window.addEventListener('resize', queueCards, {passive: true});

  const cleanUpBusinessMotion = mountBusinessMotion(page);

  // Later sections use the same upward entrance, linked to their position on screen.
  const reveals = [...page.querySelectorAll('[data-lp-reveal]')].map(element => animate(element, {
    y: [22, 0], opacity: [.7, 1], ease: 'outQuad',
    autoplay: onScroll({target: element, enter: 'bottom top', leave: '82% top', sync: true})
  }));
  let panelAnimation;
  return {
    showPanel(element) {
      panelAnimation?.revert();
      panelAnimation = animate(element, {y: [10, 0], opacity: [.7, 1], duration: 300, ease: 'outQuad'});
    },
    revert() {
      window.removeEventListener('scroll', queueCards);
      window.removeEventListener('resize', queueCards);
      cancelAnimationFrame(frame);
      resize.disconnect();
      panelAnimation?.revert();
      cleanUpBusinessMotion();
      [landscape, intro, entrance, ...reveals].forEach(animation => animation.revert());
      track.removeAttribute('data-pinned');
      opening.removeAttribute('data-motion');
      opening.style.removeProperty('--lp-stage-height');
    }
  };
}
