'use client';

import {DatePicker, Input, Select, SelectItem} from '@heroui/react';
import {SearchIcon} from '@heroui/shared-icons';
import {parseDate} from '@internationalized/date';
import {I18nProvider, useLocale} from '@react-aria/i18n';

export function EnquiryFilterField({field, label, customerInbox = false}) {
  const {locale} = useLocale();
  const props = {name:field.name, label, labelPlacement:'outside-top', variant:'flat', radius:'md'};
  if (field.localName === 'select') {
    const options = Array.from(field.options);
    return <Select {...props} defaultSelectedKeys={[field.value]} disallowEmptySelection
      placeholder={options[0].textContent} popoverProps={{classNames:{content:'enquiry-filter-popover'}}}>
      {options.map(option => <SelectItem key={option.value} textValue={option.textContent}>
        {option.textContent}
      </SelectItem>)}
    </Select>;
  }
  if (field.type === 'date') {
    // Native inputs validate calendar dates but also accept years beyond the API's four digits.
    const initialDay = field.value.length === 10 ? parseDate(field.value) : null;
    return <I18nProvider locale={locale === 'en' ? 'en-IN' : locale}>
      <DatePicker {...props} granularity="day" defaultValue={initialDay}
        classNames={{popoverContent:'enquiry-filter-calendar'}}/>
    </I18nProvider>;
  }
  return <Input {...props} type={field.type} defaultValue={field.value}
    startContent={customerInbox && field.name==='search' ? <SearchIcon width={17} height={17} aria-hidden="true"/> : undefined}/>;
}
