'use client';

import {Autocomplete, AutocompleteItem} from '@heroui/react';
import {useLayoutEffect, useRef, useState} from 'react';

function LocationField({name, label, options, value, disabled = false, onSelect}) {
  const [query, setQuery] = useState(value);
  const t = window.CustomerLocale.text;

  function search(text) {
    setQuery(text);
    if (value && text !== value) onSelect('');
  }

  function select(key) {
    const next = key ?? '';
    setQuery(next);
    onSelect(next);
  }

  return <div data-quote-location-field={name}>
    <input type="hidden" name={name} value={value} disabled={disabled}/>
    <Autocomplete label={t(label)} labelPlacement="outside-top" variant="flat" radius="md"
      isRequired isDisabled={disabled} validationBehavior="native"
      validate={({inputValue, selectedKey}) => inputValue && !selectedKey ? t('Choose a location from the dropdown.') : true}
      placeholder={t(disabled ? 'Choose state first' : 'Search')} isClearable
      selectedKey={value || null} inputValue={query} onInputChange={search} onSelectionChange={select}
      inputProps={{autoComplete:'off', autoCapitalize:'none', spellCheck:false, inputMode:'search',
        classNames:{base:'quote-field-control', label:'quote-select-label', inputWrapper:'quote-input-box', input:'quote-input-value'}}}
      popoverProps={{classNames:{content:'cd-vendor-popover quote-location-popover'}}}>
      {options.map(option => <AutocompleteItem key={option} textValue={option}>{option}</AutocompleteItem>)}
    </Autocomplete>
  </div>;
}

export function QuoteLocationFields({initialState, initialDistrict}) {
  const [state, setState] = useState(initialState);
  const [district, setDistrict] = useState(initialDistrict);
  const host = useRef(null);
  const previous = useRef({state, district});
  const geography = window.IndiaGeography;

  useLayoutEffect(() => {
    const changed = previous.current.state !== state ? 'state' : previous.current.district !== district ? 'district' : null;
    previous.current = {state, district};
    // The existing recipient review reads both committed values from the form.
    if (changed) host.current.closest('form').elements.namedItem(changed).dispatchEvent(new Event('input', {bubbles:true}));
  }, [state, district]);

  function chooseState(next) {
    if (next === state) return;
    setState(next);
    setDistrict('');
  }

  return <div ref={host} data-enquiry-location="">
    <LocationField name="state" label="State / Union territory" options={Object.keys(geography)}
      value={state} onSelect={chooseState}/>
    <LocationField key={state} name="district" label="District" options={geography[state] || []}
      value={district} disabled={!state} onSelect={setDistrict}/>
  </div>;
}
