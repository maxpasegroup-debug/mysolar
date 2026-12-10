import {animate as reveal} from 'animejs/animation';
import {animate as enter} from 'framer-motion/dom/mini';
import {mountBusinessMotion} from './landing-business-motion.js';
import {mountPaperWalk} from './landing-paper-walk.js';

function heroEntrance(page) {
  const hero = page.querySelector('.lp-hero-content');
  const bounds = hero.getBoundingClientRect();
  if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) return () => {};

  const controls = [];
  const timing = {duration:.64, ease:[.18,.78,.2,1]};
  hero.querySelectorAll('.lp-hero-line').forEach((line, index) => {
    controls.push(enter(line, {
      transform:['translateY(.28em)', 'none'],
      clipPath:['inset(-.25em -.25em 83% -.25em)', 'inset(-.25em -.25em -.25em -.25em)']
    }, {...timing, delay:index * .085}));
  });
  [hero.querySelector('.lp-hero-brand'), hero.querySelector('.lp-hero-description'), hero.querySelector('.lp-hero-action')]
    .forEach((element, index) => {
      controls.push(enter(element, {opacity:[.55,1], transform:['translateY(7px)','none']},
        {...timing, duration:.45, delay:index * .14}));
    });
  return () => controls.forEach(animation => animation.cancel());
}

function revealSections(page) {
  const running = new Set();
  const observer = new IntersectionObserver(entries => {
    let index = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      const animation = reveal(entry.target, {
        y:[18,0], opacity:[.72,1], duration:550, delay:Math.min(index++,3) * 45, ease:'outCubic',
        onComplete: completed => {
          running.delete(completed);
          completed.revert();
        }
      });
      running.add(animation);
    }
  }, {rootMargin:'0px 0px -12px 0px'});
  page.querySelectorAll('[data-lp-reveal]').forEach(element => observer.observe(element));
  page.closest('#app')?.querySelectorAll('.lp-footer [data-lp-reveal]').forEach(element => observer.observe(element));
  return () => {
    observer.disconnect();
    for (const animation of running) animation.revert();
    running.clear();
  };
}

export function mountLandingMotion(page, playIntro) {
  const stopIntro = playIntro ? heroEntrance(page) : () => {};
  const stopWalk = mountPaperWalk(page);
  const stopReveals = revealSections(page);
  const cleanUpBusinessMotion = mountBusinessMotion(page);
  let panelAnimation;
  return {
    showPanel(element) {
      panelAnimation?.revert();
      panelAnimation = reveal(element, {opacity:[.8,1], duration:160, ease:'outQuad'});
    },
    revert() {
      stopIntro();
      stopWalk();
      stopReveals();
      panelAnimation?.revert();
      cleanUpBusinessMotion();
    }
  };
}
