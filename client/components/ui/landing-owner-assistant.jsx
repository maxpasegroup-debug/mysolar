'use client';

import {useEffect, useRef, useState} from 'react';
import Image from 'next/image';
import {Button, Link, Spinner} from '@heroui/react';
import {ArrowRight} from 'lucide-react';
import {generatedText} from './customer-assistant.js';

const questions = [
  {topic:'Today', question:'How can I plan today’s solar site visits?'},
  {topic:'Customers', question:'What should I ask a new solar customer?'},
  {topic:'Invoices', question:'What should I check on a solar invoice?'}
];

export function OwnerAssistant({href, action}) {
  const [selected, setSelected] = useState(0);
  const [result, setResult] = useState(null);
  const request=useRef(null);
  const {topic, question} = questions[selected];
  useEffect(()=>()=>request.current?.abort(),[]);
  function select(index) {
    if(index===selected)return;
    request.current?.abort();
    request.current=null;
    setSelected(index);
    setResult(null);
  }
  async function ask() {
    if(request.current)return;
    const controller=new AbortController();
    request.current=controller;
    setResult({pending:true});
    try {
      const data=await window.Account.api('/public/assistant','POST',{prompt:question},
        {signal:controller.signal,timeout:32000});
      if(!controller.signal.aborted)setResult({reply:generatedText(data)});
    } catch {
      if(!controller.signal.aborted)setResult({failed:true});
    } finally {
      if(request.current===controller)request.current=null;
    }
  }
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
      <div className="lp-sia-examples" role="group" aria-label="Example questions">
        <div className="lp-sia-topics">
          {questions.map(({topic:label},index)=>
            <Button type="button" key={label} variant="light" disableRipple disableAnimation
              aria-pressed={index===selected} aria-controls="lp-sia-chat"
              onPress={()=>select(index)}>{label}</Button>)}
        </div>
        <div id="lp-sia-chat">
          <div aria-live="polite" aria-atomic="true">
            <div key={topic} className="lp-sia-exchange">
              <p className="lp-sia-ask"><span className="sr-only">You ask </span>{question}</p>
              {result?.reply ? <p className="lp-sia-reply" dir="auto"><span className="sr-only">Ummukulsu replies </span>{result.reply}</p>
                : result?.pending ? <Spinner color="current" size="sm" aria-label="Waiting for reply"/>
                : <>
                  {result?.failed && <small role="status">Reply unavailable.</small>}
                  <Button type="button" onPress={ask} className="lp-sia-send" endContent={<ArrowRight size={16} aria-hidden="true"/>}>
                    {result?.failed?'Try again':'Ask Ummukulsu'}
                  </Button>
                </>}
            </div>
          </div>
        </div>
      </div>
    </div>
    <Link href={href} className="lp-button lp-sia-action">{action}<ArrowRight aria-hidden="true" size={18}/></Link>
  </>;
}
