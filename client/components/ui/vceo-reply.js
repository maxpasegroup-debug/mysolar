import lottie from 'lottie-web/build/player/lottie_svg';
import opening from './chat-opening.json';
import waveform from './ummukulsu-reply.json';

// The player mutates its input. Keep both sets of keyframes reusable.
export function playChatAnimation(container,kind) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const player = lottie.loadAnimation({
    container, renderer:'svg', loop:true, autoplay:!reduced.matches,
    animationData:structuredClone(kind==='opening' ? opening : waveform)
  });
  const updateMotion = () => reduced.matches ? player.pause() : player.play();
  reduced.addEventListener('change', updateMotion);
  return () => {
    reduced.removeEventListener('change', updateMotion);
    player.destroy();
  };
}
