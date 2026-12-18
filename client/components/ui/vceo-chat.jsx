'use client';

import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button, Drawer, DrawerBody, DrawerContent, DrawerHeader, Dropdown, DropdownItem,
  DropdownMenu, DropdownTrigger, Input, Textarea} from '@heroui/react';
import {ArrowDown, ArrowUp, ArrowUpRight, AudioLines, Bot, Boxes, Check, ChevronDown, ClipboardCheck,
  Copy, History, Lightbulb, MessageSquare, Mic, Plus, Radar, Search, Square, Trash2,
  TrendingUp, Users, Volume2, Wallet, X} from 'lucide-react';
import {ui} from './vceo-copy.js';
import {useVoice} from './vceo-voice.js';
import {WorkflowLink} from './vceo-views.jsx';

const PROVIDERS = new Set(['cohere','openai','json-selector-v1']);

const QUICK_PROMPTS = [
  {label:'Priorities', prompt:'What needs my attention today?', Icon:Radar},
  {label:'Team', prompt:'Review my team', Icon:Users},
  {label:'Sales', prompt:'Grow sales', Icon:TrendingUp},
  {label:'Cash', prompt:'Collect cash', Icon:Wallet},
  {label:'Operations', prompt:'Check stock & service', Icon:Boxes},
  {label:'Summary', prompt:'Show my business summary', Icon:ClipboardCheck}
];
const SETUP_PROMPTS = [
  {label:'Dashboard',prompt:'How do I set up my dashboard?',Icon:Radar},
  {label:'Sales',prompt:'Plan my first sales week',Icon:TrendingUp},
  {label:'Enquiries',prompt:'Draft a lead follow-up',Icon:MessageSquare},
  {label:'Team',prompt:'Help me organize my team',Icon:Users}
];

function PendingReply() {
  const wave = useRef(null);
  useEffect(() => {
    let dispose;
    let active = true;
    import('./vceo-reply.js').then(({playReply}) => {
      if (active) dispose = playReply(wave.current);
    }).catch(() => { /* The text indicator stays visible if the player cannot load. */ });
    return () => {
      active = false;
      dispose?.();
    };
  }, []);

  return <div className="vc-message vceo vc-replying">
    <span ref={wave} aria-hidden="true" className="vc-wave"/>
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

function ChatHistory({account, base, available, currentId, onOpen, onDelete, onPriorities, tools, busy, revision}) {
  const [search,setSearch] = useState('');
  const [page,setPage] = useState(1);
  const [items,setItems] = useState([]);
  const [more,setMore] = useState(false);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [confirm,setConfirm] = useState(null);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!available) return;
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
  },[account,base,available,search,page,revision,retry]);

  return <div className="vc-archive">
    <div className="vc-archive-title"><History size={18}/><h2>{ui('Chat history')}</h2></div>
    {available && <Input isClearable type="search" size="sm" aria-label={ui('Search chats')} placeholder={ui('Search chats')}
      startContent={<Search size={16} aria-hidden="true"/>} classNames={{inputWrapper:'vc-search-field',input:'!outline-none'}}
      value={search} maxLength={100} onValueChange={value=>{
        setSearch(value);setPage(1);setConfirm(null);setItems([]);setMore(false);
      }}/>}
    <div className="vc-chat-list vc-scroll" aria-busy={loading}>
      {!available ? <p>Saved chats are unavailable for this workspace.</p> : <>
        {items.map(item=><div key={item.id} className="vc-thread" data-selected={item.id===currentId}>
          <Button isDisabled={busy} variant="light" className="vc-thread-open" aria-current={item.id===currentId?'true':undefined}
            onPress={()=>{setConfirm(null);onOpen(item.id);}} title={item.title}>
            <MessageSquare size={15} aria-hidden="true"/>
            <span><strong>{item.title}</strong><small>{shortDate(item.updated)} · {item.turns} {item.turns===1?'question':'questions'}</small></span>
          </Button>
          <Button isIconOnly variant="light" size="sm" className="vc-thread-delete" aria-label={ui('Delete')+' · '+item.title}
            onPress={()=>setConfirm(item.id)} isDisabled={busy}><Trash2 size={15}/></Button>
          {confirm===item.id && <div className="vc-delete-check">
            <strong>{ui('Delete this chat?')}</strong>
            <Button size="sm" className="vc-link" isDisabled={busy} onPress={()=>setConfirm(null)}>{ui('Cancel')}</Button>
            <Button size="sm" className="vc-primary" isDisabled={busy} onPress={async()=>{
              setConfirm(null);
              if (await onDelete(item.id)) setPage(1);
              else setError('Couldn’t delete this chat.');
            }}>{ui('Delete')}</Button>
          </div>}
        </div>)}
        {!items.length && !loading && !error && <div className="vc-history-empty">
          <MessageSquare size={22} aria-hidden="true"/>
          <p>{ui(search ? 'No matching chats.' : 'Your saved chats will appear here.')}</p>
        </div>}
        {loading && <p role="status">{ui('Loading chats…')}</p>}
        {error && <div role="alert"><p>{error}</p><Button size="sm" className="vc-link" onPress={()=>setRetry(n=>n+1)}>{ui('Try again')}</Button></div>}
        {more && !loading && !error && <Button size="sm" className="vc-link" onPress={()=>setPage(n=>n+1)}>{ui('Load more')}</Button>}
      </>}
    </div>
    {(onPriorities || tools) && <div className="vc-history-tools">
      {onPriorities && <Button className="vc-link" onPress={onPriorities}><ClipboardCheck size={16}/>{ui('Today’s Priorities')}</Button>}
      {tools && <Button as="a" href="#/sia" className="vc-link"><ArrowUpRight size={16}/>{ui('Briefing tools')}</Button>}
    </div>}
  </div>;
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

function Message({message,allowedPath,voice,followUp,arriving}) {
  const owner = message.from === 'owner';
  const [copied,setCopied] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const speaking = voice.speaking === message.id;
  useEffect(()=>{
    if (!copied) return;
    const timer = setTimeout(()=>setCopied(false),1800);
    return ()=>clearTimeout(timer);
  },[copied]);
  return <article className={'vc-message '+message.from} data-arriving={arriving || undefined}>
    <div className="vc-message-line">
      {!owner && <Bot aria-hidden="true" size={16}/>}
      <strong>{owner ? ui('You') : 'Ummukulsu'}</strong>
      {message.source==='Company records' && <small>Company records</small>}
      {message.at && <time dateTime={message.at} title={new Date(message.at).toLocaleString()}>{shortDate(message.at)}</time>}
    </div>
    {message.notice && <small className="vc-notice">{message.notice}</small>}
    {message.text && <p dir="auto">{message.text}</p>}
    {message.facts?.length>0 && <>
      {message.text && <Button size="sm" variant="light" className="vc-link vc-sources" aria-expanded={expanded}
        onPress={()=>setExpanded(value=>!value)}>{message.facts.length===1?'View source':'Sources ('+message.facts.length+')'}<ChevronDown size={14}/></Button>}
      {(!message.text || expanded) && <ul className="vc-evidence">{message.facts.map(fact=>
        <Evidence key={fact.id} fact={fact} allowedPath={allowedPath}/>)}</ul>}
    </>}
    {message.actions?.length>0 && <div className="vc-links">{message.actions.filter(action=>allowedPath(action.path))
      .map(action=><WorkflowLink key={action.path} {...action}/>)}</div>}
    {!owner && message.text && <div className="vc-answer-tools">
      {'speechSynthesis' in window && <Button isIconOnly size="sm" variant="light" aria-label={ui(speaking?'Stop reading':'Read aloud')}
        title={ui(speaking?'Stop reading':'Read aloud')} isDisabled={Boolean(voice.listening)} onPress={()=>voice.speak(message)}>
        {speaking?<Square size={14}/>:<Volume2 size={16}/>}</Button>}
      {navigator.clipboard && <Button isIconOnly size="sm" variant="light" aria-label={ui('Copy reply')} title={ui('Copy reply')}
        onPress={async()=>{try {await navigator.clipboard.writeText(message.text);setCopied('Copied');} catch {setCopied('Copy unavailable');}}}>
        {copied==='Copied'?<Check size={16}/>:<Copy size={15}/>}</Button>}
      {copied && <small role="status">{copied}</small>}
      {followUp && message.followUp && <Button className="vc-link vc-follow" size="sm" variant="light"
        onPress={()=>followUp(message.followUp)}>{message.followUp}<ArrowUpRight size={14}/></Button>}
    </div>}
  </article>;
}

function Conversation({messages,asking,liveTurn,allowedPath,more,loadEarlier,loading,voice,prepareQuestion}) {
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
      {more && <Button size="sm" className="vc-link vc-earlier" isDisabled={loading || asking} onPress={()=>{
        previousHeight.current = log.current.scrollHeight;
        loadEarlier();
      }}>{loading ? ui('Loading chats…') : ui('Earlier messages')}</Button>}
      {messages.map(message=><Message key={message.id} message={message} allowedPath={allowedPath}
        arriving={live && message===latest}
        voice={voice} followUp={latest===message && !voice.listening && !loading ? prepareQuestion : null}/>)}
      {asking && <PendingReply/>}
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

export function VceoChat({active, account, canRead, allowedPath, headingHost, preset, selectView}) {
  const company = account.activeCompany;
  const storageKey = 'mysolar.vceo.chat.'+account.user.id+'.'+company?.id;
  const setup = !company && !account.session.companies?.length;
  const base = setup ? '/business/sia' : '/companies/current/sia';
  const prompts = (setup ? SETUP_PROMPTS : QUICK_PROMPTS).map(item=>({...item, prompt:ui(item.prompt)}));
  const canAsk = setup || (canRead && account.session.permissions.includes('sia.read'));
  const [status,setStatus] = useState(null);
  const [attempt,setAttempt] = useState(0);
  const [draft,setDraft] = useState('');
  const [messages,setMessages] = useState([]);
  const [companyOnly,setCompanyOnly] = useState(false);
  const [thread,setThread] = useState(null);
  const [loading,setLoading] = useState(false);
  const [asking,setAsking] = useState(false);
  const [liveTurn,setLiveTurn] = useState(null);
  const [deleting,setDeleting] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [compact,setCompact] = useState(()=>matchMedia('(max-width: 960px)').matches);
  const [drawer,setDrawer] = useState(false);
  const [rail,setRail] = useState(true);
  const field = useRef(null);
  const pending = useRef(null);
  const resumed = useRef(false);
  const checking = canAsk && !status;
  const history = Boolean(canAsk && status?.savedChats);
  const provider = status?.enabled && status.providerAvailable && PROVIDERS.has(status.provider)
    ? status.provider : null;
  const useProvider = Boolean(provider && !companyOnly);
  const voice = useVoice(active,setDraft,setError,account,base,useProvider && provider==='cohere');
  const cloudVoice = voice.language==='cohere';
  const finishVoice = ui(cloudVoice ? 'Transcribe recording' : 'Finish voice input');
  const busy = asking || loading || deleting || Boolean(voice.listening);
  const available = history && (!setup || useProvider);
  const ready = Boolean(available && draft.trim() && !busy);

  function remember(id) {
    // Keep only a resume pointer in this tab. The server owns saved content.
    try {
      if (id) sessionStorage.setItem(storageKey,id);
      else sessionStorage.removeItem(storageKey);
    } catch { /* The history list still works with browser storage disabled. */ }
  }

  function newChat() {
    resumed.current = true;
    remember(null);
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
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError('');
    setDrawer(false);
    try {
      const data = await account.api(base+'/history/chats/'+encodeURIComponent(id)+(before?'?before='+encodeURIComponent(before):''),
        'GET',undefined,{signal:controller.signal});
      if (controller.signal.aborted) return;
      const turns = data.turns.flatMap(toMessages);
      setMessages(prev=>before ? [...turns,...prev] : turns);
      setThread({id,more:data.more});
      if (!before) {
        setLiveTurn(null);
        voice.silence();
        setDraft('');
        remember(id);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err.code==='CHAT_NOT_FOUND') {
        if (thread?.id===id) newChat();
        else if (!thread) remember(null);
        setRevision(n=>n+1);
      }
      setError('Couldn’t open this chat. Try again from history.');
    } finally {
      if (pending.current===controller) {pending.current=null;setLoading(false);}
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
    function change(){setCompact(size.matches);setDrawer(false);}
    size.addEventListener('change',change);
    return ()=>size.removeEventListener('change',change);
  },[]);

  useEffect(()=>{
    if (!active || !canAsk) return;
    import('./vceo-reply.js').catch(()=>{});

    const controller = new AbortController();
    account.api(base+'/status','GET',undefined,{signal:controller.signal})
      .then(result=>{
        if (controller.signal.aborted) return;
        setStatus(result);
        if (result.savedChats && !resumed.current) {
          resumed.current=true;
          let last;
          try {last=sessionStorage.getItem(storageKey);} catch { /* optional */ }
          if (last) openChat(last);
        }
      })
      .catch(()=>{if (!controller.signal.aborted) setStatus({offline:true});});
    return ()=>{
      controller.abort();
      if (pending.current && !pending.current.sending) {
        pending.current.abort();
        pending.current=null;
        setLoading(false);
      }
      setStatus(null);
      setDrawer(false);
    };
  },[account,active,canAsk,attempt,storageKey,base]);

  useEffect(()=>()=>pending.current?.abort(),[]);
  useEffect(()=>{if (!active) setLiveTurn(null);},[active]);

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

  async function submit() {
    if (!ready || pending.current) return;
    const text=draft.trim();
    const at=new Date().toISOString();
    const requestId=crypto.randomUUID();
    const owner={id:requestId,from:'owner',text,at};
    setError('');
    setDraft('');
    voice.silence();
    const controller=new AbortController();
    controller.sending=true;
    pending.current=controller;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setLiveTurn(reduced ? null : requestId);
    setAsking(true);
    setMessages(prev=>[...prev,owner]);
    try {
      const request = account.api(base+'/messages','POST',{
        requestId,prompt:text,tool:setup?'setup':'business',input:{},useProvider,
        ...(useProvider ? {expectedProvider:provider} : {}),
        conversationId:thread?.id || requestId
      },{signal:controller.signal});
      const [result] = await Promise.all([request,reduced ? null : new Promise(resolve=>setTimeout(resolve,650))]);
      if (controller.signal.aborted) return;
      if (!result.reply || !result.conversationId) throw new Error('Missing saved reply');
      setThread({id:result.conversationId,more:thread?.more});
      remember(result.conversationId);
      setRevision(n=>n+1);
      setMessages(prev=>[...prev,{...result.reply,id:requestId+'-reply',from:'vceo',at:result.createdAt}]);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err.code==='PROVIDER_CHANGED') setAttempt(n=>n+1);
      if (err.code==='CHAT_NOT_FOUND') newChat();
      setLiveTurn(null);
      setMessages(prev=>prev.filter(m=>m.id!==requestId));
      setError(err.code==='CHAT_NOT_FOUND' ? 'That chat is no longer available. Your question is ready in a new chat.'
        : err.code==='PROVIDER_CHANGED' ? 'Chat settings changed. Review your message and send it again.'
        : err.code ? err.message : 'Couldn’t get a reply. Check your connection or try again.');
      setDraft(current=>current || text);
    } finally {
      if (pending.current===controller) {pending.current=null;setAsking(false);}
    }
  }

  if (!active) return null;
  const name=account.person().name.trim().split(/\s+/)[0];
  const expanded=compact ? drawer : rail;
  const archive=<ChatHistory key={revision} base={base} account={account} available={history} currentId={thread?.id}
    busy={busy} revision={revision} onOpen={openChat} onDelete={deleteChat}
    onPriorities={canRead ? ()=>selectView('priorities') : null} tools={canRead && allowedPath('/sia')}/>;
  return <>
    {createPortal(<div className="vc-chat-header">
      <Button isIconOnly variant="light" aria-expanded={expanded} aria-label={ui('Chat history')} title={ui('Chat history')}
        className="vc-history" onPress={()=>compact ? setDrawer(value=>!value) : setRail(value=>!value)}>
        <History size={18}/>
      </Button>
      <Button isDisabled={busy} size="sm" className="vc-primary vc-new-chat" aria-label={ui('New chat')} title={ui('New chat')}
        onPress={()=>newChat()}><Plus size={16}/><span>{ui('New chat')}</span></Button>
    </div>,headingHost)}
    <div className="vc-chat-layout" data-rail={!compact && rail}>
      <section className="vc-panel vc-chat" aria-label={ui('Talk to Ummukulsu')}>
        <div className="vc-assistant">
          <Bot size={20} aria-hidden="true"/>
          <div><h2>Ummukulsu</h2>
            <small>{company?.name || ui('Virtual CEO')}</small>
          </div>
          {provider && !setup ? <Dropdown>
            <DropdownTrigger><Button size="sm" variant="light" className="vc-provider" data-ready={useProvider}
              aria-label={ui('Chat mode')} isDisabled={busy}>{ui(useProvider?'Assistant':'Company only')}<ChevronDown size={13}/></Button></DropdownTrigger>
            <DropdownMenu aria-label={ui('Chat mode')} selectionMode="single" disallowEmptySelection
              selectedKeys={[companyOnly?'company':'ai']} onAction={key=>setCompanyOnly(key==='company')}>
              <DropdownItem key="ai">{ui('Assistant')}</DropdownItem>
              <DropdownItem key="company">{ui('Company only')}</DropdownItem>
            </DropdownMenu>
          </Dropdown> : <small role="status" className="vc-provider" data-ready={useProvider}>
            {ui(checking ? 'Connecting…' : useProvider ? 'Ready' : available ? 'Company only' : 'Unavailable')}
          </small>}
        </div>
        {loading && !messages.length ? <p role="status" className="vc-loading">{ui('Opening chat…')}</p> :
          messages.length ? <Conversation messages={messages} asking={asking} liveTurn={liveTurn} allowedPath={allowedPath}
            voice={voice} prepareQuestion={prepareQuestion}
            more={thread?.more} loading={loading} loadEarlier={()=>openChat(thread.id,messages[0].id)}/> :
          <div className="vc-suggestions vc-scroll">
            <div>
              <div className="vc-orb" aria-hidden="true"><AudioLines size={34} strokeWidth={1.7}/></div>
              <h3>{ui('Hello')}{name && <>, <bdi>{name}</bdi></>}</h3>
              <p>{ui('How can I help today?')}</p>
              <div className="vc-prompts">
                {prompts.slice(0,4).map(({label,prompt,Icon})=>
                  <Button key={label} isDisabled={!available || busy} className="vc-link" title={prompt} onPress={()=>prepareQuestion(prompt)}>
                    <Icon size={17} aria-hidden="true"/>{prompt}
                  </Button>)}
              </div>
            </div>
          </div>}
        <div className="vc-input-area">
          {error && <p role="alert">{error}</p>}
          {!available && !checking ? <div className="vc-access" role="status">
            <p>{!canAsk ? (company ? 'Active workspace and assistant access required.' : 'Select your company to start a chat.')
              : status?.offline ? 'Couldn’t connect to saved chats.' : 'Saved chat is unavailable for this account.'}</p>
            {canAsk ? <Button size="sm" className="vc-link" onPress={()=>setAttempt(n=>n+1)}>{ui('Try again')}</Button>
              : <WorkflowLink label="Open dashboard" path="/distributor/dashboard"/>}
          </div> : <>
          <form className="vc-compose" data-listening={Boolean(voice.listening)} data-sending={asking}
            onSubmit={e=>{e.preventDefault();submit();}}
            onKeyDown={event=>{if(event.key==='Escape' && voice.listening) voice.cancel();}}>
            <Textarea ref={field} aria-label={ui('Message Ummukulsu…')}
              isReadOnly={Boolean(voice.listening)} placeholder={ui(voice.listening?'Speak now…':'Message Ummukulsu…')}
              minRows={1} maxRows={4} maxLength={1200}
              value={draft} onValueChange={setDraft} classNames={{inputWrapper:'vc-field',input:'!outline-none'}}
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
                <Dropdown>
                  <DropdownTrigger><Button type="button" variant="light" size="sm" className="vc-round" isIconOnly
                    aria-label={ui('Suggested questions')} title={ui('Suggested questions')}><Lightbulb size={18}/></Button></DropdownTrigger>
                  <DropdownMenu aria-label={ui('Suggested questions')} onAction={key=>prepareQuestion(String(key))}>
                    {prompts.map(({prompt,Icon})=><DropdownItem key={prompt} startContent={<Icon size={16}/>}>{prompt}</DropdownItem>)}
                  </DropdownMenu>
                </Dropdown>
                <Dropdown>
                  <DropdownTrigger><Button type="button" size="sm" variant="light" className="vc-language" aria-label={ui('Voice language')}>
                    {voice.language==='ml-IN'?'മലയാളം':'English'}<ChevronDown size={13}/></Button></DropdownTrigger>
                  <DropdownMenu aria-label={ui('Voice language')} selectionMode="single" disallowEmptySelection
                    selectedKeys={[voice.language]} onAction={key=>voice.setLanguage(String(key))}>
                    {voice.canRecord && <DropdownItem key="cohere">English · Recording</DropdownItem>}
                    <DropdownItem key="en-IN">English · Live dictation</DropdownItem>
                    <DropdownItem key="ml-IN">മലയാളം · Live dictation</DropdownItem>
                  </DropdownMenu>
                </Dropdown>
                <Button type="button" isIconOnly size="sm" variant="light" className="vc-round vc-mic"
                  aria-label={ui('Start voice input')} title={ui('Start voice input')} isDisabled={busy || !available}
                  onPress={()=>voice.start(draft)}><Mic size={18}/></Button>
                <div className="vc-send" data-ready={ready}>
                  <Button type="submit" isIconOnly aria-label={ui('Send message')} title={ui('Send message')}
                    className="vc-primary vc-round" isDisabled={!ready}><ArrowUp size={20}/></Button>
                  {asking && <span className="vc-send-bubbles" aria-hidden="true"><i/><i/><i/><i/><i/></span>}
                </div>
              </>}
            </div>
          </form>
          {cloudVoice && ['Recording','Recorded'].includes(voice.listening) &&
            <small className="vc-voice-hint">Tap ✓ to share this recording for transcription.</small>}
          </>}
        </div>
      </section>
      {!compact && rail && <aside className="vc-panel vc-archive-panel">{archive}</aside>}
      {compact && <Drawer placement="right" size="xs" isOpen={drawer} onOpenChange={setDrawer}>
        <DrawerContent className="vc-archive-drawer">
          <DrawerHeader className="sr-only">{ui('Chat history')}</DrawerHeader>
          <DrawerBody>{archive}</DrawerBody>
        </DrawerContent>
      </Drawer>}
    </div>
  </>;
}
