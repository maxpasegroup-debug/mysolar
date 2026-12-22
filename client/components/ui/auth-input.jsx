import {useState} from 'react';
import {Button, Input} from '@heroui/react';
import {Building2, Eye, EyeOff, LockKeyhole, Mail, MapPin, Phone, Globe, ShieldCheck, Ticket, UserRound} from 'lucide-react';
import {passwordError, passwordHint, passwordMin, passwordMax} from '../../../shared/password-policy.js';

const icons={contactPerson:UserRound,legalName:Building2,emergencyContact:Phone,whatsapp:Phone,website:Globe,address:MapPin,name:UserRound,companyName:Building2,email:Mail,referralCode:Ticket,otp:ShieldCheck,code:ShieldCheck};
const slots={
  base:'auth-field',label:'business-signin-label',inputWrapper:'business-signin-control',
  input:'business-signin-input',description:'auth-field-hint',errorMessage:'business-signin-error'
};

export function AuthInput({type='text',name,iconName=name,autoComplete,compact=false, ...props}){
  const [visible,setVisible]=useState(false);
  const password=type==='password';
  const fresh=password&&autoComplete==='new-password';
  const Icon=password?LockKeyhole:icons[iconName];
  const VisibilityIcon=visible?EyeOff:Eye;
  const rules=fresh?{
    minLength:passwordMin,maxLength:passwordMax,
    ...(name!=='confirmPassword'&&{
      description:passwordHint,
      validate:value=>passwordError(value)||true,
      errorMessage:({validationErrors,validationDetails})=>validationDetails.valueMissing?
        'Enter a password.':validationDetails.tooShort?'Use at least 6 characters.':validationErrors[0]||passwordHint
    })
  }:{};
  return <Input labelPlacement={compact?'inside':'outside-top'} className={compact?'account-input':undefined} variant="flat" radius="md"
    {...props} {...rules} classNames={slots} name={name} autoComplete={autoComplete}
    type={password&&visible?'text':type}
    startContent={!compact&&Icon&&<Icon className="auth-field-icon" size={18} strokeWidth={1.8} aria-hidden="true"/>}
    endContent={password&&<Button isIconOnly type="button" variant="light" radius="full" size="sm"
      className="auth-visibility" aria-label={visible?'Hide password':'Show password'}
      aria-pressed={visible} onPress={()=>setVisible(value=>!value)}>
      <VisibilityIcon size={18} strokeWidth={1.8} aria-hidden="true"/>
    </Button>}/>
}

export function AccountField({source}){
  return <AuthInput name={source.name} type={source.type} isRequired={source.required}
    label={source.closest('label').textContent.trim()} autoComplete={source.autocomplete}
    minLength={source.minLength>0?source.minLength:undefined} maxLength={source.maxLength}
    inputMode={source.inputMode||undefined} pattern={source.pattern||undefined}/>;
}
