'use client';

import {useSyncExternalStore} from 'react';
import {Button} from '@heroui/react';

export function SiaMotionButton() {
  const motion = window.SiaOrb;
  const paused = useSyncExternalStore(motion.subscribe, motion.isPaused);
  return <Button type="button" variant="flat" radius="full" disableRipple
    className="sia-motion-button btn small secondary" data-sia-motion=""
    aria-pressed={paused} onPress={motion.toggle}>
    {motion.motionLabel()}
  </Button>;
}
