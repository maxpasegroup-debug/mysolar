'use client';

import {useState} from 'react';
import {Checkbox} from '@heroui/react';
import {Action,Confirm,Empty,ErrorNote,Field,findName,go,Panel,Person,Pick,SearchPick,State,title} from './team-fields.jsx';

export function Departments({data,write,showDepartment}){
  const [selected,setSelected]=useState(null),[custom,setCustom]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [branch,setBranch]=useState(''),[confirmation,setConfirmation]=useState(null);
  async function submit(path,method,payload,after){
    if(busy)return;setBusy(true);setError('');
    try{await write(path,method,payload);after?.();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const update=values=>setSelected(s=>({...s,...values}));
  const activeCodes=new Set(data.departments.map(d=>d.code));
  return <>
    <Panel heading="Company departments" action={<Action primary onPress={()=>{setSelected({name:'',description:'',code:'',headId:''});setCustom(true);}}>Add department</Action>}>
      {!data.departments.length?<Empty>Activate a department below or add one for your company.</Empty>:<div className="tm-list">{data.departments.map(d=><div className="tm-row" key={d.id}>
        <div><strong>{d.name}</strong><small>{d.code} · {d.employeeCount} employees · {findName(data.owner?[data.owner,...data.employees]:data.employees,d.headId,'No department head')}</small></div>
        <div className="tm-actions"><State value={d.status}/><Action size="sm" onPress={()=>showDepartment(d.id)}>Employees</Action>
          <Action size="sm" onPress={()=>{setSelected({...d});setCustom(false);}}>Edit</Action>
          <Action size="sm" onPress={()=>setConfirmation(d)}>{d.status==='active'?'Archive':'Activate'}</Action></div>
      </div>)}</div>}
      {selected&&<form className="tm-editor" onSubmit={e=>{e.preventDefault();
        const body={name:selected.name.trim(),description:selected.description||'',headId:selected.headId||null};
        if(custom){body.code=selected.code.trim();delete body.headId;}
        submit('/departments'+(custom?'':'/'+selected.id),custom?'POST':'PATCH',body,()=>setSelected(null));}}>
        <h3 className="tm-subtitle">{custom?'Add company department':'Edit '+selected.name}</h3>
        <div className="tm-fields"><Field label="Department name" value={selected.name} isRequired maxLength={100} onChange={name=>update({name})}/>
          {custom&&<Field label="Department code" value={selected.code} maxLength={80} onChange={code=>update({code})}/>}
          <Field label="Description" value={selected.description} maxLength={300} onChange={description=>update({description})}/>
          {!custom&&<SearchPick label="Department head" items={[...(data.owner?[data.owner]:[]),...data.employees.filter(e=>e.departmentId===selected.id&&e.status==='active')]} value={selected.headId} onChange={headId=>update({headId})}/>}
        </div><div className="tm-actions"><Action onPress={()=>setSelected(null)} isDisabled={busy}>Cancel</Action><Action primary type="submit" isLoading={busy}>Save department</Action></div>
      </form>}
    </Panel>
    <Panel heading="Department templates"><div className="tm-list">{data.templates.map(t=>{
      const installed=activeCodes.has(t.code)||data.departments.some(d=>d.templateCode===t.code);
      return <div key={t.code} className="tm-row"><div><strong>{t.name}</strong><small>{t.designations.length} predefined designations</small></div>
        {installed?<span className="tm-hint">In company directory</span>:<Action size="sm" isDisabled={busy} aria-label={'Activate '+t.name} onPress={()=>submit('/departments','POST',{templateCode:t.code})}>Activate</Action>}</div>;
    })}</div></Panel>
    <Panel heading="Branches">{data.branches.length>0&&<div className="tm-links">{data.branches.map(b=><span key={b.id} className="tm-notice">{b.name}</span>)}</div>}
      <form className="tm-editor" onSubmit={e=>{e.preventDefault();submit('/branches','POST',{name:branch.trim()},()=>setBranch(''));}}>
        <Field label="Branch name" isRequired value={branch} maxLength={100} onChange={setBranch}/><div><Action type="submit" isDisabled={!branch.trim()||busy}>Add branch</Action></div>
      </form></Panel>
    <ErrorNote message={error}/>
    {confirmation&&<Confirm action={{label:(confirmation.status==='active'?'Archive ':'Activate ')+confirmation.name,description:confirmation.status==='active'?'This department will be unavailable for new assignments.':'This department will be available for assignments.'}}
      close={()=>setConfirmation(null)} confirm={()=>write('/departments/'+confirmation.id,'PATCH',{status:confirmation.status==='active'?'archived':'active'})}/>}
  </>;
}

export function Designations({data,write}){
  const [dept,setDept]=useState(''),[edit,setEdit]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[archive,setArchive]=useState(null);
  const update=values=>setEdit(s=>({...s,...values}));
  const options=data.designations.filter(d=>!dept||d.departmentId===dept);
  const activeDepartments=data.departments.filter(d=>d.status==='active');
  const selectedRole=data.access.roles.find(r=>r.id===edit?.defaultRole);
  async function submit(e){
    e.preventDefault();if(busy)return;
    if(!edit.departmentId||!edit.name.trim()){setError('Enter a designation name and choose a department.');return;}
    setBusy(true);setError('');
    try{
      const body={name:edit.name.trim(),level:Number(edit.level),defaultRole:edit.defaultRole||null,defaultPermissions:edit.defaultPermissions||[]};
      if(!edit.id)body.departmentId=edit.departmentId;
      await write('/designations'+(edit.id?'/'+edit.id:''),edit.id?'PATCH':'POST',body);setEdit(null);
    }catch(err){setError(err.message);}finally{setBusy(false);}
  }
  const levels=['2 · Manager','3 · Supervisor','4 · Executive / Engineer / Officer','5 · Technician / Assistant'];
  const filterItems=[{id:'all',name:'All departments'},...data.departments];
  return <><Panel heading="Company designations" action={<Action primary onPress={()=>setEdit({departmentId:dept||'',name:'',level:4,defaultRole:'',defaultPermissions:[]})}>Create designation</Action>}>
    <SearchPick label="Filter by department" items={filterItems} value={dept||'all'} onChange={id=>setDept(id==='all'?'':id)}/>
    {edit&&<form className="tm-editor" onSubmit={submit}><h3 className="tm-subtitle">{edit.id?'Edit designation':'Create designation'}</h3>
      <div className="tm-fields"><SearchPick label="Department" items={activeDepartments} isRequired value={edit.departmentId} isDisabled={!!edit.id} onChange={departmentId=>update({departmentId})}/>
        <Field label="Designation name" isRequired value={edit.name} maxLength={100} onChange={name=>update({name})}/>
        <Pick label="Reporting level" items={levels.map((name,i)=>({id:String(i+2),name}))} value={String(edit.level)} onChange={level=>update({level})}/>
        <Pick label="Suggested role" items={[{id:'none',name:'No suggestion'},...data.access.roles]} value={edit.defaultRole||'none'} onChange={role=>update({defaultRole:role==='none'?'':role,defaultPermissions:[]})}/>
      </div>
      {selectedRole&&<div className="tm-checks" aria-label="Suggested permissions">{selectedRole.permissions.map(p=><Checkbox key={p} isSelected={edit.defaultPermissions?.includes(p)}
        onValueChange={on=>update({defaultPermissions:on?[...(edit.defaultPermissions||[]),p]:edit.defaultPermissions.filter(x=>x!==p)})}>{title(p)}</Checkbox>)}</div>}
      <ErrorNote message={error}/><div className="tm-actions"><Action isDisabled={busy} onPress={()=>setEdit(null)}>Cancel</Action><Action primary type="submit" isLoading={busy}>Save designation</Action></div>
    </form>}
    {options.length?<div className="tm-list">{options.map(d=><div key={d.id} className="tm-row">
      <div><strong>{d.name}</strong><small>{findName(data.departments,d.departmentId)} · Level {d.level}</small></div>
      <div className="tm-actions"><State value={d.status}/><Action size="sm" onPress={()=>{setError('');setEdit({...d});}}>Edit</Action><Action size="sm" onPress={()=>setArchive(d)}>{d.status==='active'?'Archive':'Activate'}</Action></div>
    </div>)}</div>:<Empty>No company designations match this department yet.</Empty>}
    </Panel>
    <Panel heading="Predefined designations">{data.templates.filter(t=>!dept||data.departments.some(d=>d.id===dept&&(d.code===t.code||d.templateCode===t.code))).map(t=><div key={t.code}><h3 className="tm-subtitle">{t.name}</h3><p className="tm-hint">{t.designations.map(d=>d.name).join(' · ')}</p></div>)}</Panel>
    {archive&&<Confirm action={{label:(archive.status==='active'?'Archive ':'Activate ')+archive.name,description:'Update availability for employee assignments in this company.'}} close={()=>setArchive(null)}
      confirm={()=>write('/designations/'+archive.id,'PATCH',{status:archive.status==='active'?'archived':'active'})}/>}
  </>;
}

export function OrganizationTree({data}){
  const [query,setQuery]=useState(''),[department,setDepartment]=useState(''),[branch,setBranch]=useState(''),[closed,setClosed]=useState(new Set());
  const records=data.employees.filter(e=>e.status!=='archived');
  const byId=new Map(records.map(e=>[e.id,e])),children=new Map(),included=new Set(),term=query.trim().toLowerCase();
  const filtering=Boolean(term||branch||department);
  for(const e of records){
    const parent=byId.has(e.managerId)?e.managerId:'owner';
    if(!children.has(parent))children.set(parent,[]);children.get(parent).push(e);
    if((branch&&e.branchId!==branch)||(department&&e.departmentId!==department)||(term&&![e.name,e.employeeId].some(x=>x?.toLowerCase().includes(term))))continue;
    let current=e;
    while(current&&!included.has(current.id)){included.add(current.id);current=byId.get(current.managerId);}
  }
  function toggle(id){setClosed(prior=>{const next=new Set(prior);if(next.has(id))next.delete(id);else next.add(id);return next;});}
  function renderBranch(parent){
    return <ul>{(children.get(parent)||[]).filter(e=>included.has(e.id)).map(e=>{
      const kids=(children.get(e.id)||[]).filter(child=>included.has(child.id)).length;
      const expanded=!closed.has(e.id);
      return <li key={e.id}><div className="tm-row">
        {!!kids&&<Action size="sm" isIconOnly aria-expanded={expanded} aria-label={(expanded?'Collapse ':'Expand ')+e.name} onPress={()=>toggle(e.id)}>{expanded?'−':'+'}</Action>}
        <div><Person employee={e}/><small>{findName(data.designations,e.designationId,'Employee')} · Reports to {findName(data.employees,e.managerId,data.owner?.name||'Business owner')}</small></div>
        <Action className="tm-action tm-profile-link" size="sm" onPress={()=>go('profile',e.id)}>Profile</Action>
      </div>{!!kids&&expanded&&renderBranch(e.id)}</li>;
    })}</ul>;
  }
  return <Panel heading="Reporting hierarchy"><div className="tm-filters"><Field label="Search employee" type="search" value={query} onChange={setQuery}/>
    <SearchPick label="Department" items={data.departments} value={department} onChange={setDepartment}/>
    {!!data.branches.length&&<SearchPick label="Branch" items={data.branches} value={branch} onChange={setBranch}/>}</div>
    <div className="tm-tree"><strong>{data.owner?.name||'Business owner'} · Owner</strong>
      {included.size?renderBranch('owner'):<Empty>{filtering?'No matching employees.':'Employees will appear here once added.'}</Empty>}
    </div></Panel>;
}
