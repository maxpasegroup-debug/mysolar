'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button, Drawer, DrawerBody, DrawerContent, DrawerHeader, Dropdown, DropdownItem,
  DropdownMenu, DropdownTrigger, Input, Textarea} from '@heroui/react';
import {ArrowDown, ArrowUp, ArrowUpRight, Bot, Boxes, Check, ClipboardCheck, CloudOff, History,
  Lightbulb, MessageSquare, Plus, Radar, Search, Trash2, TrendingUp, Users, Wallet} from 'lucide-react';
import {buildReply} from '../../../shared/vceo-briefing.js';
import {WorkflowLink} from './vceo-views.jsx';

const BASE = '/companies/current/sia';
const PROVIDERS = new Map([['cohere','Cohere'], ['openai','OpenAI'], ['json-selector-v1','External AI']]);

const QUICK_PROMPTS = [
  {label:'Priorities', prompt:'What needs my attention?', Icon:Radar},
  {label:'Team', prompt:'Review my team', Icon:Users},
  {label:'Sales', prompt:'Grow sales', Icon:TrendingUp},
  {label:'Cash', prompt:'Collect cash', Icon:Wallet},
  {label:'Operations', prompt:'Check stock & service', Icon:Boxes},
  {label:'Summary', prompt:'Show my business summary', Icon:ClipboardCheck}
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
    <span className="sr-only">Ummukulsu is replying…</span>
    <span ref={wave} aria-hidden="true" className="vc-wave"/>
  </div>;
}

const date = new Intl.DateTimeFormat(undefined,{day:'numeric', month:'short'});
const time = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
const range = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function shortDate(value) {
  const when = new Date(value);
  return when.toDateString() === new Date().toDateString() ? time.format(when) : date.format(when);
}

function ChatHistory({account, available, currentId, onOpen, onDelete, onTemporary, onPriorities, tools, busy, revision}) {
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
        const data = await account.api(BASE+'/history/chats?'+query,'GET',undefined,{signal:controller.signal});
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
  },[account,available,search,page,revision,retry]);

  return <div className="vc-archive">
    <div className="vc-archive-title"><History size={18}/><h2>Chat history</h2></div>
    {available && <Input isClearable type="search" size="sm" aria-label="Search chats" placeholder="Search chats"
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
          <Button isIconOnly variant="light" size="sm" className="vc-thread-delete" aria-label={'Delete chat '+item.title}
            onPress={()=>setConfirm(item.id)} isDisabled={busy}><Trash2 size={15}/></Button>
          {confirm===item.id && <div className="vc-delete-check">
            <strong>Delete this chat?</strong>
            <Button size="sm" className="vc-link" isDisabled={busy} onPress={()=>setConfirm(null)}>Cancel</Button>
            <Button size="sm" className="vc-primary" isDisabled={busy} onPress={async()=>{
              setConfirm(null);
              if (await onDelete(item.id)) setPage(1);
              else setError('Couldn’t delete this chat.');
            }}>Delete</Button>
          </div>}
        </div>)}
        {!items.length && !loading && !error && <div className="vc-history-empty">
          <MessageSquare size={22} aria-hidden="true"/>
          <p>{search ? 'No matching chats.' : 'Your saved chats will appear here.'}</p>
        </div>}
        {loading && <p role="status">Loading chats…</p>}
        {error && <div role="alert"><p>{error}</p><Button size="sm" className="vc-link" onPress={()=>setRetry(n=>n+1)}>Retry</Button></div>}
        {more && !loading && !error && <Button size="sm" className="vc-link" onPress={()=>setPage(n=>n+1)}>Load more</Button>}
      </>}
    </div>
    <div className="vc-history-tools">
      {available && <small>Saved for 30 days</small>}
      <Button className="vc-link" isDisabled={busy} onPress={onTemporary}><CloudOff size={16}/>On-device chat</Button>
      <Button className="vc-link" onPress={onPriorities}><ClipboardCheck size={16}/>Today’s priorities</Button>
      {tools && <Button as="a" href="#/sia" className="vc-link"><ArrowUpRight size={16}/>Briefing tools</Button>}
    </div>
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

function Message({message,allowedPath}) {
  const owner = message.from === 'owner';
  const source = message.source || PROVIDERS.get(message.provider);
  return <article className={'vc-message '+message.from}>
    <div className="vc-message-line">
      {!owner && <Bot aria-hidden="true" size={16}/>}
      <strong>{owner ? 'You' : 'Ummukulsu'}{source && ' · '+source}</strong>
      {message.at && <time dateTime={message.at} title={new Date(message.at).toLocaleString()}>{shortDate(message.at)}</time>}
    </div>
    {message.text && <p>{message.text}</p>}
    {message.facts?.length>0 && <ul className="vc-evidence">{message.facts.map(fact=>
      <Evidence key={fact.id} fact={fact} allowedPath={allowedPath}/>)}</ul>}
    {message.actions?.length>0 && <div className="vc-links">{message.actions.filter(action=>allowedPath(action.path))
      .map(action=><WorkflowLink key={action.path} {...action}/>)}</div>}
  </article>;
}

function Conversation({messages,asking,allowedPath,more,loadEarlier,loading}) {
  const log = useRef(null);
  const follow = useRef(true);
  const [away,setAway] = useState(false);
  const latest = messages.at(-1);
  const previousHeight = useRef(null);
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
      if (last) node.scrollTop = last.offsetHeight > node.clientHeight ? last.offsetTop : node.scrollHeight;
    }
  },[latest,asking,loading]);
  return <div className="vc-messages">
    <div ref={log} role="log" aria-label="Conversation" aria-live="polite" tabIndex={0}
      className="vc-log vc-scroll" onScroll={({currentTarget:node})=>{
        follow.current = node.scrollHeight-node.clientHeight-node.scrollTop < 48;
        setAway(!follow.current);
      }}>
      {more && <Button size="sm" className="vc-link vc-earlier" isDisabled={loading || asking} onPress={()=>{
        previousHeight.current = log.current.scrollHeight;
        loadEarlier();
      }}>{loading ? 'Loading…' : 'Earlier messages'}</Button>}
      {messages.map((message,index)=><Message key={message.id || index} message={message} allowedPath={allowedPath}/>)}
      {asking && <PendingReply/>}
    </div>
    {away && <Button isIconOnly size="sm" aria-label="Jump to latest" className="vc-latest" radius="full"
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

export function VceoChat({active, account, canRead, allowedPath, headingHost, snapshot, preset, selectView}) {
  const company = account.activeCompany;
  const storageKey = 'mysolar.vceo.chat.'+account.user.id+'.'+company?.id;
  const canAsk = canRead && account.session.permissions.includes('sia.read');
  const [status,setStatus] = useState(null);
  const [attempt,setAttempt] = useState(0);
  const [draft,setDraft] = useState('');
  const [messages,setMessages] = useState([]);
  const [temporary,setTemporary] = useState(false);
  const [thread,setThread] = useState(null);
  const [loading,setLoading] = useState(false);
  const [asking,setAsking] = useState(false);
  const [deleting,setDeleting] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [compact,setCompact] = useState(()=>matchMedia('(max-width: 960px)').matches);
  const [drawer,setDrawer] = useState(false);
  const [rail,setRail] = useState(true);
  const field = useRef(null);
  const pending = useRef(null);
  const resumed = useRef(false);
  const disclosure = useId();
  const checking = !temporary && canAsk && !status;
  const history = Boolean(canAsk && status?.savedChats);
  const save = history && !temporary;
  const provider = !temporary && status?.enabled && status.providerAvailable &&
    status.tools?.some(tool=>tool.id==='business') && PROVIDERS.has(status.provider) ? status.provider : null;
  const providerName = PROVIDERS.get(provider);
  const busy = asking || loading || deleting;
  const ready = draft.trim() && !busy && !checking;

  function remember(id) {
    // Keep only a resume pointer in this tab. The server owns saved content.
    try {
      if (id) sessionStorage.setItem(storageKey,id);
      else sessionStorage.removeItem(storageKey);
    } catch { /* The history list still works with browser storage disabled. */ }
  }

  function newChat(onDevice=false) {
    resumed.current = true;
    remember(null);
    setTemporary(onDevice);
    setMessages([]);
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
      const data = await account.api(BASE+'/history/chats/'+encodeURIComponent(id)+(before?'?before='+encodeURIComponent(before):''),
        'GET',undefined,{signal:controller.signal});
      if (controller.signal.aborted) return;
      const turns = data.turns.flatMap(toMessages);
      setMessages(prev=>before ? [...turns,...prev] : turns);
      setThread({id,more:data.more});
      if (!before) {
        setTemporary(false);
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
      await account.api(BASE+'/history','DELETE',{confirm:true,conversationId:id});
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
    const controller = new AbortController();
    account.api(BASE+'/status','GET',undefined,{signal:controller.signal})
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
      pending.current?.abort();
      pending.current=null;
      setAsking(false);
      setLoading(false);
      setStatus(null);
      setDrawer(false);
    };
  },[account,active,canAsk,attempt,storageKey]);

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

  async function submit(useProvider) {
    if (!ready || pending.current) return;
    const text=draft.trim();
    const at=new Date().toISOString();
    const requestId=crypto.randomUUID();
    const owner={id:requestId,from:'owner',text,at};
    setError('');
    setDraft('');
    if (!useProvider && !save) {
      setMessages(prev=>[...prev,owner,{...buildReply(text,snapshot),from:'vceo',source:'On device',at}]);
      return;
    }
    const controller=new AbortController();
    pending.current=controller;
    setAsking(true);
    setMessages(prev=>[...prev,owner]);
    try {
      const result = await account.api(BASE+'/messages','POST',{
        requestId,prompt:text,tool:'business',input:{},useProvider,
        ...(useProvider ? {expectedProvider:provider} : {}),
        ...(save ? {conversationId:thread?.id || requestId} : {})
      },{signal:controller.signal});
      if (controller.signal.aborted) return;
      if (result.reply && result.conversationId) {
        setThread({id:result.conversationId,more:thread?.more});
        remember(result.conversationId);
        setRevision(n=>n+1);
        setMessages(prev=>[...prev,{...result.reply,id:requestId+'-reply',from:'vceo',at:result.createdAt}]);
      } else {
        const selected=result.mode==='ai_selection' && result.provider===provider;
        const facts=selected ? result.selectedFactIds.map(id=>result.facts.find(fact=>fact.id===id)).filter(Boolean) : result.facts;
        setMessages(prev=>[...prev,{from:'vceo',at,source:selected?providerName:'Company records',
          text:selected && facts.length ? '' : result.reason,facts}]);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err.code==='PROVIDER_CHANGED') setAttempt(n=>n+1);
      if (err.code==='CHAT_NOT_FOUND') newChat();
      setMessages(prev=>prev.filter(m=>m.id!==requestId));
      setError(err.code==='CHAT_NOT_FOUND' ? 'That chat is no longer available. Your question is ready in a new chat.'
        : err.code==='PROVIDER_CHANGED' ? 'The provider changed. Check the new selection before sending again.'
        : 'Couldn’t get a reply. Check your connection or try again.');
      setDraft(current=>current || text);
    } finally {
      if (pending.current===controller) {pending.current=null;setAsking(false);}
    }
  }

  if (!active) return null;
  const name=account.person().name.trim().split(/\s+/)[0];
  const expanded=compact ? drawer : rail;
  const archive=<ChatHistory key={revision} account={account} available={history} currentId={thread?.id}
    busy={busy} revision={revision} onOpen={openChat} onDelete={deleteChat} onTemporary={()=>newChat(true)}
    onPriorities={()=>selectView('priorities')} tools={canRead && allowedPath('/sia')}/>;
  return <>
    {createPortal(<div className="vc-chat-header">
      <Button isIconOnly variant="light" aria-expanded={expanded} aria-label="Chat history" title="Chat history"
        className="vc-history" onPress={()=>compact ? setDrawer(value=>!value) : setRail(value=>!value)}>
        <History size={18}/>
      </Button>
      <Button isDisabled={busy} size="sm" className="vc-primary vc-new-chat" aria-label="New chat" title="New chat"
        onPress={()=>newChat()}><Plus size={16}/><span>New chat</span></Button>
    </div>,headingHost)}
    <div className="vc-chat-layout" data-rail={!compact && rail}>
      <section className="vc-panel vc-chat" aria-label="Ummukulsu chat">
        <div className="vc-assistant">
          <Bot size={20} aria-hidden="true"/>
          <div><h2>Ummukulsu</h2>
            <small>{temporary ? 'Private on this device' : company?.name || 'Virtual CEO'}</small>
          </div>
          <small role="status" className="vc-provider" data-ready={Boolean(provider)}>
            {checking ? 'Connecting…' : providerName || (save ? 'Company only' : 'On device')}
          </small>
          {status?.offline && !temporary && <Button size="sm" variant="light" className="vc-link"
            onPress={()=>setAttempt(n=>n+1)}>Retry</Button>}
        </div>
        {loading && !messages.length ? <p role="status" className="vc-loading">Opening chat…</p> :
          messages.length ? <Conversation messages={messages} asking={asking} allowedPath={allowedPath}
            more={thread?.more} loading={loading} loadEarlier={()=>openChat(thread.id,messages[0].id)}/> :
          <div className="vc-suggestions vc-scroll">
            <div>
              <h3>{name ? 'Hello, '+name+'.' : 'Hello.'}</h3>
              <p>What would you like to review?</p>
              <div className="vc-prompts">
                {QUICK_PROMPTS.map(({label,prompt,Icon})=>
                  <Button key={label} isDisabled={busy} className="vc-link" title={prompt} onPress={()=>prepareQuestion(prompt)}>
                    <Icon size={17} aria-hidden="true"/>{prompt}
                  </Button>)}
              </div>
            </div>
          </div>}
        <div className="vc-input-area">
          {error && <p role="alert">{error}</p>}
          <form className="vc-compose" onSubmit={e=>{e.preventDefault();submit(Boolean(provider));}}>
            <Textarea ref={field} aria-label="Message Ummukulsu" aria-describedby={disclosure}
              placeholder="Ask Ummukulsu…" minRows={1} maxRows={4} maxLength={1200}
              value={draft} onValueChange={setDraft} classNames={{inputWrapper:'vc-field',input:'!outline-none'}}
              onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit(Boolean(provider));}}}/>
            <div className="vc-chat-footer">
              <Dropdown>
                <DropdownTrigger><Button type="button" variant="light" size="sm" className="vc-ideas" isIconOnly
                  aria-label="Suggested questions" title="Suggested questions"><Lightbulb size={17}/></Button></DropdownTrigger>
                <DropdownMenu aria-label="Suggested questions" onAction={key=>prepareQuestion(String(key))}>
                  {QUICK_PROMPTS.map(({prompt,Icon})=><DropdownItem key={prompt} startContent={<Icon size={16}/>}>{prompt}</DropdownItem>)}
                </DropdownMenu>
              </Dropdown>
              {provider && <Button type="button" size="sm" variant="light" className="vc-link"
                isDisabled={!ready} onPress={()=>submit(false)}>{save ? 'Company only' : 'On device'}</Button>}
              <Button type="submit" aria-describedby={disclosure} className="vc-primary" isDisabled={!ready}>
                {checking ? 'Checking…' : providerName ? 'Ask '+providerName : save ? 'Send' : 'On device'}<ArrowUp size={16}/>
              </Button>
            </div>
          </form>
          <div className="vc-disclosure" id={disclosure}>
            {save && <small>{thread && !asking && <Check size={13}/>}{thread && !asking ? 'Saved' : '30-day history'}</small>}
            <small>{checking ? 'Checking access…' : providerName ?
              'Enter shares your question and company records with '+providerName+'.'
              : save ? 'Only your company workspace processes this request.' : 'On-device replies aren’t saved.'}</small>
          </div>
        </div>
      </section>
      {!compact && rail && <aside className="vc-panel vc-archive-panel">{archive}</aside>}
      {compact && <Drawer placement="right" size="xs" isOpen={drawer} onOpenChange={setDrawer}>
        <DrawerContent className="vc-archive-drawer">
          <DrawerHeader className="sr-only">Chat history</DrawerHeader>
          <DrawerBody>{archive}</DrawerBody>
        </DrawerContent>
      </Drawer>}
    </div>
  </>;
}
