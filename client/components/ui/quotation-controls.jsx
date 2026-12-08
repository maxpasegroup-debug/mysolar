'use client';

import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Button, Input, Select, SelectItem, Textarea} from '@heroui/react';
import {animate} from 'framer-motion';

export function animateQuoteResultView(panel) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  animate(panel,{opacity:[0.55,1],y:[4,0]},{duration:0.18,ease:[0.22,0.75,0.25,1]});
}

const inputClasses = {base:'quote-field-control', inputWrapper:'quote-input-box', input:'quote-input-value'};
const emptyOption = '__empty';

// The product picker fills the request, service and project fields together before
// it notifies the form. Read back the native value so the visible control follows it.
function useProductValue(ref, name, initial) {
  const [value,setValue] = useState(initial);
  useEffect(() => {
    if (!['requestedItem','service','projectType'].includes(name)) return;
    const form = ref.current?.closest('form');
    function sync(event) {
      if (event.target.name === 'productId') setValue(form.elements.namedItem(name).value);
    }
    form?.addEventListener('input',sync);
    return () => form?.removeEventListener('input',sync);
  },[ref,name]);
  return [value,setValue];
}

export function QuoteTextField({node, attributes, label}) {
  const ref = useRef(null);
  const [value,onValueChange] = useProductValue(ref,node.name,node.value);
  const {required, disabled, value:initial, ...props} = attributes;
  const Field = node.localName === 'textarea' ? Textarea : Input;
  return <Field {...props} ref={ref} aria-label={label} value={value} onValueChange={onValueChange}
    isRequired={required} isDisabled={disabled} validationBehavior="native" variant="flat"
    classNames={inputClasses}/>;
}

export function QuoteSelectField({node,label}) {
  const ref = useRef(null);
  const [value,setValue] = useProductValue(ref,node.name,node.value);
  const options = Array.from(node.options);
  const blank = options.find(option => !option.value);
  function choose(keys) {
    const key = Array.from(keys)[0];
    const next = key && key !== emptyOption ? String(key) : '';
    const field = ref.current?.closest('form')?.elements.namedItem(node.name);
    setValue(next);
    if (field && field.value !== next) {
      field.value = next;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }
  return <Select ref={ref} name={node.name} label={label} labelPlacement="outside" placeholder={blank?.textContent}
    aria-label={label} selectedKeys={value ? [value] : []} onSelectionChange={choose} disallowEmptySelection
    classNames={{base:'quote-field-control',label:'quote-select-label',trigger:'quote-select-trigger',value:'quote-select-value'}}
    popoverProps={{classNames:{content:'cd-vendor-popover'}}}>
    {options.map(option => <SelectItem key={option.value || emptyOption} textValue={option.textContent}>{option.textContent}</SelectItem>)}
  </Select>;
}

export function QuoteSendButton({attributes,pressEvents,children}) {
  const ref = useRef(null);
  const {disabled,className,...props} = attributes;
  const [isDisabled,setDisabled] = useState(Boolean(disabled));
  useLayoutEffect(() => {
    const button = ref.current;
    // Recipient selection and eligibility checks set the form submitter's disabled property.
    const observer = new MutationObserver(() => setDisabled(button.disabled));
    observer.observe(button,{attributes:true,attributeFilter:['disabled']});
    return () => observer.disconnect();
  },[]);
  return <Button {...props} {...pressEvents} ref={ref} type="submit" radius="md" disableRipple
    className={className + ' solar-button'} isDisabled={isDisabled}>{children}</Button>;
}
