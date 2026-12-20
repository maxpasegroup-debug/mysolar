'use client';

import {useLayoutEffect, useRef, useState} from 'react';
import {Pagination} from '@heroui/react';
import {useReducedMotion} from 'framer-motion';

// The sidebar can change the table's width without a window resize. Use the
// same breakpoint as the stacked layout and leave room for the page controls.
export function useTablePageSize(limit=10,breakpoint=690,stackedHeight=126,rowHeight=64) {
  const ref=useRef(null);
  const [size,setSize]=useState(limit);
  useLayoutEffect(()=>{
    const host=ref.current;
    function measure(){
      const stacked=host.clientWidth<=breakpoint;
      const height=window.innerHeight-(stacked?260:210);
      setSize(Math.max(1,Math.min(limit,Math.floor(height/(stacked?stackedHeight:rowHeight)))));
    }
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(host);
    window.addEventListener('resize',measure);
    return ()=>{
      observer.disconnect();
      window.removeEventListener('resize',measure);
    };
  },[limit,breakpoint,stackedHeight,rowHeight]);
  return [ref,size];
}

export function TablePages({label,page,total,onChange}) {
  const reduced=useReducedMotion();
  if (total<=1) return null;
  return <Pagination aria-label={label} className="record-pages" page={page} total={total}
    size="sm" radius="full" variant="flat" showControls siblings={0} boundaries={1}
    disableAnimation={!!reduced} onChange={onChange}/>;
}
