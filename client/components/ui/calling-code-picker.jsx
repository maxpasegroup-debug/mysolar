'use client';

import {useMemo, useRef, useState} from 'react';
import {Button, Input, Listbox, ListboxItem, Popover, PopoverContent, PopoverTrigger} from '@heroui/react';
import {callingCountries} from '../../lib/calling-countries.js';

const codePattern = /^\+[1-9]\d{0,2}$/;

function manualCode(code) {
  return {key: code, code, name: 'International calling code', flag: '🌐'};
}

function searchText(value) {
  return value.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase().trim();
}

export function CallingCodePicker({defaultValue = '+91', name = 'countryCode'}) {
  const locale = globalThis.document?.documentElement.lang || 'en';
  const countries = useMemo(() => callingCountries(locale), [locale]);
  const [selected, setSelected] = useState(() => {
    const code = codePattern.test(defaultValue) ? defaultValue : '+91';
    return countries.find(country => country.code === code && country.primary) || manualCode(code);
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const trigger = useRef(null);
  const list = useRef(null);
  const advanceToMobile = useRef(false);
  const needle = searchText(query);
  const numeric = /^\+?\d+$/.test(needle);
  const dial = numeric ? '+' + needle.replace(/^\+/, '') : '';
  const matches = useMemo(() => {
    const items = countries.filter(country => numeric
      ? country.code.startsWith(dial)
      : searchText(country.name).includes(needle) || country.key.toLowerCase() === needle);
    const regionMatch = items.findIndex(country => country.key.toLowerCase() === needle);
    if (regionMatch > 0) items.unshift(...items.splice(regionMatch, 1));
    // Accounts created through manual code entry can also have a non-geographic code.
    if (codePattern.test(dial) && !items.some(item => item.code === dial)) items.push(manualCode(dial));
    else if (!needle && selected.key === selected.code) items.unshift(selected);
    return items;
  }, [countries, dial, needle, numeric, selected]);

  function changeOpen(next) {
    if (next) setQuery('');
    setOpen(next);
  }

  function choose(key) {
    const item = matches.find(country => country.key === key);
    if (!item) return;
    setSelected(item);
    advanceToMobile.current = true;
    changeOpen(false);
  }

  function restoreFocus() {
    // HeroUI restores focus to its trigger when the popover finishes closing.
    if (!advanceToMobile.current) return;
    advanceToMobile.current = false;
    queueMicrotask(() => trigger.current?.form?.elements.mobile?.focus({preventScroll: true}));
  }

  function searchKeys(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.current?.querySelector('[role="option"]')?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (matches.length === 1) choose(matches[0].key);
      else list.current?.querySelector('[role="option"]')?.focus();
    }
  }

  return <span className="calling-code-picker">
    <input type="hidden" name={name} value={selected.code} readOnly/>
    <Popover isOpen={open} onOpenChange={changeOpen} placement="bottom-start" offset={6}
      shouldCloseOnScroll={false}
      motionProps={{variants: {
        enter: {opacity: 1, transition: {duration: 0.12}},
        exit: {opacity: 0, transition: {duration: 0.08}}
      }}}
      portalContainer={trigger.current?.closest('dialog') ?? undefined}
      classNames={{base: 'calling-code-popover', content: 'calling-code-content'}}>
      <PopoverTrigger>
        <Button ref={trigger} type="button" radius="md" variant="flat" className="calling-code-trigger" onFocus={restoreFocus}
          aria-label={'Country calling code, ' + selected.name + ' ' + selected.code}>
          <span className="calling-code-flag" aria-hidden="true">{selected.flag}</span>
          <bdi className="calling-code-value">{selected.code}</bdi>
          <svg className="calling-code-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Choose a calling code" onKeyDownCapture={event => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        changeOpen(false);
        trigger.current?.focus();
      }}>
        <Input type="search" aria-label="Search countries or calling codes" placeholder="Search country or code"
          autoFocus={!globalThis.matchMedia?.('(pointer: coarse)').matches} autoComplete="off"
          value={query} onValueChange={setQuery} onKeyDown={searchKeys}
          variant="flat" radius="sm" classNames={{
            base: 'calling-code-search', inputWrapper: 'calling-code-search-wrap', input: 'calling-code-search-input'
          }}/>
        <Listbox ref={list} aria-label="Countries and calling codes" items={matches} selectionMode="single"
          selectedKeys={[selected.key]} onSelectionChange={keys => choose([...keys][0] || selected.key)}
          emptyContent="No countries found"
          className="calling-code-list">
          {item => <ListboxItem key={item.key} textValue={item.name + ' ' + item.code}
            aria-label={item.name + ' ' + item.code} className="calling-code-option"
            startContent={<span className="calling-code-flag" aria-hidden="true">{item.flag}</span>}
            endContent={<bdi className="calling-code-option-value">{item.code}</bdi>}>
            <span className="calling-code-option-name">{item.name}</span>
          </ListboxItem>}
        </Listbox>
      </PopoverContent>
    </Popover>
  </span>;
}
