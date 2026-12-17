import lottie from 'lottie-web/build/player/lottie_svg';
import waveform from './ummukulsu-reply.json';

// The supplied dotLottie contains one SVG animation. The player mutates its
// input, so each pending reply gets a fresh copy of the original keyframes.
export function playReply(container) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const player = lottie.loadAnimation({
    container, renderer:'svg', loop:true, autoplay:!reduced.matches,
    animationData:structuredClone(waveform)
  });
  const updateMotion = () => reduced.matches ? player.pause() : player.play();
  reduced.addEventListener('change', updateMotion);
  return () => {
    reduced.removeEventListener('change', updateMotion);
    player.destroy();
  };
}
