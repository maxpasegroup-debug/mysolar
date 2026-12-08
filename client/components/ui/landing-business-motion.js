import {animate} from 'animejs/animation';
import {eases} from 'animejs/easings/eases';
import {onScroll} from 'animejs/events';
import {createTimeline} from 'animejs/timeline';

// Every tween starts at time zero, including when the visitor first enters from below.
// Its easing holds the starting pose until that element's part of the scroll.
function revealBetween(start, end) {
  return progress => {
    const phase = Math.max(0, Math.min(1, (progress - start) / (end - start)));
    return eases.outQuad(phase);
  };
}

function entrance(target, leave) {
  return createTimeline({
    autoplay: onScroll({target, enter: 'bottom top', leave, sync: true}),
    defaults: {duration: 100, ease: 'outQuad'}
  });
}

export function mountBusinessMotion(page) {
  const laptop = page.querySelector('.lp-laptop');
  const copy = page.querySelector('.lp-platform-copy');
  const identity = page.querySelector('.lp-platform-end');
  const catalogue = page.querySelector('.lp-discovery-entry');

  // Each column uses its own position, including when the mobile layout stacks them in reverse.
  const frame = entrance(laptop, '54% top').add(laptop.querySelector('.lp-browser'), {
    x: ['-1em', '0em'], y: ['3.75em', '0em'], scale: [.965, 1], opacity: [.62, 1]
  });
  const story = entrance(copy, '42% top')
    .add(copy.querySelector('.lp-kicker'), {y: ['1em', '0em'], opacity: [.65, 1]}, 0)
    .add(copy.querySelector('h2'), {x: ['.35em', '0em'], y: ['.65em', '0em'], opacity: [.68, 1]}, 0)
    .add(copy.querySelector('p:not(.lp-kicker)'), {y: ['1.5em', '0em'], opacity: [.65, 1], ease: revealBetween(.1, .9)}, 0)
    .add(copy.querySelectorAll('li'), {
      x: ['.8em', '0em'], opacity: [.65, 1], ease: (_, i) => revealBetween(.24 + i * .06, .76 + i * .06)
    }, 0)
    .add(copy.querySelectorAll('.lp-button, small'), {y: ['.85em', '0em'], opacity: [.75, 1], ease: revealBetween(.5, 1)}, 0);

  // Tab changes replace the table rows. Their current reveal progress is inherited from the laptop.
  const ledger = animate(laptop, {
    '--lp-ledger-progress': [0, 1], ease: 'linear',
    autoplay: onScroll({target: laptop.querySelector('#lp-preview-panel'), enter: 'bottom top', leave: '53% top', sync: true})
  });
  const signature = entrance(identity, '66% top')
    .add(identity, {'--lp-rule-scale': [0, 1]}, 0)
    .add(identity.children, {
      y: ['1.15em', '0em'], opacity: [.65, 1], ease: (_, i) => revealBetween(.08 + i * .12, .74 + i * .12)
    }, 0);
  const discovery = entrance(catalogue, '48% top')
    .add(catalogue.querySelector('.lp-kicker'), {y: ['.8em', '0em'], opacity: [.72, 1], ease: revealBetween(0, .6)}, 0)
    .add(catalogue.querySelector('h2'), {y: ['.65em', '0em'], opacity: [.65, 1]}, 0)
    .add(catalogue.querySelector('.lp-text-link'), {x: ['.7em', '0em'], opacity: [.65, 1], ease: revealBetween(.14, .72)}, 0)
    .add(catalogue.querySelector('.lp-search-controls'), {y: ['2em', '0em'], opacity: [.65, 1], ease: revealBetween(.38, 1)}, 0);

  return () => {
    for (const animation of [frame, story, ledger, signature, discovery]) animation.revert();
  };
}
