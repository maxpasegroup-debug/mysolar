import {onScroll} from 'animejs/events';
import {createTimeline} from 'animejs/timeline';

export function mountBusinessMotion(page) {
  const section = page.querySelector('.lp-business-spread');
  const entrance = createTimeline({
    autoplay: onScroll({target:section, enter:'bottom top', leave:'64% top', sync:true}),
    defaults: {duration:100, ease:'outQuad'}
  });
  entrance.add(section.querySelectorAll('.lp-capability-icon'), {y:['.4em','0em']}, 0)
    .add(section.querySelector('.lp-storefront-art img'), {scale:[1.055,1]}, 0);
  return () => entrance.revert();
}
