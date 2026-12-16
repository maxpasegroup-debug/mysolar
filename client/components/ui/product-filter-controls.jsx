'use client';

import {Autocomplete, AutocompleteItem, Button, Checkbox, Form, Select, SelectItem} from '@heroui/react';
import {LayoutGrid, Search} from 'lucide-react';
import {useReducedMotion} from 'framer-motion';
import {useEffect, useRef, useState} from 'react';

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

function CategoryFilter({field, reduced}) {
  const [selected,setSelected] = useState(field.value);
  const [all,...options] = Array.from(field.options);
  const label = labelFor(field);
  return <>
    <Autocomplete id="sm-filter-category" label={label} labelPlacement="outside-top"
      aria-label={label} placeholder={all.textContent} selectedKey={selected||null}
      onSelectionChange={key=>setSelected(key||'')} isClearable disableAnimation={reduced}
      variant="flat" radius="md" maxListboxHeight={280} isVirtualized={false}
      startContent={<LayoutGrid size={16} aria-hidden="true"/>}
      inputProps={{autoComplete:'off',
        classNames:{base:'sm-filter-field',label:'sm-filter-label',inputWrapper:'sm-filter-trigger',input:'sm-filter-input'}}}
      popoverProps={{offset:5,disableAnimation:reduced,motionProps:dropdownMotion,classNames:{content:'sm-filter-popover'}}}>
      {options.map(option=><AutocompleteItem key={option.value} textValue={option.textContent.replace(/^↳ /,'')}
        className="sm-filter-option" classNames={{title:'sm-filter-option-label'}}>
        {option.textContent}
      </AutocompleteItem>)}
    </Autocomplete>
    <input type="hidden" name={field.name} value={selected}/>
  </>;
}

function BrandFilter({field, reduced}) {
  const input = useRef(null);
  const [value,setValue] = useState(field.value);
  const [open,setOpen] = useState(false);
  const [brands,setBrands] = useState([]);
  const [loading,setLoading] = useState(false);
  const label = labelFor(field);
  useEffect(()=>{
    if (!open) return;
    const controller = new AbortController();
    const {signal} = controller;
    const route = new URLSearchParams((window.SolarNavigation || location).hash.split('?')[1]);
    const params = new URLSearchParams();
    for (const key of ['search','kind','state','district','pin','area','service']) {
      if (route.get(key)) params.set(key,route.get(key));
    }
    // Use the live form so newly selected filters also narrow the suggestions.
    const draft = new FormData(input.current.form);
    for (const key of ['category','price','availability','sellers']) {
      if (draft.get(key)) params.set(key,draft.get(key));
    }
    if (value.trim()) params.set('brand',value.trim());
    setBrands([]);
    setLoading(true);
    const timer = setTimeout(async()=>{
      try {
        const data = await window.Account.api('/public/product-brands?'+params,'GET',undefined,{signal});
        if (!signal.aborted) setBrands(data.brands ?? []);
      } catch {
        // An optional lookup must leave the typed brand available for manual filtering.
        if (!signal.aborted) setBrands([]);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },180);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[open,value]);
  return <Autocomplete ref={input} id="sm-filter-brand" name={field.name} label={label} labelPlacement="outside-top"
    aria-label={label} inputValue={value} onInputChange={setValue} onOpenChange={setOpen}
    allowsCustomValue isClearable isLoading={open && loading} disableAnimation={reduced}
    items={brands.map(name=>({name}))} variant="flat" radius="md" isVirtualized={false}
    startContent={<Search size={16} aria-hidden="true"/>}
    inputProps={{autoComplete:'off',maxLength:field.maxLength,
      classNames:{base:'sm-filter-field',label:'sm-filter-label',inputWrapper:'sm-filter-trigger',input:'sm-filter-input'}}}
    popoverProps={{offset:5,disableAnimation:reduced,motionProps:dropdownMotion,classNames:{content:'sm-filter-popover'}}}>
    {item=><AutocompleteItem key={item.name} textValue={item.name} className="sm-filter-option"
      classNames={{title:'sm-filter-option-label'}}>{item.name}</AutocompleteItem>}
  </Autocomplete>;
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
    <CategoryFilter field={category} reduced={reduced}/>
    <BrandFilter field={brand} reduced={reduced}/>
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
