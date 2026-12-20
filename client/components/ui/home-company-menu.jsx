'use client';

import {useEffect, useState} from 'react';
import {Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger} from '@heroui/react';
import {ChevronDown} from 'lucide-react';

export function HomeCompanyMenu({showCompanies}) {
  const account = window.Account;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!showCompanies) return;
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [showCompanies]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = account.activeCompany;
  if (!current) return null;

  async function choose(key) {
    if (busy) return;
    setOpen(false);
    if (key === 'register') {
      account.navigate('/distributor/onboarding?new=1');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await account.selectCompany(String(key));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <span data-home-company-menu>
    <Dropdown isOpen={open} onOpenChange={setOpen} placement="bottom-start">
      <DropdownTrigger>
        <Button data-home-company-trigger aria-label={'Company menu, '+current.name} title={current.name} isLoading={busy} size="sm"
          variant="flat" radius="full" endContent={<ChevronDown size={14} aria-hidden="true"/>}>
          <span className="home-company-name">{current.name}</span>
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label="Your companies" onAction={choose} selectionMode="single" selectedKeys={[current.id]}>
        {account.session.companies.map(company => <DropdownItem key={company.id} textValue={company.name} description={company.role_label}>{company.name}</DropdownItem>)}
        <DropdownItem key="register">Register another company</DropdownItem>
      </DropdownMenu>
    </Dropdown>
    {error && <small role="alert">{error}</small>}
  </span>;
}
