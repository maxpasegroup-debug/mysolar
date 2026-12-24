'use client';

import {useEffect, useRef, useState} from 'react';
import {
  Button, Dropdown, DropdownItem, DropdownMenu, DropdownSection, DropdownTrigger,
  Modal, ModalBody, ModalContent, ModalFooter, ModalHeader
} from '@heroui/react';
import {Building2, Check, ChevronsUpDown, ChevronDown, LogOut, Plus, ShieldCheck} from 'lucide-react';
import {ui} from './vceo-copy.js';

function useCompanyMenu(showCompanies) {
  const account = window.Account;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!showCompanies) return;
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [showCompanies]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  return {open,setOpen,busy,error,choose};
}

export function HomeCompanyMenu({showCompanies}) {
  const account = window.Account;
  const current = account.activeCompany;
  const {open,setOpen,busy,error,choose} = useCompanyMenu(showCompanies);
  if (!current) return null;
  return <span data-home-company-menu>
    <Dropdown isOpen={open} onOpenChange={setOpen} placement="bottom-start">
      <DropdownTrigger>
        <Button data-home-company-trigger aria-label={'Company menu, '+current.name} title={current.name} isLoading={busy} size="sm"
          variant="flat" radius="full" endContent={<ChevronDown size={14} aria-hidden="true"/>}>
          <span className="home-company-name">{current.name}</span>
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={ui('Your companies')} onAction={choose} selectionMode="single" selectedKeys={[current.id]}>
        {account.session.companies.map(company => <DropdownItem key={company.id} textValue={company.name} description={company.role_label}>{company.name}</DropdownItem>)}
        <DropdownItem key="register">{ui('Register another company')}</DropdownItem>
      </DropdownMenu>
    </Dropdown>
    {error && <small role="alert">{error}</small>}
  </span>;
}

export function DistributorAccountMenu({withCompanies=false,ownerRail=false}) {
  const account = window.Account;
  const person = account.person();
  const current = withCompanies && account.activeCompany;
  const {open,setOpen,busy,error,choose} = useCompanyMenu();
  const logout = useLogoutConfirmation();
  const label = ui('Account menu');
  const initials = person.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase();

  function select(key) {
    setOpen(false);
    if (key === 'logout') logout.request();
    else if (key === 'security') account.navigate('/account-security');
    else if (current) void choose(key);
  }

  return <div className={'sidebar-bottom distributor-account'+(current?' vc-company':'')}>
    <Dropdown isOpen={open} onOpenChange={setOpen} placement="top-start" offset={8}
      classNames={{base:'distributor-account-surface',content:'distributor-account-popover'}}>
      <DropdownTrigger>
        <Button ref={logout.trigger} disableRipple variant="flat" className="workspace-person distributor-account-trigger" isLoading={busy}
          aria-label={label+', '+person.name} title={person.name} data-home-company-trigger={current?true:undefined}>
          <span className="person" aria-hidden="true">{initials}</span>
          <span><strong>{person.name}</strong><small>{ownerRail?ui('Business owner'):current?.name || person.role}</small></span>
          <ChevronsUpDown className="icon" aria-hidden="true"/>
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={label} onAction={select} className="distributor-account-menu"
        itemClasses={{title:'account-option-title',description:'account-option-description'}}>
        {current && <DropdownSection showDivider aria-label={ui('Your companies')}>
          {account.session.companies.map(company=>
            <DropdownItem key={company.id} textValue={company.name} description={company.role_label}
              startContent={<Building2 size={17} aria-hidden="true"/>}
              endContent={company.id===current.id && <Check size={16} aria-hidden="true"/>}
              aria-current={company.id===current.id || undefined}>{company.name}</DropdownItem>)}
          <DropdownItem key="register" startContent={<Plus size={17} aria-hidden="true"/>}>
            {ui('Register another company')}
          </DropdownItem>
        </DropdownSection>}
        <DropdownItem key="security" startContent={<ShieldCheck size={17} aria-hidden="true"/>}>
          {ui('Account security')}
        </DropdownItem>
        <DropdownItem key="logout" startContent={<LogOut size={17} aria-hidden="true"/>}>
          {ui('Log out')}
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
    {error && <small role="alert">{error}</small>}
    {logout.dialog}
  </div>;
}

export function useLogoutConfirmation() {
  const trigger = useRef(null);
  const [open,setOpen] = useState(false);
  function close() {
    setOpen(false);
    // The menu item that opened the dialog has already unmounted.
    requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));
  }
  return {trigger,request:()=>setOpen(true),dialog:open && <LogoutConfirmation onClose={close}/>};
}

function LogoutConfirmation({onClose}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const cancel = useRef(null);
  useEffect(()=>{
    // Wait for the menu to hand focus to the dialog before selecting the safe action.
    const frame = requestAnimationFrame(()=>cancel.current?.focus({preventScroll:true}));
    return ()=>cancelAnimationFrame(frame);
  },[]);
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await window.Account.logout();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }
  return <Modal isOpen onClose={onClose} placement="center" size="sm" hideCloseButton
    isDismissable={!busy} isKeyboardDismissDisabled={busy}
    classNames={{base:'logout-dialog',backdrop:'logout-backdrop',wrapper:'logout-wrapper'}}>
    <ModalContent>
      <ModalHeader>
        <span className="logout-icon"><LogOut size={19} aria-hidden="true"/></span>
        {ui('Log out of MY SOLAR?')}
      </ModalHeader>
      <ModalBody>
        <p>{ui('You may lose unsaved changes.')}</p>
        {error && <p role="alert">{error}</p>}
      </ModalBody>
      <ModalFooter>
        <Button ref={cancel} variant="flat" isDisabled={busy} onPress={onClose}>{ui('Cancel')}</Button>
        <Button className="logout-confirm" isLoading={busy} onPress={confirm}>{ui('Log out')}</Button>
      </ModalFooter>
    </ModalContent>
  </Modal>;
}
