'use client';

import {Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button, Chip, Drawer, DrawerBody, DrawerContent, DrawerHeader, Dropdown, DropdownItem,
  DropdownMenu, DropdownSection, DropdownTrigger, Input, Listbox, ListboxItem, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, Skeleton, Textarea} from '@heroui/react';
import {ArrowDown, ArrowUp, ArrowUpRight, AudioLines, Boxes, Building2, Check, ChevronDown, ClipboardCheck,
  Copy, Globe, History, Languages, LibraryBig, LoaderCircle, MessageSquare, Mic, PanelRightClose, Plus, Radar, Search, SearchX, SlidersHorizontal, Square,
  Trash2, TrendingUp, Users, Volume2, Wallet, X} from 'lucide-react';
import {searchChatLanguages} from '../../../shared/chat-languages.js';
import {ui} from './vceo-copy.js';
import {copyWebReply,WebProgress,WebSources} from './vceo-web.jsx';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {useVoice} from './vceo-voice.js';
import {spokenText} from './vceo-playback.js';
import {useWelcomeIntro} from './vceo-welcome.js';
import {animateCottage} from './vceo-cottage.js';
import {VoiceMode} from './vceo-voice-mode.jsx';
import {MascotJourney} from './vceo-mascot.jsx';
import {reviewDefaults,reviewLabel} from './vceo-owner-forms.js';
import {dashboardCommand,workspaceReply} from './vceo-workspace.js';
import {OwnerAction,OwnerReceipt} from './vceo-owner-action.jsx';
import {PlanDrawer} from './vceo-autopilot.jsx';
import {SetupChoices} from './vceo-setup-choices.jsx';
import {guideReply,registrationReply,setupIntent,teamIntent,employeeReview,ownerIntent,ownerResources} from '../../../shared/vceo-owner.js';
import {WorkflowLink} from './vceo-views.jsx';


const statusPrompt={label:'Setup status',prompt:'What is my current account setup status?',Icon:Building2};
const PAGE_PROMPTS=[
  {label:'Page actions',prompt:'What can I do here?',Icon:SlidersHorizontal},
  {label:'Tasks',prompt:'List my open tasks',Icon:ClipboardCheck},
  {label:'Priorities',prompt:'What needs my attention today?',Icon:Radar}
];
const QUICK_PROMPTS = [
  {label:'Priorities', prompt:'What needs my attention today?', Icon:Radar},
  {label:'Team', prompt:'Review my team', Icon:Users},
  {label:'Sales', prompt:'Grow sales', Icon:TrendingUp},
  statusPrompt,
  {label:'Cash', prompt:'Collect cash', Icon:Wallet},
  {label:'Operations', prompt:'Check stock & service', Icon:Boxes},
  {label:'Summary', prompt:'Show my business summary', Icon:ClipboardCheck}
];
const SETUP_PROMPTS = [
  statusPrompt,
  {label:'Add member',prompt:'Add team member',Icon:Users},
  {label:'Dashboard',prompt:'How do I set up my dashboard?',Icon:Radar},
  {label:'Sales',prompt:'Plan my first sales week',Icon:TrendingUp},
  {label:'Enquiries',prompt:'Draft a lead follow-up',Icon:MessageSquare},
  {label:'Team',prompt:'Help me organize my team',Icon:Users}
];

function Cottage({paused}) {
  const canvas=useRef(null);
  const garden=useRef(null);
  useEffect(()=>{
    garden.current=animateCottage(canvas.current);
    return ()=>garden.current.dispose();
  },[]);
  useEffect(()=>{garden.current.pause(paused);},[paused]);
  return <canvas className="vc-cottage" width="736" height="736" ref={canvas} aria-hidden="true"/>;
}

function ChatTools({prompts,prepareQuestion,voice}) {
  const label=ui('Settings')+' · '+ui('Suggested questions');
  const selected=active=>active ? {'aria-current':true,endContent:<Check size={16} aria-hidden="true"/>} : {};
  return <Dropdown placement="top-start" classNames={{content:'vc-tools-menu'}}>
    <DropdownTrigger>
      <Button type="button" variant="light" className="vc-round vc-tools" isIconOnly
        aria-label={label} title={label}><SlidersHorizontal size={18}/></Button>
    </DropdownTrigger>
    <DropdownMenu aria-label={label} className="vc-tools-list">
      <DropdownSection title={ui('Suggested questions')} showDivider>
        {prompts.map(({prompt,Icon})=><DropdownItem key={prompt} startContent={<Icon size={16}/>}
          onPress={()=>prepareQuestion(prompt)}>{prompt}</DropdownItem>)}
      </DropdownSection>
      <DropdownSection title={ui('Voice language')}>
        {voice.canRecord && <DropdownItem key="whisper" {...selected(voice.language==='whisper')}
          onPress={()=>voice.setLanguage('whisper')}>Auto · Recording</DropdownItem>}
        <DropdownItem key="en-IN" {...selected(voice.language==='en-IN')}
          onPress={()=>voice.setLanguage('en-IN')}>English · Live dictation</DropdownItem>
        <DropdownItem key="ml-IN" {...selected(voice.language==='ml-IN')}
          onPress={()=>voice.setLanguage('ml-IN')}>മലയാളം · Live dictation</DropdownItem>
      </DropdownSection>
    </DropdownMenu>
  </Dropdown>;
}

function ChatAnimation({kind}) {
  const container = useRef(null);
  useEffect(() => {
    let dispose;
    let active = true;
    import('./vceo-reply.js').then(({playChatAnimation}) => {
      if (active) dispose = playChatAnimation(container.current,kind);
    }).catch(() => { /* CSS dots remain visible if the player cannot load. */ });
    return () => {
      active = false;
      dispose?.();
    };
  }, [kind]);
  return <span ref={container} aria-hidden="true" className="vc-wave"/>;
}

function PendingReply() {
  return <div className="vc-message vceo vc-replying">
    <ChatAnimation kind="reply"/>
    <span role="status">{ui('Ummukulsu is replying…')}</span>
  </div>;
}

const date = new Intl.DateTimeFormat(undefined,{day:'numeric', month:'short'});
const time = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const range = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function shortDate(value) {
  const when = new Date(value);
  return when.toDateString() === new Date().toDateString() ? time.format(when) : date.format(when);
}

function HistorySkeleton({appending}) {
  return <div className="vc-history-skeleton" aria-hidden="true">
    {Array.from({length:appending ? 2 : 5},(_,index)=>
      <div key={index} className="vc-thread-skeleton">
        <Skeleton className="vc-chat-skeleton vc-skeleton-icon"/>
        <div className="vc-skeleton-lines">
          <Skeleton className="vc-chat-skeleton vc-skeleton-title"/>
          <Skeleton className="vc-chat-skeleton vc-skeleton-meta"/>
        </div>
      </div>
    )}
  </div>;
}

function historyRows(items,locale,today) {
  const yesterday=new Date(today);
  yesterday.setDate(yesterday.getDate()-1);
  const relative=new Intl.RelativeTimeFormat(locale,{numeric:'auto'});
  const clock=new Intl.DateTimeFormat(locale,{hour:'numeric',minute:'2-digit'});
  const calendar=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric'});
  let lastDay;
  return items.map(item=>{
    const updated=new Date(item.updated);
    const day=new Date(updated).setHours(0,0,0,0);
    let heading;
    if (day!==lastDay) {
      heading=day===today ? relative.format(0,'day') :
        day===yesterday.getTime() ? relative.format(-1,'day') : calendar.format(updated);
      lastDay=day;
    }
    return {item,heading,timestamp:clock.format(updated)};
  });
}

function ChatHistory({account, base, available, checking, currentId, onOpen, onDelete, onPriorities, tools,
  busy, revision, compact, drawer, onClose}) {
  const [search,setSearch] = useState('');
  const [pagination,setPagination] = useState({page:1,revision});
  const page=pagination.revision===revision ? pagination.page : 1;
  const [items,setItems] = useState([]);
  const locale=document.documentElement.lang || undefined;
  const today=new Date().setHours(0,0,0,0);
  const rows=useMemo(()=>historyRows(items,locale,today),[items,locale,today]);
  const [more,setMore] = useState(false);
  const [loading,setLoading] = useState(true);
  const pending = checking || (available && loading);
  const [error,setError] = useState('');
  const [confirm,setConfirm] = useState(null);
  const [retry,setRetry] = useState(0);
  const enabled=available && (!compact || drawer);
  useEffect(()=>{
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const query = new URLSearchParams({page,search:search.trim()});
        const data = await account.api(base+'/history/chats?'+query,'GET',undefined,{signal:controller.signal});
        if (controller.signal.aborted) return;
        setItems(prev => page===1 ? data.items : [...prev,...data.items.filter(it=>!prev.some(old=>old.id===it.id))]);
        setMore(data.more);
      } catch {
        if (!controller.signal.aborted) setError('Couldn’t load chats.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },search ? 240 : 0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[account,base,enabled,search,page,revision,retry]);

  const archive=<div className="vc-archive">
    <div className="vc-archive-title">
      <History size={20} aria-hidden="true"/><h2>{ui('Chat history')}</h2>
      <Button isIconOnly radius="full" variant="light" className="vc-archive-close" onPress={onClose}
        aria-label={ui('Close')+' · '+ui('Chat history')} title={ui('Close')}>
        {compact ? <X size={18}/> : <PanelRightClose size={17}/>}
      </Button>
    </div>
    {checking && <Skeleton aria-hidden="true" className="vc-chat-skeleton vc-skeleton-search"/>}
    {available && <Input isClearable type="search" size="sm" aria-label={ui('Search chats')} placeholder={ui('Search chats')}
      startContent={<Search size={16} aria-hidden="true"/>} classNames={{inputWrapper:'vc-search-field',input:'!outline-none'}}
      value={search} maxLength={100} onValueChange={value=>{
        if (value===search) return;
        setLoading(true);setSearch(value);setPagination({page:1,revision});setConfirm(null);setItems([]);setMore(false);
      }}/>}
    {pending && <span className="sr-only" role="status">{ui('Loading chats…')}</span>}
    <div className="vc-chat-list vc-scroll" aria-busy={pending}>
      {!available && !checking ? <div className="vc-history-empty"><History size={22} aria-hidden="true"/><p>Saved chats are unavailable for this workspace.</p></div> : <>
        {rows.map(({item,heading,timestamp})=><Fragment key={item.id}>
          {heading && <h3 className="vc-history-day"><span>{heading}</span></h3>}
          <div className="vc-thread" data-selected={item.id===currentId}>
            <Button isDisabled={busy} variant="light" className="vc-thread-open" aria-current={item.id===currentId?'true':undefined}
              onPress={()=>{setConfirm(null);onOpen(item.id);}} title={item.title}>
              <MessageSquare size={16} aria-hidden="true"/>
              <span><strong dir="auto">{item.title}</strong>
                <small><time dir="auto" dateTime={item.updated}>{timestamp}</time> · <bdi>{item.turns} {ui(item.turns===1?'question':'questions')}</bdi></small>
              </span>
            </Button>
            <Button isIconOnly radius="full" variant="light" size="sm" className="vc-thread-delete" aria-label={ui('Delete')+' · '+item.title}
              onPress={()=>setConfirm(item.id)} isDisabled={busy}><Trash2 size={15}/></Button>
          </div>
        </Fragment>)}
        {!items.length && !pending && !error && <div className="vc-history-empty">
          {search ? <SearchX size={22} aria-hidden="true"/> : <MessageSquare size={22} aria-hidden="true"/>}
          <p>{ui(search ? 'No matching chats.' : 'Your saved chats will appear here.')}</p>
        </div>}
        {pending && (!items.length || page>1) && <HistorySkeleton appending={items.length>0}/>}
        {error && <div role="alert"><p>{error}</p><Button size="sm" className="vc-link" onPress={()=>setRetry(n=>n+1)}>{ui('Try again')}</Button></div>}
        {more && !pending && !error && <Button size="sm" className="vc-link" onPress={()=>setPagination({page:page+1,revision})}>{ui('Load more')}</Button>}
      </>}
    </div>
    {(onPriorities || tools) && <div className="vc-history-tools">
      {onPriorities && <Button className="vc-link" onPress={onPriorities}><ClipboardCheck size={16}/>{ui('Today’s Priorities')}</Button>}
      {tools && <Button as="a" href="#/sia" className="vc-link"><ArrowUpRight size={16}/>{ui('Briefing tools')}</Button>}
    </div>}
    <Modal isOpen={Boolean(confirm)} onClose={()=>{if(!busy)setConfirm(null);}} placement="center" size="sm"
      hideCloseButton classNames={{base:'vc-delete-modal',backdrop:'vc-delete-backdrop',wrapper:'vc-delete-wrapper'}}>
      <ModalContent>
        {(onClose)=><>
          <ModalHeader className="vc-delete-head">
            <span className="vc-delete-icon" aria-hidden="true"><Trash2 size={17}/></span>
            <span>{ui('Delete this chat?')}</span>
          </ModalHeader>
          <ModalBody className="vc-delete-body">
            <p>{ui('This removes the chat from your history.')}</p>
          </ModalBody>
          <ModalFooter className="vc-delete-actions">
            <Button size="sm" variant="flat" className="vc-delete-cancel" isDisabled={busy} onPress={onClose}>{ui('Cancel')}</Button>
            <Button size="sm" color="danger" className="vc-delete-confirm" isDisabled={busy} onPress={async()=>{
              const id=confirm;
              setConfirm(null);
              if (await onDelete(id)) setItems(list=>list.filter(item=>item.id!==id));
              else setError('Couldn’t delete this chat.');
            }}>{ui('Delete')}</Button>
          </ModalFooter>
        </>}
      </ModalContent>
    </Modal>
  </div>;

  // Keep the query and loaded rows above the drawer's mount/unmount boundary.
  if (!compact) return archive;
  const rtl=document.dir==='rtl';
  return <Drawer placement={rtl?'left':'right'} size="xs" isOpen={drawer} onClose={onClose}
    hideCloseButton classNames={{wrapper:'vc-archive-wrapper',backdrop:'vc-archive-backdrop'}}
    disableAnimation={matchMedia('(prefers-reduced-motion: reduce)').matches}
    motionProps={{variants:{
      enter:{x:'0%',transition:{duration:.36,ease:[.22,.8,.24,1]}},
      exit:{x:rtl?'-100%':'100%',transition:{duration:.26,ease:[.4,0,.6,1]}}
    }}}>
    <DrawerContent className="vc-archive-drawer">
      <DrawerHeader className="sr-only">{ui('Chat history')}</DrawerHeader>
      <DrawerBody className="vc-archive-body">{archive}</DrawerBody>
    </DrawerContent>
  </Drawer>;
}

function Evidence({fact,allowedPath}) {
  const [expanded,setExpanded] = useState(false);
  const report = fact.report;
  const hasLink = fact.href?.startsWith('/distributor/') && allowedPath(fact.href);
  return <li>
    {report ? <>
      <strong>{report.title}</strong>
      <small>{range.formatRange(new Date(report.period.from),new Date(report.period.to))} · India time</small>
      <dl className="vc-report-lines">
        {report.metrics.slice(0,expanded ? undefined : 3).map(row=><div key={row.label}>
          <dt>{row.label}</dt><dd>{row.value}</dd>
        </div>)}
      </dl>
      {expanded && <small>{report.notice}</small>}
    </> : <><small>{fact.label}</small><p>{fact.text}</p></>}
    {(hasLink || report) && <div className="vc-fact-actions">
      {report && <Button variant="light" className="vc-link" size="sm" aria-expanded={expanded}
        onPress={()=>setExpanded(value=>!value)}>{expanded ? 'Show less' : 'Details'}</Button>}
      {hasLink && <WorkflowLink label="View source" path={fact.href}/>}
    </div>}
  </li>;
}

function LanguagePicker({current,onClose,onSelect}) {
  const [query,setQuery] = useState('');
  const list = useRef(null);
  const results = searchChatLanguages(query);
  useLayoutEffect(()=>{if (list.current) list.current.scrollTop = 0;},[query]);

  function searchKey(event) {
    if (!results.length || event.nativeEvent.isComposing) return;
    if (event.key==='ArrowDown') {
      event.preventDefault();
      list.current?.querySelector('[role="option"]')?.focus();
    } else if (event.key==='Enter' && query.trim()) {
      event.preventDefault();
      onSelect(results[0]);
    }
  }
  return <Modal isOpen onClose={onClose} placement="center" size="md" hideCloseButton
    classNames={{base:'vc-translate-modal',backdrop:'vc-delete-backdrop',wrapper:'vc-delete-wrapper'}}>
    <ModalContent>
      {()=><>
        <ModalHeader className="vc-translate-head">
          <span className="vc-translate-icon" aria-hidden="true"><Languages size={18}/></span>
          <span>{ui('Translate message')}</span>
          <Button isIconOnly size="sm" radius="full" variant="light" className="vc-translate-close" aria-label={ui('Close')} onPress={onClose}>
            <X size={17}/></Button>
        </ModalHeader>
        <ModalBody className="vc-translate-body">
          <Input autoFocus isClearable type="search" size="sm" aria-label={ui('Search languages')} placeholder={ui('Search languages')}
            startContent={<Search size={16} aria-hidden="true"/>} classNames={{inputWrapper:'vc-search-field',input:'!outline-none'}}
            value={query} maxLength={80} onKeyDown={searchKey} onValueChange={setQuery} onClear={()=>setQuery('')}/>
          <div ref={list} className="vc-language-list vc-scroll">
            {results.length ? <Listbox aria-label={ui('Languages')} variant="light" selectionMode="single"
              onAction={code=>onSelect(results.find(item=>item.code===code))}
              selectedKeys={current ? [current] : []} hideSelectedIcon>
              {results.map(language=><ListboxItem key={language.code} className="vc-language-option"
                textValue={language.name}
                endContent={language.code===current ? <Check size={16}/> : null}>
                <strong lang={language.code}><bdi>{language.native}</bdi></strong>
                <small lang="en" dir="ltr">{language.name} · {language.code}</small>
              </ListboxItem>)}
            </Listbox> : <p role="status">{ui('No languages found.')}</p>}
          </div>
          <small className="vc-translate-note">{ui('Only this message is translated.')}</small>
        </ModalBody>
      </>}
    </ModalContent>
  </Modal>;
}

function Message({account,base,onComplete,message,allowedPath,voice,followUp,arriving,canTranslate,onTranslate,setupRef}) {
  const owner = message.from === 'owner';
  const generated = !owner && message.provider==='ummukulsu';
  const [copied,setCopied] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const [translation,setTranslation] = useState(null);
  const [original,setOriginal] = useState(false);
  const [picker,setPicker] = useState(false);
  const [translating,setTranslating] = useState(false);
  const [translationError,setTranslationError] = useState('');
  const translationRequest = useRef(null);
  const speaking = voice.speaking === message.id;
  const preparing = voice.preparing === message.id;
  const translated = Boolean(translation && !original);
  const displayedText = translated ? translation.text : message.text;
  const displayedLanguage = translated ? translation.language.code : undefined;
  const approximate = !owner && translated && voice.directLanguages && !voice.directLanguages.includes(displayedLanguage);
  const preload = Boolean(generated && (followUp || translated) && displayedText && !translating && !voice.listening);
  useEffect(()=>{
    if (preload) return voice.warm(displayedText,displayedLanguage);
  },[preload,voice.warm,displayedText,displayedLanguage]);
  useEffect(()=>{
    if (!copied) return;
    const timer = setTimeout(()=>setCopied(false),1800);
    return ()=>clearTimeout(timer);
  },[copied]);
  useEffect(()=>()=>translationRequest.current?.abort(),[canTranslate]);

  function cancelTranslation() {
    translationRequest.current?.abort();
    translationRequest.current = null;
    setTranslating(false);
  }

  function showOriginal(value) {
    voice.silence(message.id);
    setCopied(false);
    setOriginal(value);
  }

  async function translate(language) {
    if (!language || translationRequest.current) return;
    setPicker(false);
    setTranslationError('');
    if (translation?.language.code === language.code) return showOriginal(false);
    const controller = new AbortController();
    translationRequest.current = controller;
    setTranslating(true);
    try {
      const result = await onTranslate(message.text, language.code, controller.signal);
      if (controller.signal.aborted) return;
      if (typeof result?.translation !== 'string' || !result.translation.trim())
        throw new Error(ui('Couldn’t translate this message. Please try again.'));
      setTranslation({text:result.translation, language});
      showOriginal(false);
    } catch (error) {
      if (controller.signal.aborted) return;
      setTranslationError(error?.message || ui('Couldn’t translate this message. Please try again.'));
    } finally {
      if (translationRequest.current === controller) {
        translationRequest.current = null;
        setTranslating(false);
      }
    }
  }

  return <article className={'vc-message '+message.from} data-arriving={arriving || undefined}>
    <div className="vc-message-line">
      {generated && <UmmukulsuAvatar size={26}/>}
      <strong>{owner ? ui('You') : generated ? 'Ummukulsu' : message.tool ? ui('Workspace tools') : ui('Chat history')}</strong>
      {message.source==='Company records' && <small>Company records</small>}
      {message.at && <time dateTime={message.at} title={new Date(message.at).toLocaleString()}>{shortDate(message.at)}</time>}
    </div>
    {message.notice && <small className="vc-notice">{message.notice}</small>}
    {translation && <div className="vc-translation-note">
      <Languages size={13} aria-hidden="true"/>
      {translated && <span>{ui('Translated to {language}').replace('{language}', translation.language.native)}</span>}
      {approximate && <span>· {ui('Approximate pronunciation')}</span>}
      <Button size="sm" variant="light" className="vc-link" onPress={()=>showOriginal(!original)}>
        {ui(original ? 'Show translation' : 'Show original')}</Button>
    </div>}
    {message.text && <p className={message.setupSummary?'vc-setup-summary':undefined}
      lang={displayedLanguage || message.review?.language} dir="auto">{displayedText}</p>}
    {generated && message.web && <WebSources web={message.web}/>}
    {message.companyName && <div className="vc-setup-row"><strong dir="auto">{message.companyName}</strong></div>}
    {message.setupStatus && <div className="vc-setup-row">
      <strong>{message.setupStatus.name}</strong>
      {message.setupStatus.lifecycle && <span>{message.setupStatus.lifecycle}</span>}
      {message.setupStatus.total && <span>{message.setupStatus.current} / {message.setupStatus.total}</span>}
    </div>}
    {translationError && <small className="vc-translate-error" role="alert">{translationError}</small>}
    {message.summary && message.facts?.length>0 ? <>
      <div className="vc-links" aria-label="Dashboard counts">
        {message.facts.slice(0,expanded?undefined:4).map(fact=>
          <Chip key={fact.id} variant="flat" className="vc-count">{fact.label} <strong>{fact.text}</strong></Chip>)}
      </div>
      {message.facts.length>4 && <Button size="sm" variant="light" className="vc-link" aria-expanded={expanded}
        onPress={()=>setExpanded(value=>!value)}>{expanded?'Show fewer':'Show all metrics'}<ChevronDown size={14}/></Button>}
    </> : message.facts?.length>0 && <>
      {message.text && <Button size="sm" variant="light" className="vc-link vc-sources" aria-expanded={expanded}
        onPress={()=>setExpanded(value=>!value)}>{message.facts.length===1?'View source':'Sources ('+message.facts.length+')'}<ChevronDown size={14}/></Button>}
      {(!message.text || expanded) && <ul className="vc-evidence">{message.facts.map(fact=>
        <Evidence key={fact.id} fact={fact} allowedPath={allowedPath}/>)}</ul>}
    </>}
    {message.receipt && <OwnerReceipt text={message.receipt}/>}
    {message.pageAction && <Button size="sm" radius="full" className="vc-primary vc-review"
      onPress={message.pageAction.apply}>{message.pageAction.label}</Button>}
    {message.review && message.fresh && !message.receipt && (message.review.resource==='setup' && message.review.operation==='decisions'
      ? <SetupChoices account={account} base={base} review={message.review} answerRef={setupRef}
        autoOpen={message.autoOpen} onComplete={(receipt,actions,summary)=>onComplete(message.id,receipt,actions,summary || '')}/>
      : <OwnerAction account={account} review={message.review}
        autoOpen={message.autoOpen} requestId={message.fresh} onComplete={text=>onComplete(message.id,text)}/>)}
    {message.pilot && message.fresh && message.pilotCompany===account.activeCompany?.id
      ? <PlanDrawer company={message.pilotCompany}/>
      : message.actions?.length>0 && <div className="vc-links">{message.actions.filter(action=>allowedPath(action.path))
      .map(action=><WorkflowLink key={action.path} {...action}/>)}</div>}
    {generated && message.text && <div className="vc-answer-tools">
      {voice.canSpeak && spokenText(displayedText) && <Button isIconOnly radius="full" size="sm" variant="light" data-active={speaking}
        aria-label={ui(speaking?'Stop reading':'Read aloud')} title={ui(speaking?'Stop reading':'Read aloud')}
        isDisabled={Boolean(voice.listening)} onPress={()=>voice.speak(message.id,displayedText,displayedLanguage)}>
        {speaking ? (preparing ? <LoaderCircle className="vc-speaking-loader" size={17}/> : <Square size={14} fill="currentColor"/>) : <Volume2 size={18}/>}</Button>}
      {canTranslate && <Button type="button" radius="full" size="sm" variant="light" className="vc-translate-button" data-active={translated || translating}
        aria-label={translating ? ui('Translating…')+' '+ui('Cancel') : ui('Translate')} title={ui(translating?'Cancel':'Translate')}
        aria-haspopup={translating ? undefined : 'dialog'} onPress={translating ? cancelTranslation : ()=>setPicker(true)}>
        {translating ? <LoaderCircle className="vc-speaking-loader" size={17}/> : <Languages size={17}/>}
        <span>{ui(translating?'Cancel':'Translate')}</span>
      </Button>}
      {navigator.clipboard && <Button isIconOnly radius="full" size="sm" variant="light" data-active={copied==='Copied'}
        aria-label={ui('Copy reply')} title={ui('Copy reply')}
        onPress={async()=>{try {await navigator.clipboard.writeText(copyWebReply(displayedText,message.web));setCopied('Copied');} catch {setCopied('Copy unavailable');}}}>
        {copied==='Copied'?<Check size={17}/>:<Copy size={16}/>}</Button>}
      {copied && <small role="status" className={copied==='Copied'?'sr-only':undefined}>{ui(copied)}</small>}
      {followUp && message.followUp && <Button className="vc-link vc-follow" radius="full" size="sm" variant="light"
        onPress={()=>followUp(message.followUp)}>{message.followUp}<ArrowUpRight size={14}/></Button>}
      {picker && canTranslate && <LanguagePicker current={translation?.language.code} onClose={()=>setPicker(false)} onSelect={translate}/>}
    </div>}
  </article>;
}

function Conversation({account,base,onComplete,messages,asking,progress,liveTurn,allowedPath,more,loadEarlier,loading,voice,prepareQuestion,canTranslate,onTranslate,setupRef}) {
  const log = useRef(null);
  const follow = useRef(true);
  const [away,setAway] = useState(false);
  const latest = messages.at(-1);
  const live = liveTurn && (latest.id===liveTurn || latest.id===liveTurn+'-reply');
  const previousHeight = useRef(null);
  // Keep the end in view while a multiline draft grows or collapses. Leave
  // the scroll position alone when someone has scrolled up to read.
  useLayoutEffect(()=>{
    const node = log.current;
    let height = node.clientHeight;
    const observer = new ResizeObserver(()=>{
      if (height===node.clientHeight) return;
      height=node.clientHeight;
      if (follow.current && previousHeight.current===null && node.lastElementChild?.offsetHeight<=height)
        node.scrollTop=node.scrollHeight;
    });
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    const node = log.current;
    if (previousHeight.current !== null && !loading) {
      node.scrollTop += node.scrollHeight - previousHeight.current;
      previousHeight.current = null;
      return;
    }
    if (loading || previousHeight.current !== null) return;
    if (follow.current || latest?.from === 'owner') {
      const last = node.lastElementChild;
      if (!last) return;
      const tall = last.offsetHeight > node.clientHeight;
      const smooth = live && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      node.scrollTo({top:tall ? last.offsetTop : node.scrollHeight,behavior:smooth?'smooth':'instant'});
    }
  },[latest,asking,loading,live]);
  return <div className="vc-messages">
    <div ref={log} role="log" aria-label={ui('Chat')} aria-live="polite" tabIndex={0}
      className="vc-log vc-scroll" onScroll={({currentTarget:node})=>{
        follow.current = node.scrollHeight-node.clientHeight-node.scrollTop < 48;
        setAway(!follow.current);
      }}>
      {more && <Button size="sm" className="vc-link vc-earlier" isDisabled={Boolean(loading || asking)} onPress={()=>{
        previousHeight.current = log.current.scrollHeight;
        loadEarlier();
      }}>{loading ? <>
        <span className="sr-only" role="status">{ui('Loading chats…')}</span>
        <Skeleton aria-hidden="true" className="vc-chat-skeleton vc-skeleton-earlier"/>
      </> : ui('Earlier messages')}</Button>}
      {messages.map(message=><Message key={message.id} account={account} base={base} onComplete={onComplete} message={message} allowedPath={allowedPath}
        arriving={live && message===latest} canTranslate={canTranslate} onTranslate={onTranslate}
        setupRef={message===latest ? setupRef : null}
        voice={voice} followUp={latest===message && !voice.listening && !loading ? prepareQuestion : null}/>)}
      {asking==='model' && (progress ? <WebProgress {...progress}/> : <PendingReply/>)}
    </div>
    {away && <Button isIconOnly size="sm" aria-label={ui('Jump to latest')} className="vc-latest" radius="full"
      onPress={()=>log.current.scrollTo({top:log.current.scrollHeight,
        behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})}><ArrowDown size={16}/></Button>}
  </div>;
}

function toMessages(turn) {
  return [
    {id:turn.id, from:'owner',text:turn.prompt,at:turn.createdAt},
    {...turn.reply,id:turn.id+'-reply',from:'vceo',at:turn.createdAt}
  ];
}

// The switch belongs to the signed-in workspace, independent of the open
// thread. Only the preference is stored here, never questions or results.
function useDeepSearch(chatKey) {
  const key=chatKey+'.deepSearch';
  const [enabled,setEnabled]=useState(false);
  useLayoutEffect(()=>{
    try {setEnabled(localStorage.getItem(key)==='on');} catch {setEnabled(false);}
    const sync=event=>{if(event.key===key)setEnabled(event.newValue==='on');};
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function toggle() {
    setEnabled(!enabled);
    try {
      if(enabled)localStorage.removeItem(key);
      else localStorage.setItem(key,'on');
    } catch { /* Storage is optional. Keep the switch for this visit. */ }
  }
  return [enabled,toggle];
}

export function VceoChat({active, account, canRead, allowedPath, headingHost, preset, historyRequest=0, selectView, onReturn}) {
  const inPage=Boolean(onReturn);
  const company = account.activeCompany;
  const chatKey = 'mysolar.vceo.chat.'+account.user.id+'.'+company?.id;
  const setup = !company && !account.session.companies?.length;
  const companySetup = company?.role==='owner' && ['draft','onboarding','pending_review'].includes(company.lifecycle)
    && account.session.permissions.includes('company.setup.read');
  const setupChat = setup || companySetup;
  const translateBase = setup ? '/business/sia' : '/companies/current/sia';
  const base = companySetup ? '/companies/current/setup/sia' : translateBase;
  const ownerChat = companySetup ? account.user.emailVerified : canRead && company?.role==='owner';
  const canAsk = setup || (ownerChat && account.session.permissions.includes('sia.read'));
  const [status,setStatus] = useState(null);
  const [attempt,setAttempt] = useState(0);
  const [draft,setDraft] = useState('');
  const [messages,setMessages] = useState([]);
  const [welcomeRevision,setWelcomeRevision] = useState(0);
  const [thread,setThread] = useState(null);
  const [loadMode,setLoadMode] = useState(null);
  const [resumeFailed,setResumeFailed] = useState(false);
  const loading = loadMode!==null;
  const [asking,setAsking] = useState(false);
  const [webSearch,toggleWebSearch] = useDeepSearch(chatKey);
  const [progress,setProgress] = useState(null);
  const [liveTurn,setLiveTurn] = useState(null);
  const [deleting,setDeleting] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [pageChanged,setPageChanged] = useState(false);
  const [compact,setCompact] = useState(()=>inPage || matchMedia('(max-width: 960px)').matches);
  const [drawer,setDrawer] = useState(false);
  const [rail,setRail] = useState(true);
  const historyTrigger=useRef(null);
  const handledHistory=useRef(0);
  useEffect(()=>{
    if(!active || !historyRequest || historyRequest===handledHistory.current)return;
    handledHistory.current=historyRequest;
    if(compact)setDrawer(true);
    else {
      setRail(true);
      const frame=requestAnimationFrame(()=>document.querySelector('.vc-archive input, .vc-history-search input')?.focus());
      return ()=>cancelAnimationFrame(frame);
    }
  },[active,historyRequest,compact]);
  const historyId=useId();
  const field = useRef(null);
  const landing = useRef(null);
  const welcome = useRef(null);
  const [writing,setWriting] = useState(false);
  const [voiceMode,setVoiceMode] = useState(false);
  const voiceHistoryChanged=useRef(false);
  function closeVoiceMode() {
    setVoiceMode(false);
    if (voiceHistoryChanged.current) setRevision(n=>n+1);
    voiceHistoryChanged.current=false;
  }
  const pending = useRef(null);
  const setupRef = useRef(null);
  const resumed = useRef(false);
  const checking = canAsk && !status;
  const history = Boolean(canAsk && status?.savedChats);
  const modelChat = Boolean(history && status.enabled && status.providerAvailable && status.provider==='ummukulsu');
  const canSearch = modelChat && status.webSearchAvailable;
  const voice = useVoice(active && !voiceMode,setDraft,setError,account,base,status,
    chatKey+'.'+(thread?.id || ''));
  const recordingMode = voice.language==='whisper';
  const finishVoice = ui(recordingMode ? 'Transcribe recording' : 'Finish voice input');
  const busy = Boolean(asking || loading || deleting || voice.listening);
  // Staff may operate the controls on their own screen without owner chat.
  // These commands return workspace controls, never an assistant message.
  const localWorkspace = Boolean(inPage && canRead && !checking && !modelChat && !status?.offline);
  const setupOnly = !localWorkspace && !checking && !modelChat && !status?.offline && (setup ? account.user.emailVerified :
    company?.role==='owner' && account.session.permissions.includes('company.setup.read'));
  const prompts = (inPage ? PAGE_PROMPTS : setupOnly ? SETUP_PROMPTS.slice(0,2) :
    setupChat ? SETUP_PROMPTS : QUICK_PROMPTS).map(item=>({...item,prompt:ui(item.prompt)}));
  const suggestions = prompts.slice(0,4);
  const available = modelChat || setupOnly || localWorkspace;
  const searching = canSearch && webSearch && !voice.listening;
  const ready = Boolean(available && draft.trim() && !busy);
  const atInput = Boolean((available || checking) && !voice.listening &&
    (voice.speaking || (writing && draft.trim())));

  function newChat() {
    resumed.current = true;
    setWelcomeRevision(n=>n+1);
    setResumeFailed(false);
    voice.silence();
    setMessages([]);
    setLiveTurn(null);
    setDraft('');
    setError('');
    setThread(null);
    setDrawer(false);
    requestAnimationFrame(()=>field.current?.focus());
  }

  async function openChat(id,before) {
    if (pending.current) return;
    const restoring=id==='latest';
    const controller = new AbortController();
    pending.current = controller;
    if (!before) voice.silence();
    setLoadMode(before ? 'earlier' : 'opening');
    setResumeFailed(false);
    setError('');
    setDrawer(false);
    try {
      const data = await account.api(base+'/history/chats/'+encodeURIComponent(id)+(before?'?before='+encodeURIComponent(before):''),
        'GET',undefined,{signal:controller.signal});
      if (controller.signal.aborted) return;
      const turns = data.turns.flatMap(toMessages);
      setMessages(prev=>before ? [...turns,...prev] : turns);
      setThread(data.id ? {id:data.id,more:data.more} : null);
      resumed.current=true;
      if (!before) {
        setLiveTurn(null);
        // Keep anything typed while the first conversation was loading.
        if (!restoring) setDraft('');
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err.code==='CHAT_NOT_FOUND') {
        if (thread?.id===id) newChat();
        setRevision(n=>n+1);
      }
      if (restoring) setResumeFailed(true);
      else setError('Couldn’t open this chat. Try again from history.');
    } finally {
      if (pending.current===controller) {pending.current=null;setLoadMode(null);}
    }
  }

  async function deleteChat(id) {
    setDeleting(true);
    try {
      await account.api(base+'/history','DELETE',{confirm:true,conversationId:id});
      if (thread?.id===id) newChat();
      setRevision(n=>n+1);
      return true;
    } catch { return false; }
    finally {setDeleting(false);}
  }

  useEffect(()=>{
    const size = matchMedia('(max-width: 960px)');
    function change(){setCompact(inPage || size.matches);setDrawer(false);}
    size.addEventListener('change',change);
    return ()=>size.removeEventListener('change',change);
  },[inPage]);

  useEffect(()=>{
    if (!active || !canAsk) return;
    import('./vceo-reply.js').catch(()=>{});

    const controller = new AbortController();
    account.api(base+'/status','GET',undefined,{signal:controller.signal})
      .then(result=>{
        if (controller.signal.aborted) return;
        setStatus(result);
        if (result.savedChats && !inPage && !resumed.current) openChat('latest');
      })
      .catch(error=>{
        if (!controller.signal.aborted) setStatus({offline:error.code!=='SIA_UNAVAILABLE'});
      });
    return ()=>{
      controller.abort();
      if (pending.current && !pending.current.sending) {
        pending.current.abort();
        pending.current=null;
        setLoadMode(null);
      }
      setStatus(null);
      setDrawer(false);
    };
  },[account,active,canAsk,attempt,chatKey,base,inPage]);

  useEffect(()=>()=>pending.current?.abort(),[]);
  useEffect(()=>{
    if (!active) {
      setLiveTurn(null);
      setVoiceMode(false);
    }
  },[active]);

  function prepareQuestion(text) {
    setDraft(text);
    requestAnimationFrame(()=>field.current?.focus());
  }

  useEffect(()=>{
    if (preset) {
      resumed.current=true;
      prepareQuestion(preset.question);
    }
  },[preset]);

  function completed(id,receipt,actions,summary) {
    // Replace the pre-save snapshot in the live card. Reset its translation,
    // copy and voice controls so they cannot replay the previous checklist.
    if (summary!==undefined && voice.speaking===id) voice.silence();
    setMessages(prev=>prev.map(m=>m.id===id?{...m,receipt,actions:actions??m.actions,
      ...(summary!==undefined && {id:id+'-reviewed',setupSummary:true,text:summary})}:m));
    if (inPage) setPageChanged(true);
  }

  function answer(reply,requestId,text,at,turn) {
    const review=reply.review && {...reply.review,userId:account.user.id,defaults:reviewDefaults(reply.review,text)};
    setMessages(prev=>[...prev,{...reply,id:requestId+'-reply',from:reply.tool?'workspace':'vceo',at,
      ...(reply.pilot && {fresh:requestId,pilotCompany:company?.id}),...(review && {fresh:requestId,review})}]);
    if (!turn || !review || !reviewLabel(review)) return reply;
    return {...reply,pageAction:{label:reviewLabel(review),apply:()=>{
      setMessages(prev=>prev.map(m=>m.fresh===requestId?{...m,autoOpen:true}:m));
    }}};
  }

  async function submit(spoken,turn,voiceLanguage) {
    if (turn && (!available || loading || deleting || (pending.current && !pending.current.signal.aborted))) throw new Error('Chat is busy. Try again.');
    if (!turn && (!ready || pending.current)) return;
    const text=(turn ? spoken : draft).trim();
    const useSearch = !turn && canSearch && webSearch;
    if (!turn && setupRef.current?.(text)) {
      setError('');setDraft('');voice.silence();
      return;
    }
    const at=new Date().toISOString();
    const requestId=crypto.randomUUID();
    const owner={id:requestId,from:'owner',text,at};
    setResumeFailed(false);
    setError('');
    if (!turn) setDraft('');
    voice.silence();
    const controller=turn || new AbortController();
    controller.sending=true;
    pending.current=controller;
    const reduced = Boolean(turn) || matchMedia('(prefers-reduced-motion: reduce)').matches;
    setLiveTurn(reduced ? null : requestId);
    setAsking('tool');
    setMessages(prev=>[...prev,owner]);
    try {
      const [path,search]=(window.SolarNavigation || window.location).hash.slice(1).split('?');
      const page=new URLSearchParams(search);
      const resource=page.get('kind'),id=page.get('id');
      const pageRecord=inPage && path==='/distributor/record' && Object.hasOwn(ownerResources,resource)
        && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) ? {resource,id} : null;
      // These controls are resolved from the signed-in page, never from
      // generated words. Form values and page contents remain in the browser.
      const command=!setupChat && dashboardCommand(account,text,inPage);
      if (command || localWorkspace) {
        const result=command || await workspaceReply(account,text,controller.signal,messages.at(-1)?.match,pageRecord);
        if (controller.signal.aborted) return;
        if (!result) throw Object.assign(new Error('Page and record commands only. Chat is unavailable.'),{code:'TOOLS_ONLY'});
        if (result.pageAction) {
          const {apply,label,manual}=result.pageAction;
          result.pageAction={label,manual,apply:()=>{
            try {apply();onReturn?.();}
            catch (error) {setError(error.message);}
          }};
        }
        return answer({...result,tool:true},requestId,text,at,turn);
      }
      if (setupOnly) {
        const intent=setupIntent(text) || teamIntent(text) || ownerIntent(text);
        if (['add','draft'].includes(intent?.kind) && company?.role==='owner' &&
            company.status!=='suspended' && account.session.permissions.includes('members.manage')) {
          return answer({tool:true,review:employeeReview(company.id,intent)},requestId,text,at,turn);
        }
        if (!['setup','team','add','draft'].includes(intent?.kind) && intent?.resource!=='employees')
          throw Object.assign(new Error('Setup controls only. Chat is unavailable.'),{code:'TOOLS_ONLY'});
        const data=await account.api(setup?'/auth/setup-draft':'/companies/current/setup/guide','GET',undefined,{signal:controller.signal});
        if (controller.signal.aborted) return;
        const {review,actions}=setup?registrationReply(data.draft,intent):guideReply(data,intent.change);
        // The tools-only view has no writer. Render raw status and navigation,
        // never a simulated chat response or a model-dependent questionnaire.
        const setupStatus=setup ? {name:data.draft?.fields?.name,
          ...(data.draft?.flowVersion===3 && {current:data.draft.step+1,total:6})} :
          {name:data.company.name,lifecycle:data.company.lifecycle,current:data.guide.completed,total:data.guide.total};
        return answer({tool:true,setupStatus,actions,review:review?.operation==='decisions'?undefined:review},requestId,text,at,turn);
      }
      setAsking('model');
      const result = await account.api(base+'/messages','POST',{
        requestId,prompt:text,tool:setupChat?'setup':'business',input:{},useProvider:true,expectedProvider:'ummukulsu',
        ...(useSearch && {webSearch:true}),
        ...(pageRecord && !setupChat && {pageRecord}),
        ...(turn ? {voiceMode:true,voiceLanguage} : {}),
        conversationId:thread?.id || requestId
      },{signal:controller.signal,onProgress:event=>{
        if (!controller.signal.aborted && pending.current===controller) setProgress({...event,deep:useSearch});
      }});
      if (controller.signal.aborted) return;
      if (result.reply?.provider!=='ummukulsu' || !result.reply.text?.trim() || !result.conversationId)
        throw new Error('Missing generated reply');
      resumed.current=true;
      setThread({id:result.conversationId,more:thread?.more});
      // Refresh the covered history list once when the conversation ends.
      if (turn) voiceHistoryChanged.current=true;
      else setRevision(n=>n+1);
      const {reply}=result;
      // Only the live response may open a write form. Saved messages are snapshots.
      return answer(reply,requestId,text,result.createdAt,turn);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err.code==='PROVIDER_CHANGED') setAttempt(n=>n+1);
      if (err.code==='CHAT_NOT_FOUND' && !turn) newChat();
      setLiveTurn(null);
      setMessages(prev=>prev.filter(m=>m.id!==requestId));
      if (turn && err.code==='CHAT_NOT_FOUND') {
        setThread(null);
        setMessages([]);
        throw new Error('That chat is no longer available. Please ask again.');
      }
      const message=err.code==='CHAT_NOT_FOUND' ? 'That chat is no longer available. Your question is ready in a new chat.'
        : err.code==='PROVIDER_CHANGED' ? 'Chat settings changed. Review your message and send it again.'
        : err.code ? err.message : 'Couldn’t get a reply. Check your connection or try again.';
      if (turn) throw new Error(message);
      setError(message);
      setDraft(current=>current || text);
    } finally {
      if (turn?.signal.aborted) setMessages(prev=>prev.filter(m=>m.id!==requestId));
      if (pending.current===controller) {pending.current=null;setAsking(false);setProgress(null);}
    }
  }

  const opening=loadMode==='opening' || (checking && !messages.length);
  const showWelcome=!opening && !messages.length;
  const intro=useWelcomeIntro({account,base,status,welcome,revision:welcomeRevision,
    visible:active && showWelcome && modelChat && !resumeFailed && !error,
    idle:!inPage && !voiceMode && !busy && !drawer && !draft.trim() && !voice.speaking});
  if (!active) return null;
  const expanded=compact ? drawer : rail;
  function closeHistory() {
    if (compact) return setDrawer(false);
    historyTrigger.current?.focus({preventScroll:true});
    setRail(false);
  }
  const archive=<ChatHistory key={chatKey} base={base} account={account} available={history} checking={checking} currentId={thread?.id}
    busy={busy} revision={revision} onOpen={openChat} onDelete={deleteChat} compact={compact} drawer={drawer} onClose={closeHistory}
    onPriorities={canRead && selectView ? ()=>selectView('priorities') : null} tools={canRead && allowedPath('/sia')}/>;
  return <>
    {createPortal(<div className="vc-chat-header">
      {!inPage && selectView && canRead && ownerChat && canAsk &&
        <Button isIconOnly variant="light" className="vc-doc-shortcut" aria-label={ui('Document library')} title={ui('Document library')}
          onPress={()=>selectView('documents')}><LibraryBig size={18} aria-hidden="true"/></Button>}
      {!inPage && <Button isIconOnly variant="light" aria-expanded={expanded} aria-label={ui('Chat history')} title={ui('Chat history')}
        ref={historyTrigger} aria-controls={compact ? undefined : historyId} aria-haspopup={compact ? 'dialog' : undefined}
        className="vc-history" onPress={()=>compact ? setDrawer(value=>!value) : setRail(value=>!value)}>
        <History size={18}/>
      </Button>}
      <Button isDisabled={busy} size="sm" className="vc-primary vc-new-chat" aria-label={ui('New chat')} title={ui('New chat')}
        onPress={()=>newChat()}><Plus size={16}/><span>{ui('New chat')}</span></Button>
    </div>,headingHost)}
    <div className="vc-chat-layout" data-rail={!compact && rail}>
      <section className="vc-panel vc-chat" aria-label={ui('Talk to Ummukulsu')}>
        {opening ? <div role="status" className="vc-loading">
          <ChatAnimation kind="opening"/>
          <span className="sr-only">{ui('Opening chat…')}</span>
        </div> :
          messages.length ? <Conversation account={account} base={base} messages={messages} setupRef={setupRef}
            onComplete={completed} asking={asking} progress={progress} liveTurn={liveTurn} allowedPath={allowedPath}
            voice={voice} prepareQuestion={prepareQuestion} canTranslate={Boolean(status?.translationAvailable)}
            onTranslate={(text,language,signal)=>account.api(translateBase+'/translate','POST',{text,language},{signal})}
            more={thread?.more} loading={loading} loadEarlier={()=>openChat(thread.id,messages[0].id)}/> :
          <div className="vc-suggestions vc-scroll">
            <div>
              {!inPage && <div className="vc-mascot-welcome" data-away={atInput}>
                <Cottage paused={atInput || voiceMode || drawer}/>
                <div className="vc-mascot-slot" aria-hidden="true" ref={welcome}/>
              </div>}
              {modelChat ? <h3 aria-live="polite" lang={intro.language} dir="auto">
                {intro.loading ? <Skeleton className="vc-chat-skeleton vc-greeting-loading"/> : intro.text}
              </h3> : available && <h3>{localWorkspace ?
                <bdi>{document.querySelector('#main h1')?.textContent || account.person().role}</bdi> : ui('Setup status')}</h3>}
              {available && !modelChat && <p role="status">{ui('Workspace tools')} · {ui('Chat unavailable')}</p>}
              <div className="vc-prompts">
                {suggestions.map(({label,prompt,Icon})=>
                  <Button key={label} isDisabled={!available || busy} className="vc-link" title={prompt} onPress={()=>prepareQuestion(prompt)}>
                    <Icon size={17} aria-hidden="true"/>{prompt}
                  </Button>)}
              </div>
            </div>
          </div>}
        <div className="vc-input-area">
          {pageChanged && <div className="vc-page-refresh">
            <span>Saved. Refresh to update this page.</span>
            <Button size="sm" variant="light" className="vc-link" onPress={()=>{
              onReturn();
              account.navigate((window.SolarNavigation || window.location).hash.slice(1));
            }}>Refresh</Button>
          </div>}
          {resumeFailed && history && <p role="alert">Couldn’t load your latest conversation.{' '}
            <Button size="sm" className="vc-link" isDisabled={busy} onPress={()=>openChat('latest')}>{ui('Try again')}</Button>
          </p>}
          {error && <p role="alert">{error}</p>}
          {!available && !checking ? <div className="vc-access" role="status">
            <p>{!canAsk ? (company ? 'Active workspace and assistant access required.' : 'Select your company to start a chat.')
              : status?.offline ? 'Couldn’t connect to saved chats.' : 'Saved chat is unavailable for this account.'}</p>
            {canAsk ? <Button size="sm" className="vc-link" onPress={()=>setAttempt(n=>n+1)}>{ui('Try again')}</Button>
              : <WorkflowLink label="Open dashboard" path="/distributor/dashboard"/>}
          </div> : <>
          <form className="vc-compose" data-listening={Boolean(voice.listening)} data-sending={Boolean(asking)}
            data-reading={Boolean(voice.speaking)}
            onSubmit={e=>{e.preventDefault();submit();}}
            onKeyDown={event=>{if(event.key==='Escape' && voice.listening) voice.cancel();}}>
            <div className="vc-mascot-landing" data-present={atInput} aria-hidden="true">
              <div ref={landing} className="vc-mascot-slot"/>
            </div>
            <div className="vc-write-bar">
              {!voice.listening && <ChatTools prompts={prompts} prepareQuestion={prepareQuestion} voice={voice}/>}
              <Textarea ref={field} aria-label={ui(modelChat?'Message Ummukulsu…':'Workspace tools')} onFocusChange={setWriting}
                isReadOnly={Boolean(voice.listening)} placeholder={ui(voice.listening?'Speak now…':searching?'Search the public web…':modelChat?'Message Ummukulsu…':'Workspace tools')}
                minRows={1} maxRows={4} maxLength={1200}
                value={draft} onValueChange={setDraft} classNames={{base:'vc-editor',inputWrapper:'vc-field',input:'!outline-none'}}
                onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}/>
              <div className="vc-chat-footer">
                {voice.listening ? <>
                  <Button isIconOnly type="button" size="sm" variant="light" className="vc-round" aria-label={ui('Cancel voice input')}
                    onPress={voice.cancel}><X size={18}/></Button>
                  <div className="vc-dictation"><Mic size={16}/><span role="status">{voice.listening}</span>
                    {voice.listening==='Recording' && <time>0:{String(voice.elapsed).padStart(2,'0')}</time>}
                    <div ref={voice.levels} className="vc-levels" aria-hidden="true">{Array.from({length:26},(_,i)=>
                      <i key={i} style={{animationDelay:-(i*0.13)+'s',height:8+(i*7)%19}}/>)}</div>
                  </div>
                  <Button type="button" isIconOnly aria-label={finishVoice} title={finishVoice} className="vc-primary vc-round"
                    isDisabled={['Starting…','Transcribing…','Finishing…'].includes(voice.listening)}
                    onPress={voice.finish}><Check size={19}/></Button>
                </> : <>
                  {canSearch && <Button type="button" size="sm" radius="full" variant="flat" className="vc-search-toggle"
                    aria-pressed={webSearch} title={ui(webSearch?'Turn off DeepSearch':'Search the public web')}
                    isDisabled={busy} onPress={()=>{toggleWebSearch();setError('');field.current?.focus();}}>
                    <Globe size={17} aria-hidden="true"/>DeepSearch
                  </Button>}
                  <Button type="button" isIconOnly size="sm" variant="light" className="vc-round vc-mic"
                    aria-label={ui('Start voice input')} title={ui('Start voice input')+' · '+(voice.language==='ml-IN'?'മലയാളം':'English')} isDisabled={busy || !available}
                    onPress={()=>voice.start(draft)}><Mic size={20}/></Button>
                  {modelChat && <Button type="button" isIconOnly radius="full" className="vc-round vc-voice-mode-trigger"
                    aria-label={ui('Voice mode')} aria-describedby="vc-call-description"
                    title={ui('Voice mode')+' · Auto'} isDisabled={busy || !available}
                    onPress={()=>{voice.silence();setVoiceMode(true);}}><AudioLines size={21}/></Button>}
                  <span id="vc-call-description" className="sr-only">Opens the microphone for hands-free chat.
                    {status?.voiceTranscriber==='whisper' ? ' The MY SOLAR server transcribes your speech.' :
                      ' Live dictation requires on-device speech support.'}
                    {history && ' Questions and answers are saved in this chat.'}</span>
                  <div className="vc-send" data-ready={ready}>
                    <Button type="submit" isIconOnly aria-label={ui('Send message')} title={ui('Send message')}
                      className="vc-primary vc-round" isDisabled={!ready}><ArrowUp size={20}/></Button>
                    {asking && <span className="vc-send-bubbles" aria-hidden="true"><i/><i/><i/><i/><i/></span>}
                  </div>
                </>}
              </div>
            </div>
          </form>
          {recordingMode && ['Recording','Recorded'].includes(voice.listening) &&
            <small className="vc-voice-hint">Tap ✓ to transcribe this recording.</small>}
          </>}
        </div>
      </section>
      {!inPage && (compact ? archive : <aside id={historyId} className="vc-panel vc-archive-panel" aria-label={ui('Chat history')}
        data-open={rail} aria-hidden={!rail} inert={!rail}>{archive}</aside>)}
    </div>
    {voiceMode && modelChat ?
      <VoiceMode key={chatKey} account={account} base={base} status={status} chatKey={chatKey}
        allowTranslation={status?.translationAvailable}
        onQuestion={submit} onClose={closeVoiceMode}/> :
      !inPage && <MascotJourney headingHost={headingHost} landing={landing} field={field} atInput={atInput}
        welcome={showWelcome ? welcome : null} onPortrait={intro.setPortrait}
        reading={Boolean(voice.speaking || intro.source)} lipSource={voice.lipSource || intro.source}/>}
  </>;
}
