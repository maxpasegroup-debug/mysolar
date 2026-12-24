'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {Button, Card, Form, Input, Spinner} from '@heroui/react';
import {ArrowUp, ArrowUpRight, ChevronRight, FileText, GripVertical, Headphones, MapPin, MessageCircle, Package, PanelsTopLeft, Plus, ReceiptText, Sun, X} from 'lucide-react';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {WebProgress,WebSources} from './vceo-web.jsx';
import {useInterfaceLanguage} from './interface-language.js';
import {customerReply, suggestions, visitorReply, visitorSuggestions, welcomeMessage} from './customer-assistant.js';

const corner={x:1,y:1};
const clamp=value=>Math.min(1,Math.max(0,value));
const icons={catalogue:PanelsTopLeft,newQuote:FileText,quotations:ReceiptText,orders:Package,companies:MapPin,support:Headphones};

function viewport() {
  const visual=window.visualViewport;
  const width=visual?.width ?? window.innerWidth;
  const height=visual?.height ?? window.innerHeight;
  const left=visual?.offsetLeft ?? 0;
  const top=visual?.offsetTop ?? 0;
  const nav=document.querySelector('.customer-desktop-shell ~ .mobile-work-nav')?.getBoundingClientRect();
  const bottom=nav?.height && nav.top>top ? Math.min(nav.top,top+height) : top+height;
  const pad=width<600 ? 12 : 22;
  return {left:left+pad,top:top+pad,width:width-2*pad,height:bottom-top-2*pad};
}

// A relative position keeps the handle on-screen when the phone rotates or its keyboard opens.
function useChatPosition(open,path,landing) {
  const [bounds,setBounds]=useState(viewport);
  const [position,setPosition]=useState(corner);
  const gesture=useRef(null);
  const moved=useRef(false);
  const size=landing ? (bounds.width<600?94:128) : 60;
  const panelHeight=landing?454:506;
  const height=Math.min(open?panelHeight:size,bounds.height);
  const handleWidth=landing?height*1020/1260:size;
  const width=Math.min(open?366:handleWidth,bounds.width);
  const dx=bounds.width-width,dy=bounds.height-height;
  const style={width,height,left:bounds.left+dx*position.x,top:bounds.top+dy*position.y};

  useLayoutEffect(()=>{
    const update=()=>setBounds(viewport());
    const nav=document.querySelector('.customer-desktop-shell ~ .mobile-work-nav');
    const observer=new ResizeObserver(update);
    if(nav) observer.observe(nav);
    window.addEventListener('resize',update);
    const visual=window.visualViewport;
    visual?.addEventListener('resize',update);
    visual?.addEventListener('scroll',update);
    update();
    return ()=>{
      observer.disconnect();
      window.removeEventListener('resize',update);
      visual?.removeEventListener('resize',update);
      visual?.removeEventListener('scroll',update);
    };
  },[path,open]);

  useEffect(()=>{
    function move(event) {
      const start=gesture.current;
      if(!start || event.pointerId!==start.id) return;
      if(!event.buttons){gesture.current=null;return;}
      const x=event.clientX-start.x,y=event.clientY-start.y;
      if(!moved.current && Math.hypot(x,y)<6) return;
      moved.current=true;
      setPosition({x:dx?clamp(start.position.x+x/dx):start.position.x,
        y:dy?clamp(start.position.y+y/dy):start.position.y});
    }
    function end(event) {
      if(event.pointerId===gesture.current?.id) gesture.current=null;
    }
    function cancel() {gesture.current=null;}
    window.addEventListener('pointermove',move);
    window.addEventListener('pointerup',end,true);
    window.addEventListener('pointercancel',end,true);
    window.addEventListener('blur',cancel);
    return ()=>{
      window.removeEventListener('pointermove',move);
      window.removeEventListener('pointerup',end,true);
      window.removeEventListener('pointercancel',end,true);
      window.removeEventListener('blur',cancel);
    };
  },[dx,dy]);

  function begin(event) {
    if(!event.isPrimary || event.button!==0) return;
    moved.current=false;
    gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,position};
  }
  function moveKey(event) {
    const step=event.shiftKey?60:16;
    const offset={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
    if(!offset && event.key!=='Home') return;
    event.preventDefault();
    setPosition(offset?{x:clamp(position.x+offset[0]/(dx||1)),y:clamp(position.y+offset[1]/(dy||1))}:corner);
  }
  return {style,bounds,begin,moveKey,moved,faceLeft:position.x>.5};
}

function WelcomeBubble({id,anchor,bounds,visible,text}) {
  // Use the open side of the character. In the middle of a phone screen,
  // place the bubble above or below her and keep the tail aimed at her.
  const width=Math.min(bounds.width,204);
  const x=anchor.left-bounds.left;
  const available=bounds.width-anchor.width;
  const side=Math.max(x,available-x)>=width+6;
  // A generated welcome may wrap to three lines, taller than the phone launcher.
  const nearBottom=anchor.top-bounds.top>(bounds.height-anchor.height)/2;
  const placement=side ? (x>available/2?'left':'right') : nearBottom?'above':'below';
  const center=x+anchor.width/2;
  const left=Math.max(0,Math.min(center-width/2,bounds.width-width));
  return <Card id={id} role="tooltip" shadow="none" aria-hidden={!visible}
    className="ca-welcome" data-placement={placement}
    style={{width,...(side && nearBottom && {top:'auto',bottom:0}),
      ...(!side && {left:left-x,'--tail':(center-left)+'px'})}}>
    <strong><Sun size={17} strokeWidth={2.2} aria-hidden="true"/>Ummukulsu</strong>
    <span dir="auto">{text}</span>
  </Card>;
}

const translate=key=>window.CustomerLocale.text(key);

export function CustomerAssistant({userId,path,ui=translate,landing=false,Mascot}) {
  const locale=useInterfaceLanguage();
  const [open,setOpen]=useState(false);
  const [state,setState]=useState(landing?'ready':'idle');
  const [turns,setTurns]=useState([]);
  const [draft,setDraft]=useState('');
  const [pending,setPending]=useState(false);
  const [progress,setProgress]=useState(null);
  const launcher=useRef(null),input=useRef(null),log=useRef(null);
  const request=useRef(null);
  const [welcome,setWelcome]=useState(null);
  const [introVersion,setIntroVersion]=useState(0);
  const {style,bounds,begin,moveKey,moved,faceLeft}=useChatPosition(open,path,landing);
  const widget=landing?'customer-assistant ca-public':'customer-assistant';
  const title=ui('Talk to Ummukulsu');
  const tipId=useId();
  const [portraitReady,setPortraitReady]=useState(false);
  const [greeting,setGreeting]=useState(landing?'welcome':null);
  const showGreeting=portraitReady && !!greeting && !!welcome && !open;

  useEffect(()=>{
    if(!showGreeting) return;
    const timer=greeting==='welcome' ? setTimeout(()=>setGreeting(null),5000) : undefined;
    const dismiss=event=>{if(event.key==='Escape')setGreeting(null);};
    window.addEventListener('keydown',dismiss);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('keydown',dismiss);
    };
  },[showGreeting,greeting]);

  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if(landing || !open || state!=='idle') return;
    const controller=new AbortController();
    window.Account.api('/customer/sia/status','GET',undefined,{signal:controller.signal}).then(result=>{
      if(controller.signal.aborted) return;
      setState(result.enabled && result.providerAvailable && result.provider==='ummukulsu'?'ready':'disabled');
    }).catch(()=>{if(!controller.signal.aborted)setState('error');});
    return ()=>controller.abort();
  },[open,state,landing]);
  const started=turns.length>0;
  useEffect(()=>{
    if(state!=='ready' || started) return;
    const controller=new AbortController();
    const api=(url,method,body)=>window.Account.api(url,method,body,{signal:controller.signal,timeout:32000});
    setWelcome(null);
    welcomeMessage(api,landing,locale).then(text=>{
      if(!controller.signal.aborted)setWelcome(text);
    }).catch(()=>{if(!controller.signal.aborted)setWelcome('');});
    return ()=>controller.abort();
  },[state,landing,locale,started,introVersion]);
  useLayoutEffect(()=>{
    const panel=log.current;
    if(!open || !panel)return;
    panel.scrollTop=panel.scrollHeight;
    // A long sourced answer should open at its first sentence.
    if(turns.at(-1)?.answer?.web){
      const reply=panel.querySelector('.ca-turn:last-child .ca-reply');
      if(reply)panel.scrollTop+=Math.min(0,reply.getBoundingClientRect().top-panel.getBoundingClientRect().top-10);
    }
  },[open,turns,pending,Boolean(progress)]);
  useEffect(()=>{
    if(open && state==='ready' && window.matchMedia('(pointer:fine)').matches) input.current?.focus({preventScroll:true});
  },[open,state]);

  function close() {
    setOpen(false);
    requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));
  }
  function reset() {
    request.current?.abort();
    request.current=null;
    setTurns([]);setDraft('');setPending(false);setProgress(null);
    input.current?.focus();
  }
  async function send(prompt,option,retry=false) {
    const text=prompt.trim();
    if(!text || request.current || state!=='ready' || (!landing && window.Account.user?.id!==userId)) return;
    const history=retry ? turns.slice(0,-1) : turns;
    const previous=history.at(-1)?.answer;
    const controller=new AbortController();
    request.current=controller;
    if(!retry)setDraft('');
    setPending(true);
    setTurns([...history.slice(-39),{text}]);
    const api=(url,method='GET',body,options)=>window.Account.api(url,method,body,{
      signal:controller.signal,timeout:32000,onProgress:options?.onProgress
    });
    const onProgress=event=>{
      if(!controller.signal.aborted && request.current===controller)setProgress(event);
    };
    let answer,failure;
    try {
      const question={prompt:text,option,previous,api,locale,onProgress};
      answer=landing
        ? await visitorReply({...question,signedIn:window.Account.user?.accountType==='customer'})
        : await customerReply(question);
    } catch (error) {
      if(controller.signal.aborted) return;
      failure=error.retryAfter?'Please wait a moment before asking again.':
        ['WEB_NO_MATCH','WEB_UNAVAILABLE'].includes(error.code)?error.message:'Reply unavailable. Please try again.';
    }
    if(controller.signal.aborted) return;
    request.current=null;
    setPending(false);
    setProgress(null);
    if(!landing && window.Account.user?.id!==userId) {
      setTurns([]);setState('disabled');return;
    }
    setTurns(old=>[...old.slice(0,-1),{text,answer,option,failure}]);
  }
  function follow(option) {
    if(option.href) {
      setOpen(false);
      if(['/support','/solar-basics'].includes(option.href)) window.location.assign(option.href);
      else window.Account.navigate(option.href);
    } else {
      void send(option.id?option.label:translate(option.label),option);
    }
  }
  function options(items) {
    return <div className="ca-options">{items.map(option=>{
      const Icon=!option.id && icons[option.topic];
      const End=option.href?ArrowUpRight:ChevronRight;
      return <Button type="button" key={option.id||option.href||option.topic} variant="flat" size="sm"
        onPress={()=>follow(option)} isDisabled={pending} className="ca-choice">
        {Icon && <Icon size={16} aria-hidden="true"/>}
        <span dir="auto">{option.id||option.href?.startsWith('/product?')?option.label:translate(option.label)}</span>
        <End size={15} aria-hidden="true"/>
      </Button>;
    })}</div>;
  }

  if(!open) return <div className={widget+' ca-handle'} style={style} data-face-left={landing && faceLeft ? true : undefined}
    onPointerDownCapture={event=>{if(landing)setGreeting(null);begin(event);}} onKeyDownCapture={moveKey}
    onPointerEnter={event=>{
      if(landing && event.pointerType!=='touch' && !event.buttons && greeting!=='focus')setGreeting('hover');
    }}
    onPointerLeave={()=>{if(greeting==='hover')setGreeting(null);}}
    onFocusCapture={event=>{if(landing && event.target.matches(':focus-visible'))setGreeting('focus');}}
    onBlurCapture={()=>{if(greeting==='focus')setGreeting(null);}}>
    {landing && welcome && <WelcomeBubble id={tipId} anchor={style} bounds={bounds} visible={showGreeting} text={welcome}/>}
    <Button ref={launcher} isIconOnly radius="full" type="button" className="ca-launcher" disableRipple={landing}
      aria-label={title} title={landing?undefined:title} aria-haspopup="dialog" aria-expanded={false}
      aria-describedby={showGreeting?tipId:undefined}
      aria-description="Drag or use the arrow keys to move. Home returns to the bottom corner."
      onPress={event=>{
        if(moved.current && !['keyboard','virtual'].includes(event.pointerType))return;
        setGreeting(null);
        setOpen(true);
      }}>
      {Mascot ? <Mascot onPortrait={setPortraitReady}/> : <UmmukulsuAvatar size={54}/>}
      <span className="ca-badge"><MessageCircle size={15} strokeWidth={2.3} aria-hidden="true"/></span>
    </Button>
  </div>;

  return <Card shadow="none" className={widget+' ca-panel'} style={style} role="dialog" aria-label={title}
    onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
    <div className="ca-header">
      <div className="ca-handle ca-identity" onPointerDownCapture={begin}>
        <GripVertical size={15} aria-hidden="true"/>
        <UmmukulsuAvatar size={40}/>
        <div><strong>Ummukulsu</strong><span>Solar assistant</span></div>
      </div>
      <Button type="button" isIconOnly size="sm" variant="light" radius="full" aria-label={ui('New chat')}
        title={ui('New chat')} onPress={reset} isDisabled={!turns.length&&!draft}><Plus size={18}/></Button>
      <Button type="button" isIconOnly size="sm" variant="light" radius="full" aria-label={ui('Close')}
        onPress={close}><X size={19}/></Button>
    </div>
    <div className="ca-log" ref={log} role="log" aria-label={ui('Chat')} aria-live="polite">
      {state==='idle' && <Spinner size="sm" color="current" aria-label={translate('Loading…')}/>}
      {['error','disabled'].includes(state) && <>
        <small role="status">{ui('The assistant is unavailable right now.')}</small>
        {state==='error'&&<Button size="sm" variant="flat" onPress={()=>setState('idle')}>{translate('Try again')}</Button>}
        {options([{label:'Contact Us',href:'/support'}])}
      </>}
      {state==='ready' && <>
        {welcome && <p className="ca-reply" dir="auto">{welcome}</p>}
        {!started && welcome===null && <Spinner size="sm" color="current" aria-label={translate('Loading…')}/>}
        {!started && welcome==='' && <>
          <small role="status">{ui('Greeting unavailable.')}</small>
          <Button size="sm" variant="flat" onPress={()=>setIntroVersion(version=>version+1)}>{translate('Try again')}</Button>
        </>}
        {!turns.length && options(landing?visitorSuggestions:suggestions)}
        {turns.map(({text,answer,option,failure},index)=><div key={index} className="ca-turn">
          <p className="ca-question" dir="auto">{text}</p>
          {answer?.text && <p className="ca-reply" dir="auto">{answer.text}</p>}
          {answer?.web && <WebSources web={answer.web}/>}
          {answer?.empty && <small role="status">{ui('No results found.')}</small>}
          {answer?.options && options(answer.options)}
          {failure && <small role="alert">{ui(failure)}</small>}
          {failure && index===turns.length-1 && <Button variant="flat" size="sm"
            onPress={()=>send(text,option,true)}>{translate('Try again')}</Button>}
        </div>)}
        {pending && (progress ? <WebProgress {...progress}/> :
          <div className="ca-reply ca-pending" role="status" aria-label={ui('Ummukulsu is replying…')}><i/><i/><i/></div>)}
      </>}
    </div>
    <Form className="ca-composer" onSubmit={event=>{event.preventDefault();void send(draft);}}>
      <Input aria-label={ui('Message Ummukulsu…')} placeholder={ui('Message Ummukulsu…')} isDisabled={state!=='ready'}
        value={draft} onValueChange={setDraft} autoComplete="off" maxLength={1200} enterKeyHint="send"
        classNames={{base:'ca-input',inputWrapper:'ca-field',input:'ca-text'}}
        endContent={<Button isIconOnly type="submit" size="sm" radius="full" aria-label={ui('Send message')}
          className="ca-send" isDisabled={pending||!draft.trim()||state!=='ready'}><ArrowUp size={19}/></Button>}/>
    </Form>
  </Card>;
}
