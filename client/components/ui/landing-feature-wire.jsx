'use client';

import {useLayoutEffect, useRef, useState} from 'react';

function cableRuns(grid, cards, compact) {
  const bounds = grid.getBoundingClientRect();
  const [a,b,c] = cards.map(card => {
    const box = card.getBoundingClientRect();
    const x = box.left - bounds.left, y = box.top - bounds.top;
    return {x,y,right:x+box.width,bottom:y+box.height,cx:x+box.width/2,cy:y+box.height/2,r:box.width/2};
  });
  const width = bounds.width;
  if (compact) {
    const edge = width - 5;
    return [
      {plug:[a.cx - 66,12,180], path:`M ${a.cx-66} 12 C ${a.cx-26} 12 ${a.cx} 5 ${a.cx} ${a.y}`, ports:[[a.cx,a.y]]},
      {path:`M ${a.right} ${a.cy} C ${edge} ${a.cy} ${edge} ${a.bottom} ${edge} ${a.bottom+8} S ${edge} ${b.cy} ${b.right} ${b.cy}`, ports:[[a.right,a.cy],[b.right,b.cy]]},
      {path:`M ${b.cx} ${b.bottom} C ${b.cx} ${b.bottom+31} 8 ${b.bottom+8} 8 ${b.bottom+70} S 8 ${c.cy} ${c.x} ${c.cy}`, ports:[[b.cx,b.bottom],[c.x,c.cy]]}
    ];
  }
  const start = width * .83, top = a.cy - a.r * .40;
  const middle = (b.right + c.x)/2, drop = (b.cy+c.cy)/2 + b.r*.6;
  return [
    {plug:[start,top,0], path:`M ${start} ${top} C ${start-48} ${top} ${a.right+64} ${a.cy} ${a.right} ${a.cy}`, ports:[[a.right,a.cy]]},
    {path:`M ${a.x} ${a.cy} C ${a.x-a.r*.6} ${a.cy} ${b.cx} ${a.cy} ${b.cx} ${b.y}`, ports:[[a.x,a.cy],[b.cx,b.y]]},
    {path:`M ${b.right} ${b.cy} C ${middle} ${b.cy} ${b.right+b.r*.35} ${drop} ${middle} ${drop} S ${c.x-b.r*.45} ${c.cy} ${c.x} ${c.cy}`, ports:[[b.right,b.cy],[c.x,c.cy]]}
  ];
}

export function FeatureWire({grid}) {
  const [runs,setRuns] = useState([]);
  const [visible,setVisible] = useState([false,false,false]);
  const svg = useRef(null);
  useLayoutEffect(() => {
    const cards = [...grid.querySelectorAll('.lp-feature')];
    const compact = matchMedia('(max-width:730px)');
    const measure = () => setRuns(cableRuns(grid,cards,compact.matches));
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(grid);
    cards.forEach(card=>sizes.observe(card));
    compact.addEventListener('change',measure);
    return () => { sizes.disconnect(); compact.removeEventListener('change',measure); };
  }, [grid]);
  const count = runs.length;
  useLayoutEffect(() => {
    if (!count || !window.IntersectionObserver) return;
    // Observe the cable geometry itself so each run starts as it enters view,
    // including the tall, stacked composition on phones.
    const observer = new IntersectionObserver(entries => {
      const entered = entries.filter(entry=>entry.isIntersecting).map(entry=>{
        observer.unobserve(entry.target);
        return Number(entry.target.dataset.run);
      });
      if (entered.length) setVisible(current=>current.map((seen,i)=>seen || entered.includes(i)));
    }, {rootMargin:'0px 0px -4% 0px'});
    svg.current.querySelectorAll('[data-run]').forEach(run=>observer.observe(run));
    return () => observer.disconnect();
  }, [count]);
  return <svg ref={svg} className="lp-cable" aria-hidden="true" focusable="false">
    {runs.map(({path,ports,plug},i)=><g key={i} data-run={i} data-drawn={visible[i] || !window.IntersectionObserver}>
      {plug && <g transform={`translate(${plug[0]} ${plug[1]}) rotate(${plug[2]})`}>
        <path d="M22 -4h10m-10 8h10" stroke="#b8753e" strokeWidth="3.4" strokeLinecap="round"/>
        <path d="M0 -4h6l5-5h13v18H11L6 4H0Z" fill="var(--night)" stroke="var(--lp-ink)" strokeWidth="1.5" strokeLinejoin="round"/>
        <path d="M14 -5v10m4-10v10" stroke="#8094a6" strokeWidth="1.5"/>
      </g>}
      <g className="lp-cable-run" fill="none" strokeLinecap="round">
        <path d={path} pathLength="1" stroke="var(--night)" strokeWidth="7"/>
        <path d={path} pathLength="1" stroke="#8195a7" strokeWidth="1.6" transform="translate(0 -1.2)"/>
      </g>
      {ports.map(([x,y],j)=><g key={j} className={j===ports.length-1 ? 'lp-cable-end' : undefined}>
        <circle cx={x} cy={y} r="5.5" fill="#c38c53" stroke="var(--night)" strokeWidth="2"/>
        <circle cx={x} cy={y} r="2" fill="var(--lp-ink)"/>
      </g>)}
    </g>)}
  </svg>;
}
