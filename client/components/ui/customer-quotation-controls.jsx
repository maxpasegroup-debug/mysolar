'use client';

import {Button, Card, Input, Select, SelectItem, Skeleton} from '@heroui/react';
import {SearchIcon} from '@heroui/shared-icons';
import {useState} from 'react';

export function CustomerQuotationFilters({source}) {
  const searchField = source.elements.namedItem('search');
  const statusField = source.elements.namedItem('status');
  const clearLink = source.querySelector('[data-clear-quotation-filters]');
  const options = Array.from(statusField.options);
  const [search, setSearch] = useState(searchField.value);
  const [status, setStatus] = useState(statusField.value);

  function clearFilters() {
    setSearch('');
    setStatus('');
    if (source.dataset.filtersActive === 'false') return;
    const href = clearLink?.getAttribute('href') || '/customer/quotations';
    window.Account.navigate(href.replace(/^#/, ''));
  }

  return <>
    <div className="quotation-filter-toolbar" data-enquiry-filters="">
      <Input name={searchField.name} type="search" label={searchField.closest('label').firstChild.textContent.trim()}
        labelPlacement="outside-top" placeholder={searchField.placeholder} maxLength={searchField.maxLength}
        value={search} onValueChange={setSearch} variant="flat" radius="md"
        startContent={<SearchIcon width={18} height={18} aria-hidden="true"/>}/>
      <Select name={statusField.name} label={statusField.closest('label').firstChild.textContent.trim()}
        labelPlacement="outside-top" selectedKeys={[status]} disallowEmptySelection
        onSelectionChange={keys => setStatus(Array.from(keys)[0] || '')}
        variant="flat" radius="md" popoverProps={{classNames:{content:'enquiry-filter-popover'}}}>
        {options.map(option => <SelectItem key={option.value} textValue={option.textContent}>
          {option.textContent}
        </SelectItem>)}
      </Select>
      <div className="quotation-filter-actions">
        <Button className="quotation-filter-apply" type="submit" radius="full">
          {source.querySelector('[type=submit]').textContent.trim()}
        </Button>
        <Button className="quotation-filter-clear" type="button" variant="light" radius="full"
          isDisabled={!(search || status || source.dataset.filtersActive === 'true')} onPress={clearFilters}>
          {clearLink?.textContent.trim() || window.CustomerLocale.text('Clear filters')}
        </Button>
      </div>
    </div>
    <p className="purchase-feedback" role="status" aria-live="polite"/>
  </>;
}

export function CustomerQuotationSkeleton({label, count = 4, pending = false}) {
  return <div className="solar-skeleton-group quotation-skeleton" data-skeleton-kind="quotations" role="status">
    <span className="sr-only">{label}</span>
    {!pending && <Card aria-hidden="true" shadow="none" className="quotation-skeleton-toolbar">
      <Skeleton className="quotation-skeleton-search"/><Skeleton className="quotation-skeleton-select"/>
      <Skeleton className="quotation-skeleton-action"/>
    </Card>}
    <div aria-hidden="true" className="quotation-skeleton-grid">
      {Array.from({length:count}, (_, index) => <Card key={index} shadow="none" className="quotation-skeleton-card">
        <div className="quotation-skeleton-issuer">
          <Skeleton className="quotation-skeleton-avatar"/><Skeleton className="quotation-skeleton-name"/>
        </div>
        <Skeleton className="quotation-skeleton-title"/>
        <Skeleton className="quotation-skeleton-price"/>
      </Card>)}
    </div>
  </div>;
}
