'use client';

import {useEffect,useRef,useState} from 'react';
import {Avatar, Checkbox, Modal, ModalContent, ModalHeader, ModalBody, ModalFooter} from '@heroui/react';
import {Action,choices,Details,employmentTypes,ErrorNote,Field,findName,go,Panel,Pick,scopeLabels,SearchPick,teamPath,title} from './team-fields.jsx';

const steps=['Personal information','Department & designation','Reporting hierarchy','Access permissions','Review & create'];
const baseline=['workspace.read','company.read'];

function eligible(access,form,profiles=[]){
  const roles=new Set([form.role,...form.roles]);
  const ceiling=new Set(access.roles.filter(item=>roles.has(item.id)).flatMap(item=>item.permissions));
  const scope=new Set(access.permissionsByScope?.[form.scope]||access.permissions);
  const profile=form.profileId?profiles.find(item=>item.id===form.profileId):null;
  return access.permissions.filter(key=>ceiling.has(key)&&scope.has(key)&&(!form.profileId||profile?.permissions.includes(key)));
}
function defaults(employee,access) {
  const form={
    name:'', email:'', phone:'', address:'', photo:'', employmentType:'full_time',joiningDate:'',
    departmentId:'', designationId:'',branchId:'', managerId:'',teamId:'',
    scope:'records',role:access.roles.find(r=>r.id==='sales')?.id||access.roles[0]?.id||'',
    roles:[],permissions:[],profileId:null,
  };
  if(employee){
    for(const key of Object.keys(form)) if(employee[key]!=null) form[key]=employee[key];
    form.joiningDate=form.joiningDate.slice(0,10);
  } else form.permissions=baseline.filter(p=>eligible(access,form).includes(p));
  return form;
}
async function photoThumbnail(file) {
  if(!['image/png','image/webp','image/jpeg'].includes(file.type)||file.size>5*1024*1024)
    throw new Error('Choose a JPEG, PNG or WebP image up to 5 MB.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const size=Math.min(img.width,img.height),canvas=document.createElement('canvas');
    canvas.width=canvas.height=96;
    canvas.getContext('2d').drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,96,96);
    for(const quality of [.8,.65,.45,.25]){
      const result=canvas.toDataURL('image/webp',quality);
      if(result.length<10900)return result;
    }
    throw new Error('Choose a smaller image for the profile photo.');
  } finally{URL.revokeObjectURL(url);}
}
function AccessEditor({data,form,update}){
  const {access}=data, granted=new Set(form.permissions),options=eligible(access,form,data.profiles);
  const [template,setTemplate]=useState('');
  const designation=data.designations.find(d=>d.id===form.designationId);
  function restrict(changes){
    const next={...form,...changes};
    if(changes.role&&changes.role!==form.role){changes.profileId=null;next.profileId=null;}
    const candidates=eligible(access,next,data.profiles);
    update({...changes,permissions:next.permissions.filter(p=>candidates.includes(p))});
  }
  function applyTemplate(id){
    setTemplate(id);
    const item=access.templates?.find(t=>t.code===id);
    if(item)restrict({role:item.role,scope:item.scope,permissions:item.permissions,roles:form.roles.filter(r=>r!==item.role)});
  }
  return <div className="tm-editor">
    <div className="tm-actions">{designation?.defaultRole&&<Action size="sm" onPress={()=>{
      setTemplate('');
      restrict({role:designation.defaultRole,roles:form.roles.filter(r=>r!==designation.defaultRole),
        permissions:[...new Set([...baseline,...(designation.defaultPermissions||[])])]});
    }}>Use designation defaults</Action>}</div>
    <div className="tm-fields">
      {!!access.templates?.length&&<Pick label="Permission template" items={access.templates.map(t=>({id:t.code,name:t.label}))}
        value={template} onChange={applyTemplate} placeholder="Choose a starting point"/>}
      <Pick label="Primary role" items={access.roles} value={form.role} onChange={role=>restrict({role,roles:form.roles.filter(r=>r!==role)})} isRequired/>
      <SearchPick label="Custom role profile" items={(data.profiles||[]).filter(p=>p.baseRole===form.role&&(p.active||p.id===form.profileId))}
        value={form.profileId} onChange={id=>restrict({profileId:id||null})} placeholder="Optional company profile"/>
      <Pick label="Additional roles" multi items={access.roles.filter(r=>r.id!==form.role)}
        value={form.roles} onChange={roles=>restrict({roles})} placeholder="None"/>
      <Pick label="Access scope" items={access.scopes.map(id=>({id,name:scopeLabels[id]||title(id)}))}
        value={form.scope} onChange={scope=>restrict({scope})} isRequired/>
    </div>
    <div><h3 className="tm-subtitle">Granted permissions</h3><p className="tm-hint">Available actions come from the selected roles and access scope. A custom role profile further limits these grants.</p></div>
    <div className="tm-checks">{options.map(p=><Checkbox key={p} value={p} isDisabled={baseline.includes(p)} isSelected={granted.has(p)||baseline.includes(p)}
      onValueChange={selected=>update({permissions:selected?[...granted,p]:[...granted].filter(key=>key!==p)})}>
      {title(p)}
    </Checkbox>)}</div>
    {!options.length&&<p className="tm-hint">This role and scope have no available actions.</p>}
  </div>;
}
function InlineDesignation({departmentId,close,refresh,onCreate}){
  const [name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(e){
    e.preventDefault();if(busy||!name.trim())return;
    setBusy(true);setError('');
    try{
      const result=await window.Account.api(teamPath+'/designations','POST',{departmentId,name:name.trim()});
      const data=await refresh();
      const id=result.id||result.designation?.id||data.designations.find(d=>d.departmentId===departmentId&&d.name===name.trim())?.id;
      if(id)onCreate(id);close();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <Modal isOpen isDismissable={!busy} onOpenChange={open=>{if(!open&&!busy)close();}} classNames={{base:'tm-dialog'}}><ModalContent>
    <form onSubmit={submit}><ModalHeader>Create designation</ModalHeader><ModalBody>
      <Field label="Designation name" isRequired value={name} maxLength={100} onChange={setName}/><ErrorNote message={error}/>
    </ModalBody><ModalFooter><Action isDisabled={busy} onPress={close}>Cancel</Action><Action primary type="submit" isLoading={busy}>Create designation</Action></ModalFooter></form>
  </ModalContent></Modal>;
}
export function EmployeeForm({data,employee,refresh,created}) {
  const [form,setForm]=useState(()=>defaults(employee,data.access)),[step,setStep]=useState(0),
    [error,setError]=useState(''),[working,setWorking]=useState(false),[photoBusy,setPhotoBusy]=useState(false),
    [custom,setCustom]=useState(false),[replaceLegacy,setReplaceLegacy]=useState(false);
  const busy=useRef(false),photoInput=useRef(null),heading=useRef(null),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const update=values=>{setForm(f=>({...f,...values}));setError('');};
  function switchStep(index){setError('');setStep(index);requestAnimationFrame(()=>heading.current?.focus());}
  const departments=data.departments.filter(d=>d.status==='active'||d.id===form.departmentId),
    designations=data.designations.filter(d=>d.departmentId===form.departmentId&&(d.status==='active'||d.id===form.designationId)),
    managers=data.employees.filter(e=>e.id!==employee?.id&&['active','pending'].includes(e.status)&&(e.scope!=='branch'||e.branchId===form.branchId));
  const managerChoices=[{id:'owner',name:'Business owner'},...managers];
  const check=index=>{
    if(index===0){
      if(!form.name.trim()||!form.phone.trim()||!form.email.trim())return 'Enter a full name, mobile number and email address.';
      if(!/^\S+@\S+\.\S+$/.test(form.email.trim()))return 'Enter a valid email address.';
      const digits=form.phone.replace(/\D/g,'');
      if(digits.length<7||digits.length>15)return 'Enter a mobile number with 7 to 15 digits.';
    }
    if(index===1&&(!form.departmentId||!form.designationId))return 'Choose an active department and a designation in that department.';
    if(index===3&&(!employee||employee.managed||replaceLegacy)){
      if(!form.role)return 'Choose a primary role.';
      if(form.scope==='branch'&&!form.branchId)return 'Assign a branch in step 2 for branch access.';
      if(form.scope==='team'&&!form.teamId)return 'Assign a team in step 2 for team access.';
    }
    return '';
  };
  function next(){const message=check(step);if(message)return setError(message);switchStep(step+1);}
  async function save(delivery){
    if(busy.current)return;
    for(let i=0;i<4;i++){const message=check(i);if(message){setStep(i);setError(message);return;}}
    busy.current=true;setWorking(true);setError('');
    try{
      const body={...form,name:form.name.trim(),email:form.email.trim(),phone:form.phone.trim(),
        branchId:form.branchId||null,teamId:form.teamId||null,managerId:form.managerId||null,joiningDate:form.joiningDate||null};
      if(delivery)body.delivery=delivery;
      if(employee){
        body.revision=employee.revision;
        if(!employee.managed&&!replaceLegacy)for(const key of ['role','roles','scope','permissions','profileId'])delete body[key];
      }
      const result=await window.Account.api(teamPath+'/employees'+(employee?'/'+employee.id:''),employee?'PATCH':'POST',body);
      if(mounted.current)created(result,employee);
    }catch(e){if(mounted.current)setError(e.message);}
    finally{busy.current=false;if(mounted.current)setWorking(false);}
  }
  const roleName=id=>findName(data.access.roles,id,title(id));
  return <Panel heading={employee?'Edit employee':'Add employee'}>
    <ol className="tm-stepper" aria-label="Employee form steps">{steps.map((label,i)=><li key={label} aria-current={i===step?'step':undefined}>{i+1}. {label}</li>)}</ol>
    <h3 tabIndex={-1} ref={heading} className="tm-subtitle">{steps[step]}</h3>
    <form className="tm-editor" data-team-step={step+1} aria-label={steps[step]} noValidate
      onSubmit={event=>{event.preventDefault();if(step<4)next();else save();}}>
      {step===0&&<div className="tm-fields">
        <Field label="Full name" name="name" value={form.name} isRequired maxLength={100} onChange={name=>update({name})}/>
        <Field label="Mobile number" name="phone" value={form.phone} type="tel" isRequired maxLength={30} onChange={phone=>update({phone})}/>
        <Field label="Email address" name="email" type="email" isReadOnly={!!employee?.userId} value={form.email} isRequired maxLength={254} onChange={email=>update({email})}/>
        <Pick label="Employment type" items={choices(employmentTypes)} value={form.employmentType} onChange={employmentType=>update({employmentType})}/>
        <Field label="Joining date" type="date" value={form.joiningDate} onChange={joiningDate=>update({joiningDate})}/>
        <Field label="Address" value={form.address} maxLength={300} onChange={address=>update({address})}/>
        <div className="tm-photo"><Avatar name={form.name||'Employee'} src={form.photo||undefined}/><input hidden ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp"
          onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setPhotoBusy(true);try{const photo=await photoThumbnail(file);update({photo});}catch(err){setError(err.message);}finally{setPhotoBusy(false);}}}/>
          <Action isLoading={photoBusy} onPress={()=>photoInput.current?.click()}>Choose profile photo</Action>{form.photo&&<Action onPress={()=>update({photo:''})}>Remove photo</Action>}</div>
      </div>}
      {step===1&&<>
        <div className="tm-fields">
          <SearchPick label="Department" items={departments} value={form.departmentId} isRequired onChange={departmentId=>{
            if(departmentId!==form.departmentId)update({departmentId,designationId:''});
          }}/>
          <SearchPick key={form.departmentId} label="Designation" items={designations} value={form.designationId} isRequired isDisabled={!form.departmentId}
            onChange={designationId=>update({designationId})}/>
          {!!data.branches.length&&<SearchPick label="Branch" items={data.branches} value={form.branchId} onChange={branchId=>update({branchId,managerId:''})}/>}
          {!!data.teams.length&&<SearchPick label="Team" items={data.teams} value={form.teamId} onChange={teamId=>update({teamId})}/>}
        </div>
        {!departments.length&&<p className="tm-hint">Activate a department under Departments before assigning an employee.</p>}
        {form.departmentId&&<div><Action onPress={()=>setCustom(true)}>Create custom designation</Action></div>}
      </>}
      {step===2&&<div className="tm-fields"><SearchPick label="Reporting manager" items={managerChoices} value={form.managerId||'owner'} onChange={id=>update({managerId:id==='owner'?'':id})}/></div>}
      {step===3&&<>
        {employee&&!employee.managed&&<Checkbox isSelected={replaceLegacy} onValueChange={enabled=>{
          if(enabled){
            const allowed=eligible(data.access,form,data.profiles);
            update({permissions:[...new Set([...baseline,...form.permissions])].filter(p=>allowed.includes(p))});
          }
          setReplaceLegacy(enabled);
        }}>Replace existing membership permissions with reviewed grants</Checkbox>}
        {!employee||employee.managed||replaceLegacy?<AccessEditor data={data} form={form} update={update}/>:<p className="tm-hint">This employee keeps their existing membership and role profile.</p>}
      </>}
      {step===4&&<Details rows={[
        ['Full name',form.name],['Email address',form.email],['Mobile number',form.phone],['Employment type',title(form.employmentType)],
        ['Department',findName(data.departments,form.departmentId)],['Designation',findName(data.designations,form.designationId)],
        ['Branch',findName(data.branches,form.branchId)],['Team',findName(data.teams,form.teamId)],
        ['Reports to',findName(data.employees,form.managerId,'Business owner')],['Joining date',form.joiningDate],
        ['Primary role',roleName(form.role)],['Custom role profile',findName(data.profiles,form.profileId,'None')],['Additional roles',form.roles.map(roleName).join(', ')||'None'],
        ['Access scope',employee&&!employee.managed&&!replaceLegacy?'Existing membership':scopeLabels[form.scope]],['Granted permissions',employee&&!employee.managed&&!replaceLegacy?'Existing role and profile permissions':form.permissions.map(title).join(', ')||'None']
      ]}/>}
      <ErrorNote message={error}/>
      <div className="tm-actions">
        {step>0&&<Action isDisabled={working} onPress={()=>switchStep(step-1)}>Back</Action>}
        <Action onPress={()=>go(employee?'profile':'employees',employee?.id)} isDisabled={working}>Cancel</Action>
        {step<4?<Action primary type="submit" isDisabled={photoBusy}>Continue</Action>:<>
          <Action primary type="submit" isLoading={working}>{employee?'Save changes':'Create employee'}</Action>
          {!employee&&<Action isDisabled={working} onPress={()=>save('share')}>Create &amp; share invitation</Action>}
          {!employee&&data.emailAvailable&&<Action isDisabled={working} onPress={()=>save('email')}>Create &amp; send invitation</Action>}
        </>}
      </div>
    </form>
    {custom&&<InlineDesignation departmentId={form.departmentId} close={()=>setCustom(false)} refresh={refresh} onCreate={designationId=>update({designationId})}/>}
  </Panel>;
}
