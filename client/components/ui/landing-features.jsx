'use client';

import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {Button} from '@heroui/react';

function Arrow({back = false}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d={back ? 'M20 12H4m6-6-6 6 6 6' : 'M4 12h16m-6-6 6 6-6 6'}/>
  </svg>;
}

export function mountLandingFeatures(page, step) {
  const arrows = createRoot(page.querySelector('#lp-feature-controls'));
  flushSync(() => {
    arrows.render(<div className="lp-feature-arrows" role="group" aria-label="Explore platform features">
      <Button isIconOnly aria-label="Previous feature" onPress={() => step(-1)}><Arrow back/></Button>
      <Button isIconOnly aria-label="Next feature" onPress={() => step(1)}><Arrow/></Button>
    </div>);
  });
  return () => arrows.unmount();
}
