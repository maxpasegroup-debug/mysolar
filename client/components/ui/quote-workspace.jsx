'use client';

import {Button, Card, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader} from '@heroui/react';
import {ArrowLeft, ArrowRight, Building2, Check, ClipboardList, MapPin, Pencil, Plus, Search, ShieldCheck, Sun, WifiOff} from 'lucide-react';
import {motion, useReducedMotion} from 'framer-motion';
import {useCallback, useId, useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {flushSync} from 'react-dom';

export function QuoteOptional({label,children}) {
  const [open,setOpen] = useState(false);
  const id = useId();
  const reduced = useReducedMotion();
  return <div className="quote-optional">
    <Button type="button" variant="light" aria-expanded={open} aria-controls={id}
      onPress={() => setOpen(!open)} className="quote-expand">
      <Plus size={17} aria-hidden="true"/>{label}
    </Button>
    {/* Values belong to the same request even while the panel is collapsed. */}
    <motion.div id={id} initial={false} animate={{height:open?'auto':0,opacity:open?1:0}}
      transition={{duration:reduced?0:0.24,ease:[0.22,0.75,0.25,1]}}
      inert={!open} onInvalidCapture={() => flushSync(() => setOpen(true))}>
      {children}
    </motion.div>
  </div>;
}

// Matching and pagination are owned by the purchase presenter. Render its markup
// inside the existing provider before the presenter restores selection and focus.
export function QuoteResultRegion({attributes,renderChildren}) {
  const ref = useRef(null);
  const [content,setContent] = useState(null);
  useLayoutEffect(() => {
    const host = ref.current;
    function render(event) {
      event.preventDefault();
      const template = document.createElement('template');
      template.innerHTML = event.detail;
      flushSync(() => setContent(renderChildren(template.content)));
    }
    host.addEventListener('quote-content',render);
    return () => host.removeEventListener('quote-content',render);
  },[renderChildren]);
  return <div {...attributes} ref={ref}>{content}</div>;
}

const steps = [
  {label:'Request',icon:Sun},
  {label:'District',icon:MapPin},
  {label:'Companies',icon:Building2}
];

// The dashboard changes language without remounting an in-progress request.
function watchLanguage(notify) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  return () => observer.disconnect();
}
function useQuoteCopy() {
  useSyncExternalStore(watchLanguage,() => document.documentElement.lang);
  return window.CustomerLocale.text;
}

export function QuoteHeading({title}) {
  const t = useQuoteCopy();
  const translated = t(title);
  const [,number,label] = translated.match(/^(\p{N}+)[.۔]\s*(.+)$/u) || [];
  return <legend className="quote-step-heading" tabIndex={-1}>
    <span className="quote-number">{number}</span>
    <span>{(label || translated).replace(/\s*\*$/,'')}</span>
  </legend>;
}

// Keep a single form and its original input nodes, including the native controls
// used by the purchase presenter. The modal portal only hosts it while open.
function QuoteEditor({form,view}) {
  const host = useRef(null);
  useLayoutEffect(() => {
    const parent = form.parentElement;
    host.current.append(form);
    return () => { parent.append(form); };
  },[form]);
  useLayoutEffect(() => {
    host.current.closest('.quote-dialog-body').scrollTop = 0;
  },[view]);
  return <div className="quote-editor-host" ref={host}/>;
}

function CompanySearch({district}) {
  const t = useQuoteCopy();
  const reduced = useReducedMotion();
  return <div className="quote-searching" role="status">
    <div className="quote-radar" aria-hidden="true">
      {!reduced && [0,0.7].map(delay => <motion.span key={delay}
        animate={{scale:[1,2.1],opacity:[.7,0]}} transition={{duration:1.4,delay,repeat:Infinity,ease:'easeOut'}}/>)}
      <Building2 size={35} strokeWidth={1.6}/>
      <motion.i animate={reduced?{}:{x:[0,-19,-21,0],y:[0,-3,-18,0]}} transition={{duration:1.8,repeat:Infinity}}>
        <Search size={23}/>
      </motion.i>
    </div>
    <strong>{t('Searching for eligible companies…')}</strong>
    <span>{district}</span>
  </div>;
}

export function QuoteWorkspace({form}) {
  const t = useQuoteCopy();
  const [details,setDetails] = useState({});
  const [review,setReview] = useState(null);
  const reduced = useReducedMotion();
  const [step,setStep] = useState(0);
  const [open,setOpen] = useState(false);
  const [search,setSearch] = useState('idle');
  const busy = search==='pending';
  const results = step===3;
  const view = results ? search : String(step);
  const title = ['1. Choose a product or service','2. Confirm the installation location *','3. Choose your companies','Companies'][step];

  useLayoutEffect(() => {
    let reveal,started;
    function read() {
      const fields = form.elements;
      setDetails({request:fields.requestedItem.value.trim(),state:fields.state.value,district:fields.district.value});
    }
    function recipients(event) {
      setReview(event.detail);
      if (!event.detail) {
        clearTimeout(reveal);
        setSearch('idle');
      }
    }
    function matching(event) {
      clearTimeout(reveal);
      // Let the first pulse finish for fast responses. Never delay the API call.
      if (event.detail==='ready' && !reduced) {
        reveal = setTimeout(()=>setSearch('ready'), Math.max(0,540-(performance.now()-started)));
        return;
      }
      setSearch(event.detail);
      if (event.detail==='error') setReview(null);
      if (event.detail==='pending') {
        started = performance.now();
        setStep(3);
        setOpen(true);
      }
    }
    read();
    form.addEventListener('input',read);
    form.addEventListener('change',read);
    form.addEventListener('quote-review',recipients);
    form.addEventListener('quote-search',matching);
    return () => {
      clearTimeout(reveal);
      form.removeEventListener('input',read);
      form.removeEventListener('change',read);
      form.removeEventListener('quote-review',recipients);
      form.removeEventListener('quote-search',matching);
    };
  },[form,reduced]);

  function edit(index) {
    setStep(index);
    setOpen(true);
  }
  const next = useCallback(() => {
    const current = form.querySelectorAll('.quote-step')[step];
    const invalid = Array.from(current.querySelectorAll('input,textarea,select')).find(field=>!field.validity.valid);
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    setStep(step+1);
  },[step,form]);
  useLayoutEffect(() => {
    if (!open || step>1) return;
    function enter(event) {
      if (event.key==='Enter' && !event.isComposing && event.target.matches('input:not([role=combobox])')) {
        event.preventDefault();
        next();
      }
    }
    form.addEventListener('keydown',enter);
    return () => form.removeEventListener('keydown',enter);
  },[form,open,step,next]);
  function find() {
    const invalid = Array.from(form.querySelectorAll('.quote-step')).findIndex(section=>section.querySelector(':invalid'));
    if (invalid!==-1) {
      edit(invalid);
      return;
    }
    form.requestSubmit(form.querySelector('[data-operation=match]'));
  }
  const location = [details.district,details.state].filter(Boolean).join(', ');
  const values = [
    details.request || t('I am not sure yet'),
    location || t('Choose installation location'),
    review?.names.length ? review.names.join(', ') : review?.privateSave ? t('No companies found') : t('Find eligible companies')
  ];
  const ready = [!!details.request,!!details.district,!!review?.names.length];
  const start = busy ? 3 : !ready[0] ? 0 : !ready[1] ? 1 : review ? 3 : 2;
  const changeDistrict = results && review?.privateSave && search==='ready';
  return <>
    <Card as="section" className="quote-overview" shadow="none">
      <h2><ClipboardList size={21} aria-hidden="true"/>{t('Your Current Request')}</h2>
      <div className="quote-tiles">
        {steps.map(({label,icon:Icon},index) =>
          <Button key={label} type="button" variant="light" className="quote-jump" data-ready={ready[index]}
            aria-haspopup="dialog" onPress={()=>edit(index===2 && (review || busy)?3:index)} isDisabled={busy && index!==2}>
            <span className="quote-jump-icon"><Icon size={23} aria-hidden="true"/></span>
            <span className="quote-jump-copy"><span>{t(label)}</span><strong>{values[index]}</strong></span>
            <span className="quote-edit"><Pencil size={15} aria-hidden="true"/></span>
          </Button>)}
      </div>
      <div className="quote-overview-actions">
        <p><ShieldCheck size={18} aria-hidden="true"/>{t('Review who will receive your details before you send.')}</p>
        <Button type="button" radius="full" className="quote-forward quote-start" aria-haspopup="dialog"
          onPress={()=>edit(start)} endContent={<ArrowRight size={18} aria-hidden="true"/>}>
          {t(start===1?'Choose installation location':start===3?'View results':'Continue')}
        </Button>
      </div>
    </Card>
    <Modal isOpen={open} onClose={()=>setOpen(false)} placement="center" size="3xl" scrollBehavior="inside"
      backdrop="blur" classNames={{base:'quote-dialog',wrapper:'quote-dialog-wrapper',backdrop:'quote-backdrop',closeButton:'quote-close'}}>
      <ModalContent>
        <ModalHeader className="quote-dialog-heading">
          <span className="quote-progress" aria-hidden="true">
            {steps.map(({icon:Icon,label},i)=><span key={label} data-active={i<=step}>
              {i<Math.min(2,step)?<Check size={16}/>:<Icon size={16}/>}
            </span>)}
          </span>
          <span aria-live="polite">{t(title).replace(/^\p{N}+[.۔]\s*|\s*\*$/gu,'')}</span>
        </ModalHeader>
        <ModalBody className="quote-dialog-body quote-marketplace" data-view={view}>
          {results && busy && <CompanySearch district={location}/>}
          {results && search==='error' && <div className="quote-search-error" role="alert">
            <WifiOff size={30}/><strong>{t('Company search failed')}</strong>
          </div>}
          <QuoteEditor form={form} view={view}/>
        </ModalBody>
        {(!results || !busy) && <ModalFooter className="quote-dialog-actions">
          <Button type="button" variant="flat" radius="full" className="quote-back" onPress={()=>changeDistrict?edit(1):step?edit(step-1):setOpen(false)}>
            <ArrowLeft size={16} aria-hidden="true"/>{t(changeDistrict?'Change district':step?'Back':'Close')}
          </Button>
          {step<2 && <Button type="button" radius="full" className="quote-forward quote-next" onPress={next}>
            {t('Continue')}<ArrowRight size={17} aria-hidden="true"/>
          </Button>}
          {(step===2 || (results && search==='error')) &&
            <Button type="button" radius="full" className="quote-forward quote-find" onPress={find}>
              <Search size={17} aria-hidden="true"/>{t(results?'Try again':'Find eligible companies')}
            </Button>}
          {results && search==='ready' && <Button type="button" radius="full" className="quote-forward quote-confirm"
            isDisabled={!review?.privateSave && !review?.names.length}
            onPress={()=>form.requestSubmit(form.querySelector('[data-operation=send]'))}>
            {t(review?.privateSave?'Save privately':'Send quotation request')}
          </Button>}
        </ModalFooter>}
      </ModalContent>
    </Modal>
  </>;
}
