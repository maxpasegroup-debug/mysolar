'use client';

import {useEffect,useRef,useState} from 'react';
import {autopilotModes as modes,planStates as states} from '../../../shared/owner-workspace.js';
import {Button,Checkbox,Drawer,DrawerBody,DrawerContent,DrawerHeader,Input,Select,SelectItem,Skeleton,Textarea} from '@heroui/react';
import {ArrowUpRight,BrainCircuit,Check,ChevronDown,Clock3,Pause,RefreshCw,SlidersHorizontal,
  ThumbsDown,ThumbsUp,Trash2,X} from 'lucide-react';

const endpoint='/companies/current/automation/autopilot';
const goals={balanced:'Balanced',leads:'Lead response',delivery:'Project delivery',collections:'Collections'};
const labels={allocate:'Assign lead',followup:'Follow up on lead',collection:'Review overdue invoice',
  project:'Review delayed installation',service:'Review overdue service'};
const resources={allocate:'leads',followup:'leads',collection:'invoices',project:'projects',service:'service'};
const issues={MODEL_UNAVAILABLE:'Planner unavailable. Try again later.',DATA_CHANGED:'Records changed. Request a fresh plan.',
  LEASE_EXPIRED:'Planning timed out.',DAILY_LIMIT:'Daily limit reached.',NO_ELIGIBLE_WORK:'No eligible cases.',
  ACCESS_CHANGED:'Owner access changed.',RETRY_LATER:'Check failed. A retry is scheduled.'};
const when=date=>new Date(date).toLocaleString('en-IN',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0});
const field={inputWrapper:'pilot-field'};
const basic={size:'sm',variant:'flat',className:'vc-link'};

function Policy({data,save,busy,cancel,sales}){
  const [draft,set]=useState(()=>sales && data.policy.mode==='paused'?{...data.policy,goal:'leads'}:data.policy);
  const [approved,approve]=useState(false);
  const inRange=(value,max)=>/^\d+$/.test(value)&&Number(value)>=1&&Number(value)<=max;
  const valid=inRange(draft.dailyLimit,20)&&inRange(draft.loadLimit,40);
  function edit(key,value){set(old=>({...old,[key]:value}));approve(false);}
  const auto=draft.mode==='automatic';
  const staff=draft.staff.filter(id=>data.roster.some(m=>m.id===id));
  return <div className="pilot-edit">
    <div className="pilot-fields">
      {Object.entries({mode:{review:modes.review,automatic:modes.automatic},goal:goals}).map(([key,values])=>
        <Select key={key} label={key==='mode'?'Authority':'Business priority'} classNames={{trigger:'pilot-field'}}
          selectedKeys={[key==='mode'&&draft.mode==='paused'?'review':draft[key]]} disallowEmptySelection
          onSelectionChange={keys=>edit(key,[...keys][0])}>
          {Object.entries(values).map(([id,title])=><SelectItem key={id}>{title}</SelectItem>)}
        </Select>)}
      <Input type="number" min={1} max={20} isInvalid={!inRange(draft.dailyLimit,20)} errorMessage="Choose 1–20 tasks." classNames={field} label="Tasks per day" value={String(draft.dailyLimit)}
        onValueChange={value=>edit('dailyLimit',value)}/>
      <Input type="number" min={1} max={40} isInvalid={!inRange(draft.loadLimit,40)} errorMessage="Choose 1–40 open items." classNames={field} label="Open leads + tasks per person" value={String(draft.loadLimit)}
        onValueChange={value=>edit('loadLimit',value)}/>
    </div>
    <Select label="Approved sales team" selectionMode="multiple" selectedKeys={staff}
      onSelectionChange={keys=>edit('staff',[...keys])} classNames={{trigger:'pilot-field'}}
      placeholder="Choose employees" isDisabled={!data.roster.length}
      description={data.roster.length?'Excludes leave and absences. A recorded territory must match the lead location.':'No active sales staff with CRM and task access.'}>
      {data.roster.map(m=><SelectItem key={m.id} textValue={m.name}>{m.name} · {m.load} open{!m.available?' · away':''}</SelectItem>)}
    </Select>
    {auto&&!staff.length&&<p role="status">Select at least one eligible employee for automatic assignments.</p>}
    <p>Checks run every 30 minutes. Manual scans always wait for approval. Project, service and invoice reviews require your decision. No customer messages or payments.</p>
    <Checkbox isSelected={approved} onValueChange={approve} size="sm" color="success">
      {auto?'Allow Ummukulsu to assign leads, set follow-up dates and create internal tasks within these limits.':'Prepare plans and wait for my approval before assigning work.'}
    </Checkbox>
    <div className="pilot-row">
      <Button size="sm" className="vc-primary" isDisabled={busy||!valid||!approved||(auto&&!staff.length)||data.brain==='disabled'}
        onPress={()=>save({mode:auto?'automatic':'review',revision:draft.revision,staff,goal:draft.goal,
          loadLimit:Number(draft.loadLimit),dailyLimit:Number(draft.dailyLimit),confirm:true})}>Save policy</Button>
      <Button {...basic} onPress={cancel}>Cancel</Button>
    </div>
  </div>;
}

function Plan({run,busy,act}){
  const pending=run.state==='pending';
  const path='/runs/'+run.id;
  return <div className="pilot-run">
    <div className="pilot-row"><strong>{states[run.state]}</strong>
      <small>{when(run.created_at)} IST · {run.trigger_kind==='owner'?'Requested':'Scheduled'} · Policy {run.policy_revision}</small></div>
    {run.error_code&&<p>{issues[run.error_code]}</p>}
    {run.plan.map((item,i)=>{
      const sales=['allocate','followup'].includes(item.kind);
      const result=run.outcomes[item.id];
      return <div className="pilot-item" key={item.id}>
        <div className="pilot-row">
          <strong>{i+1}. {labels[item.kind]}</strong>
          <Button as="a" {...basic} href={'#/distributor/record?kind='+resources[item.kind]+'&id='+item.id}>
            {item.title}<ArrowUpRight size={14}/></Button>
        </div>
        <p>{item.priority} priority · {item.days} days waiting{sales?' · '+item.load+' open for '+item.name:''}</p>
        {sales&&<small>{item.continuity?'Existing customer assignment':'Available capacity'}{item.territoryMatch?' · Territory match':''} · Routing fit {item.fit}/100</small>}
        <p>{item.kind==='allocate'?'Assign → ':''}{sales?'Set follow-up → ':''}Create internal task for <b>{item.name}</b> · Due {item.due}</p>
        <div className="pilot-row">
          {item.taskId&&<Button as="a" {...basic} href={'#/distributor/record?kind=tasks&id='+item.taskId}>
            Task · {result?.task?.replaceAll('_',' ')}{result?.escalated?' · Escalated':''}<ArrowUpRight size={14}/></Button>}
          {sales&&['completed','declined'].includes(run.state)&&<>
            <small>Good assignment?</small>
            {[true,false].map(helpful=>{
              const Icon=helpful?ThumbsUp:ThumbsDown;
              return <Button key={String(helpful)} {...basic} isIconOnly aria-label={(helpful?'Prefer':'Discourage')+' this match for '+item.name}
                aria-pressed={run.feedback[item.id]===helpful} isDisabled={busy}
                onPress={()=>act(path+'/feedback',{recordId:item.id,helpful})}><Icon size={15}/></Button>;
            })}
          </>}
        </div>
      </div>;
    })}
    {pending&&<div className="pilot-row">
      <Button size="sm" className="vc-primary" isDisabled={busy||Date.parse(run.expires_at)<=Date.now()}
        onPress={()=>act(path+'/decision',{decision:'approve'})}><Check size={15}/>Approve &amp; execute</Button>
      <Button {...basic} isDisabled={busy} onPress={()=>act(path+'/decision',{decision:'reject'})}><X size={15}/>Reject</Button>
      <small>Expires {when(run.expires_at)} IST</small>
    </div>}
  </div>;
}

function Forecast({metrics}){
  const m=metrics;
  const rows=[['New leads',m.leads],['Tasks completed',m.completed],['Confirmed orders',m.sales]].filter(([,r])=>r);
  return <div className="pilot-outlook">
    <div className="pilot-numbers">
      {[[m.unassigned,'Unassigned leads'],[m.overdue,'Overdue tasks'],[m.due,'Due within 7 days']].map(([n,label])=>
        <div key={label}><small>{label}</small><strong>{n}</strong></div>)}
    </div>
    <h3>Next 7 days · estimates</h3>
    {rows.map(([label,row])=>{
      const value=n=>label==='Confirmed orders'?currency.format(n):n;
      return <div className="pilot-row" key={label}><span>{label}</span><b>{value(row.estimate)}</b>
        <small>Last week {value(row.last)} · Mean error {value(row.mae)} over {row.weeks-2} checks</small></div>;
    })}
    {!rows.length&&<p>Forecasts need four complete weeks and recorded activity.</p>}
    {m.capacityGap>0&&<p>At the recent pace, {m.capacityGap} tasks may carry over. Check blocked tasks and team availability.</p>}
  </div>;
}

function Guidance({items,act,busy}){
  const [q,question]=useState(''),[a,answer]=useState('');
  return <div className="pilot-edit">
    <p>Save a corrected answer for your chats. Ask the same question to recall it. Keep personal data, credentials and live figures out.</p>
    <Input label="Company question" maxLength={180} value={q} onValueChange={question} classNames={field}/>
    <Textarea label="Correct answer" maxLength={550} minRows={2} value={a} onValueChange={answer} classNames={field}/>
    <Button className="vc-primary" size="sm" isDisabled={busy||q.trim().length<5||a.trim().length<3}
      onPress={async()=>{if(await act('/memory',{question:q,answer:a})){question('');answer('');}}}>Save answer</Button>
    {items.map(item=><div className="pilot-item" key={item.id}>
      <strong>{item.question}</strong><p>{item.answer}</p>
      <div className="pilot-row"><small>Version {item.revision} · {when(item.updated_at)} IST</small>
        <Button {...basic} onPress={()=>{question(item.question);answer(item.answer);}}>Edit</Button>
        <Button {...basic} aria-label={'Forget '+item.question} isIconOnly isDisabled={busy}
          onPress={()=>act('/memory/'+item.id,{},'DELETE')}><Trash2 size={15}/></Button>
      </div>
    </div>)}
  </div>;
}

// A fresh chat card can open the existing authenticated planner. Opening
// the drawer never changes a policy, requests a run or approves a plan.
export function PlanDrawer({company}){
  const [open,setOpen]=useState(false);
  if(!company||company!==window.Account.activeCompany?.id)return null;
  return <>
    <Button className="vc-primary" size="sm" radius="full" onPress={()=>setOpen(true)}>
      <BrainCircuit size={16}/>Open Autopilot
    </Button>
    <Drawer isOpen={open} onOpenChange={setOpen} placement="right" size="xl" scrollBehavior="inside">
      <DrawerContent className="vc-plan-drawer">
        <DrawerHeader>Automation Centre</DrawerHeader>
        <DrawerBody>{open&&<Autopilot key={company}/>}</DrawerBody>
      </DrawerContent>
    </Drawer>
  </>;
}

export function Autopilot({approvals=false,sales=false,activity=false,selectView}){
  const account=window.Account,company=account.activeCompany?.id;
  const [data,set]=useState(null),[busy,working]=useState(false),[error,fail]=useState(''),[section,open]=useState('');
  const latest=useRef(0),pending=useRef(false);
  const [notice,announce]=useState('');
  async function refresh(){
    const seq=++latest.current;
    try{
      const result=await account.api(endpoint,'GET');
      if(seq===latest.current&&company===account.activeCompany?.id){set(result);fail('');}
    }catch(e){if(seq===latest.current)fail(e.message);}
  }
  useEffect(()=>{refresh();return ()=>{latest.current++;};},[company]);
  // The first request starts the local writer. Recheck during warm-up and
  // planning, then stop polling as soon as the state is settled.
  useEffect(()=>{
    if(!data || busy || error || (data.brain!=='unavailable' && !data.runs.some(run=>run.state==='planning')))return;
    let tries=0;
    const timer=setInterval(()=>{
      if(++tries>=10)clearInterval(timer);
      refresh();
    },3000);
    return ()=>clearInterval(timer);
  },[data?.brain,data?.runs.some(run=>run.state==='planning'),busy,company,error]);
  async function act(path,body,method='POST'){
    if(pending.current || company!==account.activeCompany?.id)return false;
    pending.current=true;
    working(true);fail('');announce('');
    try{
      await account.api(endpoint+path,method,body);
      if(company!==account.activeCompany?.id)return false;
      if(path==='/pause')announce('Autopilot paused. Scheduled work has stopped.');
      if(path==='/policy')announce('Policy saved. Scheduled checks are active.');
      await refresh();
      return true;
    }catch(e){await refresh();fail(e.message);return false;}
    finally{pending.current=false;working(false);}
  }
  if(!data)return <section className="vc-panel" role="status">
    {error?<><p>{error}</p><Button {...basic} onPress={refresh}>Try again</Button></>:
      <Skeleton className="og-skeleton" aria-label="Loading Autopilot"/>}</section>;
  const p=data.policy,paused=p.mode==='paused',active=data.runs.find(r=>['planning','pending'].includes(r.state));
  const latestRun=active||data.runs[0];
  const toggle=value=>open(section===value?'':value);
  if(activity)return <section className="vc-panel pilot">
    <div className="pilot-row"><h2>Autopilot activity</h2>
      <Button {...basic} onPress={refresh} isDisabled={busy}><RefreshCw size={14}/>Refresh</Button>
      <Button {...basic} onPress={()=>selectView('approvals')}>Decisions &amp; approvals</Button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {data.runs.length?data.runs.map(run=><Plan key={run.id} run={run} busy={busy} act={act}/>):
      <p>No plans yet. Open Automations to set a policy and prepare your first plan.</p>}
    <Button {...basic} onPress={()=>selectView('automation')}>Open Automations</Button>
  </section>;
  return <section className="vc-panel pilot">
    <div className="pilot-row pilot-head">
      <BrainCircuit size={22}/><h2>Autopilot</h2><span className="pilot-mode" data-paused={paused}>{modes[p.mode]}</span>
      <Button {...basic} isIconOnly aria-label="Refresh Autopilot" onPress={refresh}><RefreshCw size={16}/></Button>
      {!paused&&<Button {...basic} onPress={()=>act('/pause',{})}><Pause size={14}/>Pause</Button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {sales&&<div className="pilot-row">
      <p>Sales routing uses the same Autopilot policy as the rest of this company. Choose Lead response to prioritize sales.</p>
      <Button {...basic} onPress={()=>selectView('pipeline')}>View leads</Button>
      <Button {...basic} as="a" href="#/distributor/team?view=employees">Sales team</Button>
    </div>}
    {p.error&&p.error!==latestRun?.error_code&&<p>{issues[p.error]}</p>}
    {data.brain!=='ready'&&<p role="status">Planning is currently unavailable. Existing reviews remain visible.</p>}
    {!approvals&&<>
      <div className="pilot-row">
        <Button className="vc-primary" size="sm" isDisabled={busy||paused||!!active||data.brain!=='ready'}
          isLoading={busy&&!section} onPress={()=>act('/runs',{requestId:crypto.randomUUID()})}>Prepare plan</Button>
        <Button {...basic} aria-expanded={section==='policy'} onPress={()=>toggle('policy')}><SlidersHorizontal size={15}/>{paused?'Set up':'Edit policy'}</Button>
        {!paused&&<small><Clock3 size={14}/> {data.metrics.used}/{p.dailyLimit} tasks today · Next check {when(p.nextRun)} IST</small>}
      </div>
      {section==='policy'&&<Policy sales={sales} key={p.revision} data={data} busy={busy} cancel={()=>open('')}
        save={async body=>{if(await act('/policy',body,'PUT'))open('');}}/>}
      <Forecast metrics={data.metrics}/>
    </>}
    {latestRun&&(!approvals||active)?<Plan run={latestRun} busy={busy} act={act}/>:approvals&&<p>No plans waiting for approval.</p>}
    {!approvals&&<>
      <div className="pilot-row">
        {['Activity','Saved answers'].map(label=><Button {...basic} key={label} aria-expanded={section===label}
          onPress={()=>toggle(label)}>{label}<ChevronDown size={14}/></Button>)}
      </div>
      {section==='Activity'&&<>
        <p>Rate assignments to improve future matches. Feedback only affects your routing preferences.</p>
        {data.runs.filter(r=>r!==latestRun).map(r=><Plan key={r.id} run={r} busy={busy} act={act}/>)}
      </>}
      {section==='Saved answers'&&<Guidance items={data.memories} act={act} busy={busy}/>}
    </>}
  </section>;
}
