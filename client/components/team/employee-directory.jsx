'use client';

import {useEffect,useState} from 'react';
import {WorkforceRecords} from './workforce-records.jsx';
import {PersonnelVault} from './personnel-vault.jsx';
import {Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger,
  Table, TableBody, TableCell, TableColumn, TableHeader, TableRow} from '@heroui/react';
import {Ellipsis, Pencil, UserCheck, UserMinus, Archive, ShieldOff} from 'lucide-react';
import {TablePages,useTablePageSize} from '../ui/table-pages.jsx';
import {LoadingSkeleton} from '../ui/loading-skeleton.jsx';
import {Action,choices,Confirm,day,Details,Empty,employmentTypes,ErrorNote,Field,findName,go,Panel,Person,Pick,scopeLabels,SearchPick,State,teamPath,title} from './team-fields.jsx';

const statusActions={pending:['inactive','revoked','archived'],active:['inactive','revoked','archived'],inactive:['active','revoked','archived'],revoked:['active','archived'],archived:[]};
const actionLabels={inactive:'Deactivate employee',active:'Activate employee',revoked:'Revoke access',archived:'Archive employee'};

const statusIcons={inactive:UserMinus,active:UserCheck,revoked:ShieldOff,archived:Archive};

function StatusConfirmation({employee,status,close,write}) {
  return <Confirm action={{label:actionLabels[status],description:'Apply this change to '+employee.name+' in this company. '+
    (status==='active'?'Their assigned permissions will apply.':'Their current access and outstanding invitations may be revoked.')}}
    close={close} confirm={()=>write('/employees/'+employee.id+'/status','POST',{status,revision:employee.revision})}/>;
}

function EmployeeActions({employee,change}) {
  return <div className="tm-table-actions">
    <Action size="sm" onPress={()=>go('profile',employee.id)} aria-label={'View profile for '+employee.name}>View profile</Action>
    {employee.status!=='archived' && <Dropdown placement="bottom-end" className="record-menu">
      <DropdownTrigger><Button size="sm" radius="full" isIconOnly className="tm-action" aria-label={'Manage '+employee.name}>
        <Ellipsis size={17}/></Button></DropdownTrigger>
      <DropdownMenu aria-label="Employee actions" onAction={key=>key==='edit'?go('edit',employee.id):change({employee,status:key})}>
        <DropdownItem key="edit" startContent={<Pencil size={16}/>}>Edit employee</DropdownItem>
        {(statusActions[employee.status]||[]).map(status=>{
          const Icon=statusIcons[status];
          return <DropdownItem key={status} startContent={<Icon size={16}/>}>{actionLabels[status]}</DropdownItem>;
        })}
      </DropdownMenu>
    </Dropdown>}
  </div>;
}

export function EmployeeList({data,write,initialDepartment='',initialDesignation=''}){
  const [change,setChange]=useState(null);
  const [host,size]=useTablePageSize(12,940,290,76);
  const [filters,setFilters]=useState({search:'',departmentId:initialDepartment,designationId:initialDesignation,branchId:'',employmentType:'',status:''});
  const [page,setPage]=useState(1),[filtersOpen,setFiltersOpen]=useState(false);
  function filter(key,value){setFilters(f=>({...f,[key]:value,...(key==='departmentId'?{designationId:''}:{})}));setPage(1);}
  const [term,setTerm]=useState(''),[retry,setRetry]=useState(0),[response,setResponse]=useState(null);
  useEffect(()=>{
    const timer=setTimeout(()=>setTerm(filters.search.trim()),200);
    return ()=>clearTimeout(timer);
  },[filters.search]);
  const params=new URLSearchParams({page:String(page),pageSize:String(size)});
  for(const [key,value] of Object.entries({...filters,search:term}))if(value)params.set(key,value);
  const query=params.toString();
  const company=window.Account.activeCompany?.id,user=window.Account.user?.id;
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    const current=()=>active&&window.Account.activeCompany?.id===company&&window.Account.user?.id===user;
    window.Account.api(teamPath+'/employees?'+query,'GET',undefined,{signal:controller.signal}).then(result=>{
      if(current())setResponse({query,retry,result});
    }).catch(err=>{if(current())setResponse({query,retry,error:err.message});});
    return ()=>{active=false;controller.abort();};
  },[query,retry,company,user]);
  const matches=response?.query===query&&response.retry===retry&&filters.search.trim()===term;
  const result=matches?response.result:null,error=matches?response.error:null;
  const total=result?.total||0,count=Math.max(1,Math.ceil(total/(result?.pageSize||size))),current=result?.page||1;
  const filtered=Object.values(filters).some(Boolean);
  const filterCount=Object.entries(filters).filter(([key,value])=>key!=='search'&&value).length;
  const columns=['Employee','Department / designation','Branch / manager','Mobile number','Employment','Account status','Actions'];
  return <Panel heading={result?'All employees ('+total+')':'All employees'} action={<Action primary onPress={()=>go('add')}>Add employee</Action>}>
    <div ref={host} className="tm-directory-search">
      <Field label="Search employees" type="search" placeholder="Name, mobile or employee ID" value={filters.search} onChange={value=>filter('search',value)}/>
      <Action className="tm-action tm-filter-toggle" aria-expanded={filtersOpen} aria-controls="employee-filters" onPress={()=>setFiltersOpen(!filtersOpen)}>
        {filtersOpen?'Hide filters':'Filters'}{filterCount?' ('+filterCount+')':''}
      </Action>
    </div>
    <div className="tm-filters tm-directory-filters" id="employee-filters" data-open={filtersOpen}>
      <SearchPick label="Department" items={data.departments} value={filters.departmentId} onChange={v=>filter('departmentId',v)}/>
      <SearchPick key={filters.departmentId} label="Designation" items={data.designations.filter(d=>!filters.departmentId||d.departmentId===filters.departmentId)} value={filters.designationId} onChange={v=>filter('designationId',v)}/>
      {!!data.branches.length&&<SearchPick label="Branch" items={data.branches} value={filters.branchId} onChange={v=>filter('branchId',v)}/>}
      <Pick label="Employment type" items={choices([['all','All types'],...employmentTypes])} value={filters.employmentType||'all'} onChange={v=>filter('employmentType',v==='all'?'':v)}/>
      <Pick label="Account status" items={choices([['all','All statuses'],...['pending','active','inactive','revoked','archived'].map(v=>[v,title(v)])])} value={filters.status||'all'} onChange={v=>filter('status',v==='all'?'':v)}/>
    </div>
    {error?<div><ErrorNote message={error}/><Action onPress={()=>setRetry(n=>n+1)}>Retry employee list</Action></div>
      :!result?<LoadingSkeleton kind="panel" count={2} label="Loading employees"/>
      :total>0?<><div className="tm-pages">
        <small role="status">{(current-1)*result.pageSize+1}–{Math.min(current*result.pageSize,total)} of {total}</small>
        <TablePages label="Employee list pages" page={current} total={count} onChange={setPage}/>
      </div>
      <div className="tm-table-wrap"><Table aria-label="Company employees" removeWrapper classNames={{table:'tm-table'}}>
        <TableHeader>{columns.map(c=><TableColumn key={c} isRowHeader={c===columns[0]}>{c}</TableColumn>)}</TableHeader>
        <TableBody>{result.employees.map(e=><TableRow key={e.id} textValue={e.name}>
          <TableCell data-label={columns[0]}><Person employee={e}/></TableCell>
          <TableCell data-label={columns[1]}>{findName(data.departments,e.departmentId)}<br/><small>{findName(data.designations,e.designationId)}</small></TableCell>
          <TableCell data-label={columns[2]}>{findName(data.branches,e.branchId)}<br/><small>{findName(data.employees,e.managerId,'Business owner')}</small></TableCell>
          <TableCell data-label={columns[3]}>{e.phone||'—'}</TableCell>
          <TableCell data-label={columns[4]}>{title(e.employmentType)||'—'}<br/><small>{day(e.joiningDate)}</small></TableCell>
          <TableCell data-label={columns[5]}><State value={e.status}/></TableCell>
          <TableCell data-label={columns[6]}><EmployeeActions employee={e} change={setChange}/></TableCell>
        </TableRow>)}</TableBody>
      </Table></div></>:<Empty>{filtered?'No employees match these filters.':'Your company has no employees yet.'}</Empty>}
    {change&&<StatusConfirmation {...change} close={()=>setChange(null)}
      write={async(...args)=>{await write(...args);setRetry(n=>n+1);}}/>}
  </Panel>;
}
export function Activity({events}){
  return events.length?<div className="tm-list">{events.map((event,i)=><div className="tm-row" key={event.id||i}>
    <div><strong>{title(event.action)}</strong><small>{event.actor||'Company account'}</small></div><small>{day(event.createdAt||event.created_at)}</small>
  </div>)}</div>:<Empty>No employee activity has been recorded.</Empty>;
}
function AssignmentList({records}){
  return <div className="tm-list">{records.map(row=><div className="tm-row" key={row.id}><strong>{row.name||row.title||row.reference||row.id}</strong>
    {row.status&&<State value={row.status}/>}</div>)}</div>;
}

export function Profile({data,employeeId,write,onInvitation}){
  const [detail,setDetail]=useState(null),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(null),
    [tab,setTab]=useState('Overview'),[loadingInvite,setLoadingInvite]=useState(false),[retry,setRetry]=useState(0);
  const summary=data.employees.find(e=>e.id===employeeId);
  const company=window.Account.activeCompany?.id,user=window.Account.user?.id;
  useEffect(()=>{
    const controller=new AbortController();let active=true;setError('');
    const current=()=>active&&window.Account.activeCompany?.id===company&&window.Account.user?.id===user;
    window.Account.api(teamPath+'/employees/'+encodeURIComponent(employeeId),'GET',undefined,{signal:controller.signal}).then(result=>{if(current())setDetail(result);})
      .catch(e=>{if(current())setError(e.message);});
    return ()=>{active=false;controller.abort();};
  },[employeeId,summary?.revision,retry,company,user]);
  if(!detail){
    if(error)return <Panel heading="Employee profile"><ErrorNote message={error}/><Action onPress={()=>setRetry(n=>n+1)}>Try again</Action></Panel>;
    return <LoadingSkeleton kind="panel" count={2} label="Loading employee profile"/>;
  }
  const e={...detail.employee,status:summary?.status||detail.employee.status,revision:summary?.revision??detail.employee.revision};
  const baseTabs=['Overview','Personal information','Employment details','Department & designation','Reporting hierarchy','Roles & permissions'];
  const modules={customers:'Assigned customers',tasks:'Assigned tasks',projects:'Assigned projects'};
  const assignments=detail.assignments||{},assignedTabs=Object.entries(modules).filter(([key])=>Array.isArray(assignments[key])&&assignments[key].length);
  const selectedModule=assignedTabs.find(([,label])=>label===tab)?.[0];
  const personal=[['Full name',e.name],['Mobile number',e.phone],['Email address',e.email],['Address',e.address]];
  const employment=[['Employee ID',e.employeeId],['Employment type',title(e.employmentType)],['Joining date',day(e.joiningDate)],['Branch',findName(data.branches,e.branchId)],['Account status',title(e.status)],['Invitation status',title(e.invitationStatus)||'Not invited']];
  const department=[['Department',findName(data.departments,e.departmentId)],['Designation',findName(data.designations,e.designationId)]];
  const hierarchy=[['Reports to',findName(data.employees,e.managerId,data.owner?.name||'Business owner')],['Team',findName(data.teams,e.teamId)],['Direct reports',data.employees.filter(other=>other.managerId===e.id).map(other=>other.name).join(', ')||'None']];
  const roles=[['Primary role',findName(data.access.roles,e.role,title(e.role))],['Additional roles',(e.roles||[]).map(r=>findName(data.access.roles,r,title(r))).join(', ')||'None'],['Custom role profile',findName(data.profiles,e.profileId,'None')],['Scope',scopeLabels[e.scope]||'Existing role access'],['Permissions',(e.permissions||[]).map(title).join(', ')||'None']];
  const rows={'Overview':[...employment.slice(0,2),...department,...hierarchy.slice(0,1),...employment.slice(4)],'Personal information':personal,'Employment details':employment,'Department & designation':department,'Reporting hierarchy':hierarchy,'Roles & permissions':roles};
  async function invite(delivery){
    if(loadingInvite)return;setLoadingInvite(true);setError('');
    try{const result=await write('/employees/'+e.id+'/invite','POST',{delivery});onInvitation(result);}
    catch(err){setError(err.message);}finally{setLoadingInvite(false);}
  }
  return <>
    <Panel heading="Employee profile" action={<Action onPress={()=>go('employees')}>All employees</Action>}>
      <div className="tm-row"><Person employee={e}/><State value={e.status}/></div>
      <nav className="tm-navigation" aria-label="Employee profile sections">{[...baseTabs,...assignedTabs.map(([,v])=>v),'Attendance','Payroll','Personnel documents','Activity history'].map(label=>
        <Action size="sm" key={label} aria-current={tab===label?'page':undefined} onPress={()=>setTab(label)}>{label}</Action>)}</nav>
      {rows[tab]&&<Details rows={rows[tab]}/>}
      {selectedModule&&<AssignmentList records={assignments[selectedModule]}/>}
      {tab==='Personnel documents'&&<PersonnelVault key={e.id} employeeId={e.id}/>}
      {['Attendance','Payroll'].includes(tab)&&<WorkforceRecords key={e.id+tab} view={tab.toLowerCase()} employeeId={e.id}/>}
      {tab==='Activity history'&&<Activity events={detail.activity||[]}/>}
    </Panel>
    <Panel heading="Employee actions"><div className="tm-actions">
      {e.status!=='archived'&&<Action primary onPress={()=>go('edit',e.id)}>Edit employee</Action>}
      {e.status==='pending'&&<><Action isLoading={loadingInvite} onPress={()=>invite('share')}>{e.invitationStatus?'Create new invitation link':'Create invitation link'}</Action>
        {data.emailAvailable&&<Action isDisabled={loadingInvite} onPress={()=>invite('email')}>{e.invitationStatus?'Resend invitation':'Send invitation'}</Action>}</>}
      {(statusActions[e.status]||[]).map(status=><Action key={status} onPress={()=>setConfirmed(status)}>{actionLabels[status]}</Action>)}
    </div><ErrorNote message={error}/></Panel>
    {confirmed&&<StatusConfirmation employee={e} status={confirmed} close={()=>setConfirmed(null)} write={write}/>}
  </>;
}
