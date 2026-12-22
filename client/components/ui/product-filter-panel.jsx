'use client';

import Image from 'next/image';
import {Button, Card} from '@heroui/react';
import {ChevronDown} from '@heroui/shared-icons';
import {motion, useReducedMotion} from 'framer-motion';
import {useState} from 'react';
import {ProductFilterControls} from './product-filter-controls.jsx';

export function ProductFilterPanel({details}) {
  const [open, setOpen] = useState(details.open);
  const reduced = useReducedMotion();
  const count = Number(details.dataset.appliedCount);
  const title = details.querySelector('summary').textContent.trim();
  const transition = {duration:reduced ? 0 : .22, ease:[.22,.75,.25,1]};
  return <Card as="section" shadow="none" className="sm-filter-panel" aria-labelledby="sm-filter-title">
    <Button type="button" variant="light" className="sm-filter-toggle" disableRipple
      data-product-filters-toggle="" aria-expanded={open} aria-controls="sm-filter-options"
      onPress={()=>setOpen(value=>!value)}>
      <Image src="/assets/my-solar-mark.svg" alt="" width={28} height={18} unoptimized/>
      <span id="sm-filter-title">{title}</span>
      {count>0 && <span className="sm-filter-count">{new Intl.NumberFormat(document.documentElement.lang).format(count)}</span>}
      <motion.span className="sm-filter-chevron" aria-hidden="true"
        initial={false} animate={{rotate:open ? 180 : 0}} transition={transition}>
        <ChevronDown width={16} height={16} fill="currentColor"/>
      </motion.span>
    </Button>
    <motion.div id="sm-filter-options" className="sm-filter-options" inert={!open} aria-hidden={!open}
      initial={false} animate={{height:open ? 'auto' : 0, opacity:open ? 1 : 0}} transition={transition}>
      <ProductFilterControls form={details.querySelector('form')}/>
    </motion.div>
  </Card>;
}
