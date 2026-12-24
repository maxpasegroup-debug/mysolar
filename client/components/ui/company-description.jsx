import {useEffect,useId,useRef,useState} from 'react';
import {Button,Textarea} from '@heroui/react';
import {Undo2} from 'lucide-react';
import {UmmukulsuAvatar} from './ummukulsu-avatar.jsx';
import {areas} from './company-registration.js';

export function CompanyDescription({fields,services,pending,onChange}){
  const id=useId();
  const request=useRef(null);
  const [writing,setWriting]=useState(false);
  const [error,setError]=useState('');
  const [previous,setPrevious]=useState(null);
  const {listingDescription:value,name,businessPreset,language,district,districtOther,serviceAreas}=fields;

  // Discard late replies if the user leaves the step or changes the facts being described.
  useEffect(()=>{
    setWriting(false);
    setError('');
    return ()=>{request.current?.abort();request.current=null;};
  },[pending,services,serviceAreas,name,businessPreset,language,district,districtOther]);

  function edit(text){
    request.current?.abort();
    request.current=null;
    setWriting(false);
    setError('');
    setPrevious(null);
    onChange(text);
  }
  async function generate(){
    if(request.current||pending)return;
    const controller=new AbortController();
    request.current=controller;
    setWriting(true);
    setError('');
    try{
      const {description}=await window.Account.api('/business/sia/description','POST',{
        name,businessPreset,language,district:districtOther||district,services,areas:areas(serviceAreas),confirm:true
      },{signal:controller.signal,timeout:35000});
      if(controller.signal.aborted)return;
      setPrevious(value);
      onChange(description);
    }catch(err){
      if(!controller.signal.aborted)setError(err.message);
    }finally{
      if(request.current===controller){
        request.current=null;
        setWriting(false);
      }
    }
  }
  return <div className="cr-description">
    <div className="cr-description-heading">
      <label className="business-signin-label" htmlFor={id}>Company description <span aria-hidden="true">*</span></label>
      <Button type="button" className="cr-generate" size="sm" radius="full" variant="flat" disableRipple
        aria-label="Generate company description with Ummukulsu" aria-describedby={id+'-hint'}
        isLoading={writing} isDisabled={writing||pending} onPress={generate}
        startContent={!writing&&<UmmukulsuAvatar size={22}/>}>
        {writing?'Writing…':'Generate with Ummukulsu'}
      </Button>
    </div>
    <Textarea id={id} aria-label="Company description" name="listingDescription" value={value} isRequired
      validationBehavior="aria" aria-describedby={id+'-hint'}
      minRows={3} maxRows={20} maxLength={500} onValueChange={edit}
      classNames={{inputWrapper:'business-signin-control',input:'resize-none'}}/>
    <div className="cr-description-footer">
      <span id={id+'-hint'} role="status">
        {writing?'Ummukulsu is writing your description…':previous!==null?'Review and edit this draft before continuing.':
          'The draft uses your business name, type, district, services and service areas.'}
      </span>
      {previous!==null&&!writing&&<Button type="button" size="sm" variant="light" radius="full"
        startContent={<Undo2 size={14} aria-hidden="true"/>} onPress={()=>edit(previous)}>Undo</Button>}
      <span>{value.length}/500</span>
    </div>
    {error&&<p role="alert" className="signup-error">{error}</p>}
  </div>;
}
