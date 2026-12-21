'use client';

import {useState} from 'react';
import Image from 'next/image';
import {Button, Link} from '@heroui/react';
import {ArrowRight} from 'lucide-react';

const examples = [
  {
    topic:'Today', question:'Where am I headed today?',
    reply:'First, a roof survey in Kottooli. Then an inverter check in Beypore at two.'
  },
  {
    topic:'Customers', question:'Add Anjali Menon as a customer.',
    reply:'I’ve started a draft for Anjali. What’s her phone number?'
  },
  {
    topic:'Invoices', question:'Any overdue invoices?',
    reply:'Just one. Malabar Homes still owes ₹12,500 on invoice 104.'
  }
];

export function OwnerAssistant({href, action}) {
  const [selected, setSelected] = useState(0);
  const {topic, question, reply} = examples[selected];
  return <>
    <div className="lp-sia-scene">
      <div className="lp-sia-portrait" aria-hidden="true">
        <div className="lp-sia-sun"/>
        <Image className="lp-sia-mascot" src="/assets/ummukulsu-front.png" width={1254} height={1254}
          sizes="(max-width: 850px) 45vw, (max-width: 1440px) 33vw, 470px" alt=""/>
        <svg className="lp-sia-rays" viewBox="0 0 90 80" fill="none" focusable="false">
          <path d="M11 42 Q10 23 17 8 M32 50 Q43 29 59 18 M46 71 Q64 62 83 62"
            stroke="currentColor" strokeWidth="6" strokeLinecap="round"/>
        </svg>
      </div>
      <div className="lp-sia-examples" role="group" aria-label="Example conversations">
        <div className="lp-sia-topics">
          {examples.map(({topic:label},index)=>
            <Button type="button" key={label} variant="light" disableRipple disableAnimation
              aria-pressed={index===selected} aria-controls="lp-sia-chat"
              onPress={()=>setSelected(index)}>{label}</Button>)}
        </div>
        <div id="lp-sia-chat">
          <div aria-live="polite" aria-atomic="true">
            <div key={topic} className="lp-sia-exchange">
              <p className="lp-sia-ask"><span className="sr-only">You ask </span>{question}</p>
              <p className="lp-sia-reply"><span className="sr-only">Ummukulsu replies </span>{reply}</p>
            </div>
          </div>
          <small>Example AI chat</small>
        </div>
      </div>
    </div>
    <Link href={href} className="lp-button lp-sia-action">{action}<ArrowRight aria-hidden="true" size={18}/></Link>
  </>;
}
