'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {LoadingSkeleton} from '../ui/loading-skeleton.jsx';
import {WorkforceRecords} from './workforce-records.jsx';
import {EmployeeForm} from './employee-form.jsx';
import {Activity,EmployeeList,Profile} from './employee-directory.jsx';
import {Departments,Designations,OrganizationTree} from './team-structure.jsx';
import {Action,Confirm,day,Empty,ErrorNote,Field,go,Panel,Person,Pick,State,teamPath,teamViews,title} from './team-fields.jsx';

let invitationReceipt;
function Overview({data}){
  const {overview}=data;
  const metrics=[
    ['Total employees',overview.totalEmployees],['Active employees',overview.activeEmployees],
    ['Inactive employees',overview.inactiveEmployees],['Pending invitations',overview.pendingInvitations],
    ['Active departments',overview.activeDepartments]
  ];
  function breakdown(groups){
    return groups.length?<div className="tm-list">{groups.map(group=><div className="tm-row" key={group.id||'unassigned'}>
      <span>{group.name}</span><strong>{group.count}</strong>
    </div>)}</div>:<Empty>No employee assignments yet.</Empty>;
  }
  const recent=overview.recentEmployees;
  return <><section className="tm-metrics" aria-label="Team summary">{metrics.map(([label,value])=><div className="tm-metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</section>
    <Panel heading="Quick actions"><div className="tm-quick">{[['add','Add employee'],['departments','Add department'],['designations','Create designation'],['permissions','Manage permissions'],['tree','View organization tree']].map(([view,label])=><Action key={view} primary={view==='add'} onPress={()=>go(view)}>{label}</Action>)}</div></Panel>
    <div className="tm-columns"><Panel heading="Employees by department">{breakdown(overview.byDepartment)}</Panel><Panel heading="Employees by branch">{breakdown(overview.byBranch)}</Panel></div>
    <Panel heading="Recently added employees" action={<Action size="sm" onPress={()=>go('employees')}>View all</Action>}>
      {recent.length?<div className="tm-list">{recent.map(e=><div key={e.id} className="tm-row"><Person employee={e}/><div className="tm-actions"><State value={e.status}/><Action size="sm" onPress={()=>go('profile',e.id)}>View profile</Action></div></div>)}</div>:<Empty>Your first employee will appear here.</Empty>}
    </Panel></>;
}
function Permissions({data}){
  const [id,setId]=useState(data.access.templates?.[0]?.code||''),[person,setPerson]=useState('');
  const template=data.access.templates?.find(t=>t.code===id);
  return <><Panel heading="Employee access"><div className="tm-fields">
    <Pick label="Employee" value={person} onChange={setPerson} items={data.employees.filter(e=>e.status!=='archived')}/>
  </div><div><Action primary isDisabled={!person} onPress={()=>go('edit',person)}>Configure permissions</Action></div></Panel>
    {!!data.access.templates?.length&&<Panel heading="Permission templates"><div className="tm-fields"><Pick label="Permission template" value={id} onChange={setId} items={data.access.templates.map(t=>({id:t.code,name:t.label}))}/></div>
      {template&&<><p>{title(template.role)} · {title(template.scope)} scope</p><p className="tm-hint">{template.permissions.map(title).join(' · ')||'No actions granted'}</p></>}</Panel>}
    <Panel heading="Company access controls"><p className="tm-hint">Manage role profiles, teams, sales policies and existing membership controls.</p>
      <div><Action onPress={()=>go('controls')}>Create or edit a custom role profile</Action></div></Panel>
  </>;
}
function Invitations({data,write}){
  const [selected,setSelected]=useState(null);
  return <Panel heading="Invitations" action={<Action primary onPress={()=>go('add')}>Add employee</Action>}>
    {data.invitations.length?<div className="tm-list">{data.invitations.map(i=><div className="tm-row" key={i.id}><div><strong>{i.email}</strong><small>Expires {day(i.expiresAt)}</small></div>
      <div className="tm-actions"><State value={i.status}/>{data.employees.some(e=>e.id===i.employeeId)&&<Action size="sm" onPress={()=>go('profile',i.employeeId)}>Employee profile</Action>}
        {i.status==='pending'&&<Action size="sm" onPress={()=>setSelected(i)}>Revoke invitation</Action>}</div></div>)}</div>:<Empty>No employee invitations have been created.</Empty>}
    {selected&&<Confirm action={{label:'Revoke invitation',description:'The invitation for '+selected.email+' will stop working.'}} close={()=>setSelected(null)}
      confirm={()=>write('/invitations/'+selected.id+'/revoke','POST',{})}/>}
  </Panel>;
}
function Receipt({url,clear}){
  const [copy,setCopy]=useState('');
  return <div className="tm-receipt"><Field label="Private invitation link" type="text" isReadOnly value={url}
    onFocus={e=>e.target.select()}/><p className="tm-hint">Share this link directly with the invited employee.</p>
    <div className="tm-actions"><Action size="sm" onPress={async()=>{try{await navigator.clipboard.writeText(url);setCopy('Link copied.');}catch{setCopy('Select the link and copy it manually.');}}}>Copy link</Action>
      <Action size="sm" onPress={clear}>Dismiss</Action><span role="status">{copy}</span></div></div>;
}

function EditEmployee({id,data,refresh,created}){
  const [result,setResult]=useState(null),[retry,setRetry]=useState(0);
  const company=window.Account.activeCompany?.id,user=window.Account.user?.id;
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    const current=()=>active&&window.Account.activeCompany?.id===company&&window.Account.user?.id===user;
    window.Account.api(teamPath+'/employees/'+encodeURIComponent(id),'GET',undefined,{signal:controller.signal}).then(({employee})=>{
      if(current())setResult({employee});
    }).catch(err=>{if(current())setResult({error:err.message});});
    return ()=>{active=false;controller.abort();};
  },[id,retry,company,user]);
  if(result?.error)return <Panel heading="Edit employee"><ErrorNote message={result.error}/><Action onPress={()=>{setResult(null);setRetry(n=>n+1);}}>Retry</Action></Panel>;
  if(!result?.employee)return <LoadingSkeleton kind="panel" label="Loading employee details"/>;
  return <EmployeeForm employee={result.employee} data={data} refresh={refresh} created={created}/>;
}

export default function TeamManagement({view,employeeKey}){
  const [data,setData]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[receipt,setReceipt]=useState('');
  const company=window.Account.activeCompany?.id,user=window.Account.user?.id,alive=useRef(false),request=useRef(0),directoryRead=useRef(null);
  const current=useCallback(()=>alive.current&&window.Account.activeCompany?.id===company&&window.Account.user?.id===user,[company,user]);
  const refresh=useCallback(async()=>{
    if(!current())throw new Error('Your workspace changed. Reopen Team Management.');
    const number=++request.current;
    directoryRead.current?.abort();
    const controller=new AbortController();
    directoryRead.current=controller;
    const snapshot=await window.Account.api(teamPath+'/directory','GET',undefined,{signal:controller.signal});
    if(!current())throw new Error('Your workspace changed. Reopen Team Management.');
    if(number===request.current){setData(snapshot);setError('');}
    return snapshot;
  },[current]);
  useEffect(()=>{
    alive.current=true;
    if(invitationReceipt){
      if(invitationReceipt.company===company&&invitationReceipt.user===user&&invitationReceipt.employee===employeeKey&&view==='profile'&&Date.now()<invitationReceipt.expires)setReceipt(invitationReceipt.url);
      invitationReceipt=undefined;
    }
    refresh().catch(e=>{if(current()&&e.name!=='AbortError')setError(e.message);});
    return ()=>{alive.current=false;directoryRead.current?.abort();};
  },[refresh,current,company,user,employeeKey,view]);
  async function write(path,method,body){
    if(!current())throw new Error('Your workspace changed. Reopen Team Management.');
    const result=await window.Account.api(teamPath+path,method,body);
    if(current()){
      setMessage(result.message||'Changes saved.');
      try{await refresh();}catch(e){if(current()&&e.name!=='AbortError')setError('Changes saved. '+e.message);}
    }
    return result;
  }
  function finish(result,previous){
    if(!current())return;
    const e=result.employee||previous;
    if(result.shareUrl)invitationReceipt={url:result.shareUrl,company,user,employee:e?.id,expires:Date.now()+90000};
    window.Account.setMessage([result.message||'Employee saved.',e?.employeeId].filter(Boolean).join(' · '));
    go(e?.id?'profile':'employees',e?.id);
  }
  const selectedView=teamViews.some(([id])=>id===view)||['edit','profile','department-employees'].includes(view)?view:'overview';
  const selectedEmployee=data?.employees.find(e=>e.id===employeeKey);
  const navView=['edit','profile','department-employees'].includes(selectedView)?'employees':selectedView;
  return <div className="team-management" data-team-view={selectedView}>
    <header className="tm-header"><div><h1>Team Management</h1><p>{window.Account.activeCompany?.name}</p></div>
      {selectedView==='overview'&&<Action onPress={()=>go('controls')}>Company access controls</Action>}</header>
    <nav className="tm-navigation tm-desktop-views" aria-label="Team Management">{teamViews.map(([id,label])=><Action key={id} size="sm" aria-current={id===navView?'page':undefined} onPress={()=>go(id)}>{label}</Action>)}</nav>
    <div className="tm-mobile-views"><Pick label="Team section" items={teamViews.map(([id,name])=>({id,name}))} value={navView} onChange={id=>{if(id&&id!==navView)go(id);}}/></div>
    {message&&<div role="status" aria-live="polite" className="tm-notice">{message}</div>}
    {receipt&&<Receipt url={receipt} clear={()=>setReceipt('')}/>}
    {error&&<div><ErrorNote message={error}/><Action onPress={()=>refresh().catch(e=>{if(current())setError(e.message);})}>Retry</Action></div>}
    {!data&&!error&&<LoadingSkeleton kind="panel" count={3} label="Loading team records"/>}
    {data&&<>
      {selectedView==='overview'&&<Overview data={data}/>}
      {['employees','department-employees'].includes(selectedView)&&<EmployeeList data={data} write={write} initialDepartment={selectedView==='department-employees'?employeeKey:''}/>}
      {selectedView==='add'&&<EmployeeForm data={data} refresh={refresh} created={finish}/>}
      {selectedView==='edit'&&(selectedEmployee?<EditEmployee key={selectedEmployee.id} id={selectedEmployee.id} data={data} refresh={refresh} created={finish}/>:<Panel heading="Employee unavailable"><Empty>Open the employee list to select a record in this company.</Empty></Panel>)}
      {selectedView==='departments'&&<Departments data={data} write={write} showDepartment={id=>go('department-employees',id)}/>}
      {selectedView==='designations'&&<Designations data={data} write={write}/>}
      {['attendance','payroll'].includes(selectedView)&&<WorkforceRecords key={selectedView} view={selectedView}/>}
      {selectedView==='tree'&&<OrganizationTree data={data}/>}
      {selectedView==='permissions'&&<Permissions data={data}/>}
      {selectedView==='invitations'&&<Invitations data={data} write={write}/>}
      {selectedView==='activity'&&<Panel heading="Employee activity"><Activity events={data.activity}/></Panel>}
      {selectedView==='profile'&&<Profile data={data} employeeId={employeeKey} write={write} onInvitation={result=>setReceipt(result.shareUrl||'')}/>}
    </>}
  </div>;
}
