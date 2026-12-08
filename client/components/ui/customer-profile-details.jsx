'use client';

import {Button, Card, CardBody, CardFooter, CardHeader, Chip, Form, Input, Select, SelectItem} from '@heroui/react';
import {ArrowRightIcon, LockFilledIcon, MailFilledIcon} from '@heroui/shared-icons';

function copy(key) {
  return <span data-customer-copy={key}>{window.CustomerLocale.text(key)}</span>;
}

export function CustomerProfileDetails({source, pressEvents}) {
  const form = source.querySelector('#account-profile');
  const language = form.elements.namedItem('language');
  const email = source.querySelector('[data-profile-email]').textContent;
  const message = form.querySelector('#account-feedback').textContent;
  const fieldProps = {labelPlacement:'outside-top', variant:'flat', radius:'md'};

  function input(name, label) {
    const field = form.elements.namedItem(name);
    return <Input {...fieldProps} label={copy(label)} name={name} type={field.type}
      defaultValue={field.value} autoComplete={field.autocomplete} maxLength={field.maxLength}
      isRequired={field.required}
      classNames={{base:'profile-edit-field', label:'profile-edit-label', inputWrapper:'profile-edit-control', input:'profile-edit-input'}}/>;
  }

  return <Card as="section" shadow="none" className="profile-editor" aria-labelledby="profile-editor-title">
    <CardHeader className="profile-editor-header">
      <h2 id="profile-editor-title">{copy('Your details')}</h2>
      <div className="profile-editor-email">
        <MailFilledIcon width={18} height={18} aria-hidden="true"/>
        <div><div className="profile-email-caption">{copy('Account email')}
          <Chip size="sm" variant="flat" className="profile-email-readonly">{copy('Read only')}</Chip>
        </div><bdi>{email}</bdi></div>
      </div>
    </CardHeader>
    <CardBody className="profile-editor-body">
      <Form id={form.id} className="account-form profile-edit-form" validationBehavior="native">
        <div className="profile-edit-grid">
          {input('name','Display name')}
          {input('phone','Phone')}
          {input('city','City or district')}
          <Select {...fieldProps} name={language.name} label={copy('Preferred language')}
            defaultSelectedKeys={[language.value]} disallowEmptySelection
            classNames={{base:'profile-edit-field', label:'profile-edit-label', trigger:'profile-edit-control', value:'profile-edit-value'}}
            popoverProps={{shouldCloseOnScroll:false, classNames:{content:'enquiry-filter-popover'}}}>
            {Array.from(language.options, option => <SelectItem key={option.value} textValue={option.textContent}>
              <span lang={option.value}>{option.textContent}</span>
            </SelectItem>)}
          </Select>
        </div>
        <div className="profile-edit-actions">
          <p id="account-feedback" className="profile-edit-feedback" role="status" aria-live="polite">{message}</p>
          <Button type="submit" {...pressEvents} radius="full" className="profile-edit-save"
            endContent={<ArrowRightIcon width={16} height={16} aria-hidden="true"/>}>{copy('Save profile')}</Button>
        </div>
      </Form>
    </CardBody>
    <CardFooter className="profile-security">
      <h3><LockFilledIcon width={15} height={15} aria-hidden="true"/>{copy('Account security')}</h3>
      <Button type="button" {...pressEvents} data-account-action="logout-all" variant="flat" radius="full"
        className="profile-signout">{copy('Sign out all sessions')}</Button>
    </CardFooter>
  </Card>;
}
