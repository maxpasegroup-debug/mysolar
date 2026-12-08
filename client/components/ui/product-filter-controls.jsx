'use client';

import {Button, Checkbox, Form, Input, Select, SelectItem} from '@heroui/react';
import {SearchIcon} from '@heroui/shared-icons';
import {useReducedMotion} from 'framer-motion';

const dropdownMotion = {
  variants: {
    initial: {opacity:0, scale:0.98},
    enter: {opacity:1, scale:1, transition:{duration:0.18, ease:[0.22, 0.75, 0.25, 1]}},
    exit: {opacity:0, scale:0.98, transition:{duration:0.13, ease:'easeIn'}}
  }
};

function labelFor(field) {
  const label = field.closest('label');
  return Array.from(label.childNodes)
    .filter(node => node.nodeType === Node.TEXT_NODE)
    .map(node => node.textContent).join('').trim();
}

function FilterSelect({field, reduced}) {
  const options = Array.from(field.options);
  const label = labelFor(field);
  return <Select id={'sm-filter-'+field.name} name={field.name} label={label} labelPlacement="outside-top" aria-label={label}
    placeholder={options[0].textContent} defaultSelectedKeys={[field.value]} disallowEmptySelection
    radius="md" variant="flat" maxListboxHeight={280} isVirtualized={false} disableAnimation={reduced}
    classNames={{base:'sm-filter-field', label:'sm-filter-label', trigger:'sm-filter-trigger', value:'sm-filter-value'}}
    listboxProps={{'aria-label':label}}
    popoverProps={{offset:5, disableAnimation:reduced, motionProps:dropdownMotion, classNames:{content:'sm-filter-popover'}}}>
    {options.map(option => <SelectItem key={option.value} className="sm-filter-option"
      classNames={{title:'sm-filter-option-label'}} textValue={option.textContent}>
      {option.textContent}
    </SelectItem>)}
  </Select>;
}

export function ProductFilterControls({form}) {
  const reduced = Boolean(useReducedMotion());
  const {category, brand, price, availability, sellers} = form.elements;
  const apply = form.querySelector('[type="submit"]').textContent.trim();
  const clear = form.querySelector('a');
  const clearHref = clear.getAttribute('href');
  function clearCurrentDraft(event) {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    // The route is already clear when only the draft has changed. Reopen it to reset the controls.
    if ((window.SolarNavigation || window.location).hash === clearHref) {
      event.preventDefault();
      window.Account.navigate(clearHref.slice(1));
    }
  }
  return <Form id={form.id} className="sm-filter-form" validationBehavior="native">
    <FilterSelect field={category} reduced={reduced}/>
    <Input id="sm-filter-brand" name={brand.name} label={labelFor(brand)} labelPlacement="outside-top"
      type="text" defaultValue={brand.value} maxLength={brand.maxLength} variant="flat" radius="md"
      startContent={<SearchIcon width={16} height={16} aria-hidden="true"/>}
      classNames={{base:'sm-filter-field', label:'sm-filter-label', inputWrapper:'sm-filter-trigger', input:'sm-filter-input'}}/>
    <FilterSelect field={price} reduced={reduced}/>
    <FilterSelect field={availability} reduced={reduced}/>
    <div className="sm-filter-bottom">
      <Checkbox name={sellers.name} value={sellers.value} defaultSelected={sellers.checked}
        className="sm-filter-check" size="sm" radius="sm">{labelFor(sellers)}</Checkbox>
      <div className="sm-filter-actions">
        <Button type="submit" radius="full" variant="solid" className="sm-filter-apply"
          startContent={<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none"
            stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 5h18l-7 8v5l-4 2v-7Z"/></svg>}>
          {apply}
        </Button>
        <Button as="a" href={clearHref} role="link" radius="full" variant="flat" className="sm-filter-clear"
          onPress={event=>event.continuePropagation()} onClick={clearCurrentDraft}>{clear.textContent.trim()}</Button>
      </div>
    </div>
  </Form>;
}
