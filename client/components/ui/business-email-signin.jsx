import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Button, Form, Input, Select, SelectItem} from '@heroui/react';
import {ArrowRightIcon} from '@heroui/shared-icons';

const fieldProps = {labelPlacement: 'outside-top', variant: 'flat', radius: 'md'};
const inputSlots = {
  label: 'business-signin-label', inputWrapper: 'business-signin-control',
  input: 'business-signin-input', errorMessage: 'business-signin-error'
};

export function BusinessEmailSignIn({source, pressEvents}) {
  const {email, password, accountType} = source.elements;
  const fields = useRef(null);
  const [accountTypeOpen, setAccountTypeOpen] = useState(false);
  const [verify, setVerify] = useState(false);
  const code = useRef(null);
  const passwordInput = useRef(null);
  const returning = useRef(false);
  const feedback = useRef(null);

  useEffect(() => {
    const form = fields.current.closest('form');
    const showVerification = () => setVerify(true);
    form.addEventListener('business-login-verification', showVerification);
    return () => form.removeEventListener('business-login-verification', showVerification);
  }, []);

  useLayoutEffect(() => {
    if (verify) code.current.focus();
    else if (returning.current) {
      returning.current = false;
      passwordInput.current.focus();
    }
  }, [verify]);

  function backToSignIn() {
    const input = passwordInput.current;
    input.setRangeText('', 0, input.value.length, 'start');
    input.dispatchEvent(new Event('input', {bubbles:true}));
    feedback.current.textContent = '';
    returning.current = true;
    setVerify(false);
  }

  return <Form id={source.id} className="account-form business-signin-form"
    data-business-email-form="" validationBehavior="native">
    <div ref={fields} className="business-signin-credentials" hidden={verify}>
      <Input {...fieldProps} type="email" name={email.name} label={email.closest('label').textContent.trim()}
        autoComplete={email.autocomplete} maxLength={email.maxLength} isRequired={email.required}
        classNames={inputSlots} errorMessage={({validationDetails}) =>
          validationDetails.valueMissing ? 'Enter your email address.' : 'Enter a valid email address.'}/>
      <Input {...fieldProps} ref={passwordInput} type="password" name={password.name}
        label={password.closest('label').textContent.trim()} autoComplete={password.autocomplete}
        minLength={password.minLength} maxLength={password.maxLength} isRequired={password.required}
        classNames={inputSlots} errorMessage={({validationDetails}) =>
          validationDetails.valueMissing ? 'Enter your password.' : `Use at least ${password.minLength} characters.`}/>
      <Select {...fieldProps} name={accountType.name} label="Account type"
        defaultSelectedKeys={[accountType.value]} disallowEmptySelection isOpen={accountTypeOpen} onOpenChange={setAccountTypeOpen}
        classNames={{label:'business-signin-label',trigger:'business-signin-control',value:'business-signin-value'}}
        popoverProps={{portalContainer:fields.current?.closest('dialog') ?? undefined, shouldCloseOnScroll:false, classNames:{content:'business-signin-options'}}}>
        {Array.from(accountType.options, option =>
          <SelectItem key={option.value} textValue={option.textContent}>{option.textContent}</SelectItem>
        )}
      </Select>
    </div>
    {verify && <div className="business-signin-verification" data-login-verification="">
      <Input {...fieldProps} ref={code} name="code" label="Authenticator or recovery code" autoComplete="one-time-code"
        isRequired maxLength={32} classNames={inputSlots} errorMessage="Enter your authenticator or recovery code."/>
      <Button type="button" size="sm" variant="light" className="business-signin-back" onPress={backToSignIn}>
        Back to sign in
      </Button>
    </div>}
    <p ref={feedback} id="account-feedback" className="account-feedback" role="status" aria-live="polite">
      {source.querySelector('#account-feedback').textContent}
    </p>
    <Button type="submit" {...pressEvents} radius="md" className="business-signin-submit"
      endContent={<ArrowRightIcon aria-hidden="true" width={17} height={17}/>}>
      {verify ? 'Verify and sign in' : source.querySelector('[type=submit]').textContent.trim()}
    </Button>
  </Form>;
}
