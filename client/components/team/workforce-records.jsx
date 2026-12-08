'use client';

import { useEffect, useRef, useState } from 'react';
import { Accordion, AccordionItem } from '@heroui/react';
import { LoadingSkeleton } from '../ui/loading-skeleton.jsx';
import { Action, Confirm, Details, Empty, ErrorNote, Field, Panel, Pick, SearchPick, State, day, teamPath, title } from './team-fields.jsx';

const attendanceStatuses = ['present','half_day','absent','leave'].map(id=>({id,name:title(id)}));
const lineTypes = [{id:'earning',name:'Earning'},{id:'deduction',name:'Deduction'}];
const money = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const amount = paise => money.format(Number(paise)/100);

function today() {
  const now = new Date();
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}

function useRead(path,refresh,context) {
  const [result,setResult] = useState(null);
  const key = [context,path,refresh].join('|');
  useEffect(()=>{
    if (!path) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && accountKey()===context;
    window.Account.api(path,'GET',undefined,{signal:controller.signal}).then(data=>{
      if (current()) setResult({key,data});
    }).catch(error=>{
      if (current()) setResult({key,error:error.message});
    });
    return ()=>controller.abort();
  },[path,key,context]);
  return result?.key===key ? result : {};
}

function accountKey() {
  return [window.Account?.activeCompany?.id,window.Account?.user?.id].join('/');
}

function AttendanceForm({date,onDate,month,record,write,working}) {
  const [status,setStatus] = useState(record?.status||'present');
  const [minutes,setMinutes] = useState(String(record?.minutes??''));
  const [note,setNote] = useState(record?.note||'');
  const noHours = ['absent','leave'].includes(status);
  return <Panel heading={record?'Correct attendance':'Record attendance'}>
    <form onSubmit={event=>{
      event.preventDefault();
      write('/attendance',{date,status,minutes:noHours?0:Number(minutes),note,revision:record?.revision||0},'Attendance saved.');
    }}>
      <div className="tm-fields">
        <Field type="date" label="Work date" value={date} onChange={onDate} min={month+'-01'}
          max={month+'-'+new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate()} isRequired/>
        <Pick label="Attendance status" value={status} onChange={setStatus} items={attendanceStatuses} isRequired/>
        <Field type="number" label="Minutes worked" value={noHours?'0':minutes} onChange={setMinutes}
          min={0} max={1440} step={1} isRequired={!noHours} isDisabled={noHours}/>
        <Field label="Note (optional)" value={note} onChange={setNote} maxLength={500}/>
      </div>
      <div className="tm-actions"><Action primary type="submit" isLoading={working}
        isDisabled={!date||!status||(!noHours&&!minutes.trim())}>{record?'Save correction':'Save attendance'}</Action></div>
    </form>
  </Panel>;
}

function Attendance({result,month,write,working}) {
  const localDay=today();
  const [date,setDate] = useState(localDay.startsWith(month)?localDay:month+'-01');
  const selected=result.records.find(record=>record.date===date);
  return <>
    {result.employee.canManage&&<AttendanceForm key={date+'-'+(selected?.revision||0)} date={date} month={month}
      onDate={setDate} record={selected} write={write} working={working}/>}
    <Panel heading="Attendance register">
      {result.records.length?<div className="tm-list">{result.records.map(record=><div className="tm-row" key={record.id}>
        <div><strong>{day(record.date)}</strong><p>{record.minutes} min worked{record.note?' · '+record.note:''}</p></div>
        <div className="tm-actions"><State value={record.status}/>{result.employee.canManage&&
          <Action onPress={()=>setDate(record.date)} size="sm">Edit {day(record.date)}</Action>}</div>
      </div>)}</div>:<Empty>No attendance recorded for this month.</Empty>}
    </Panel>
    {result.history.length>0&&<History records={result.history} attendance/>}
  </>;
}

function History({records,attendance=false}) {
  return <Panel heading="Revision history">
    <p className="tm-hint">Most recent {records.length===1?'entry':records.length+' entries'} this month.</p>
    <Accordion variant="light">{records.map(record=><AccordionItem key={record.id+'-'+record.revision}
      title={(attendance?day(record.date):title(record.status))+' · Revision '+record.revision}
      subtitle={new Date(record.recordedAt).toLocaleString()+' · '+record.recordedBy}>
      {attendance?<Details rows={[['Attendance',title(record.status)],['Minutes worked',String(record.minutes)],['Note',record.note]]}/>:
        <PaySummary statement={record}/>}
    </AccordionItem>)}</Accordion>
  </Panel>;
}

function PaySummary({statement}) {
  return <>
    <div className="tm-list">{statement.items.map((line,i)=><div className="tm-row" key={i}>
      <span>{line.label} <small>{title(line.kind)}</small></span><strong>{amount(line.amountPaise)}</strong>
    </div>)}</div>
    <Details rows={[['Total earnings',amount(statement.earningsPaise)],['Total deductions',amount(statement.deductionsPaise)],
      ['Net pay',amount(statement.netPaise)],...(statement.note?[['Note',statement.note]]:[])]}/>
  </>;
}

function PayForm({statement,month,write,working,cancel}) {
  const initial=statement?.items.map((item,i)=>({key:i,kind:item.kind,label:item.label,amount:(Number(item.amountPaise)/100).toFixed(2)}));
  const [lines,setLines]=useState(initial||[{key:0,kind:'earning',label:'',amount:''}]);
  const serial=useRef(lines.length);
  const [note,setNote]=useState(statement?.note||'');
  function edit(key,patch){setLines(old=>old.map(item=>item.key===key?{...item,...patch}:item));}
  return <Panel heading={statement?'Edit payroll draft':'Prepare payroll draft'}>
    <form onSubmit={event=>{
      event.preventDefault();
      write('/payroll',{month,items:lines.map(({kind,label,amount})=>({kind,label,amount})),note,revision:statement?.revision||0},'Payroll draft saved.');
    }}>
      {lines.map((line,i)=><div className="tm-fields" key={line.key}>
        <Pick label={'Item '+(i+1)+' type'} value={line.kind} onChange={kind=>edit(line.key,{kind})} items={lineTypes} isRequired/>
        <Field label={'Item '+(i+1)+' description'} value={line.label} onChange={label=>edit(line.key,{label})} maxLength={100} isRequired/>
        <Field label={'Item '+(i+1)+' amount (INR)'} value={line.amount} onChange={amount=>edit(line.key,{amount})}
          type="number" min="0.01" max="1000000000" step="0.01" isRequired/>
        {lines.length>1&&<Action onPress={()=>setLines(old=>old.filter(item=>item.key!==line.key))}>Remove item {i+1}</Action>}
      </div>)}
      <div className="tm-actions"><Action size="sm" isDisabled={lines.length>=40} onPress={()=>{
        const key=serial.current++;
        setLines(old=>[...old,{key,kind:'earning',label:'',amount:''}]);
      }}>Add line item</Action></div>
      <Field label="Statement note (optional)" value={note} onChange={setNote} maxLength={500}/>
      <div className="tm-actions">{statement&&<Action onPress={cancel} isDisabled={working}>Cancel</Action>}
        <Action type="submit" primary isLoading={working} isDisabled={lines.some(line=>!line.label.trim()||!line.amount.trim())}>Save draft</Action></div>
    </form>
  </Panel>;
}

function Payroll({result,month,write,working}) {
  const {statement,employee,canFinalize}=result;
  const [editing,setEditing]=useState(false),[confirming,setConfirming]=useState(false);
  return <>
    {statement?<Panel heading="Payroll statement" action={<State value={statement.status}/>}>
      <PaySummary statement={statement}/>
      {employee.canManage&&statement.status==='draft'&&!editing&&<div className="tm-actions">
        <Action onPress={()=>setEditing(true)}>Edit draft</Action>
        {canFinalize&&<Action primary onPress={()=>setConfirming(true)}>Finalize statement</Action>}
      </div>}
    </Panel>:!employee.canManage&&<Panel heading="Payroll statement"><Empty>No finalized statement for this month.</Empty></Panel>}
    {employee.canManage&&(!statement||editing)&&<PayForm key={statement?.revision||0} statement={statement} month={month}
      working={working} write={write} cancel={()=>setEditing(false)}/>}
    {result.history.length>0&&employee.canManage&&<History records={result.history}/>}
    {confirming&&<Confirm action={{label:'Finalize payroll statement?',description:'This locks the amounts and publishes the statement to '+employee.name+'. No payment will be sent.'}}
      close={()=>setConfirming(false)} confirm={()=>write('/payroll/'+statement.id+'/finalize',{revision:statement.revision},'Payroll statement finalized.',true)}/>}
  </>;
}

function Records({view,employeeId,context}) {
  const [selected,setSelected]=useState(''),[month,setMonth]=useState(today().slice(0,7));
  const [refresh,setRefresh]=useState(0),[message,setMessage]=useState(''),[error,setError]=useState('');
  const busy=useRef(false), [working,setWorking]=useState(false);
  const picker=useRead(employeeId?null:teamPath+'/'+view+'/people',refresh,context);
  const people=picker.data?.people||[];
  const personId=employeeId||(people.some(p=>p.id===selected)?selected:people[0]?.id);
  const path=personId&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)?
    teamPath+'/'+view+'?'+new URLSearchParams({month,employeeId:personId}):null;
  const details=useRead(path,refresh,context);
  function switchFilter(fn,value){setMessage('');setError('');fn(value);}
  async function write(suffix,body,success,isFinal=false){
    if(busy.current)return;
    if(accountKey()!==context)throw new Error('Your workspace changed. Reopen this record.');
    busy.current=true;setWorking(true);setMessage('');setError('');
    try{
      await window.Account.api(teamPath+suffix,'POST',isFinal?body:{...body,employeeId:personId});
      if(accountKey()===context){setMessage(success);setRefresh(n=>n+1);}
    }catch(e){setError(e.message);if(isFinal)throw e;}
    finally{busy.current=false;setWorking(false);}
  }
  const failure=picker.error||details.error;
  return <>
    <Panel heading={view==='attendance'?'Attendance':'Payroll'}>
      <div className="tm-fields">
        {!employeeId&&people.length>1&&<SearchPick label="Employee" value={personId} items={people}
          isDisabled={working} onChange={id=>switchFilter(setSelected,id)}/>}
        {details.data&&(employeeId||people.length<=1)&&<p><strong>{details.data.employee.name}</strong></p>}
        <Field label="Month" type="month" value={month} isDisabled={working} onChange={value=>switchFilter(setMonth,value)}/>
      </div>
      {message&&<p role="status">{message}</p>}
      <ErrorNote message={error||failure}/>
      {(error||failure)&&<div><Action onPress={()=>{setRefresh(n=>n+1);setError('');}}>Refresh records</Action></div>}
    </Panel>
    {!employeeId&&picker.data&&!people.length&&<Empty>No employees available in your workspace.</Empty>}
    {!failure&&((!employeeId&&!picker.data)||(path&&!details.data))&&<LoadingSkeleton kind="panel" label={'Loading '+view}/>}
    {details.data&&(view==='attendance'?
      <Attendance key={path} result={details.data} month={month} write={write} working={working}/>:
      <Payroll key={path} result={details.data} month={month} write={write} working={working}/>)}
  </>;
}

export function WorkforceRecords({view,employeeId}) {
  const context=typeof window==='undefined'?'':accountKey();
  return <Records key={[context,view,employeeId].join('|')} context={context} view={view} employeeId={employeeId}/>;
}
