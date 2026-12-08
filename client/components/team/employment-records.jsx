'use client';

import {Tab, Tabs} from '@heroui/react';
import {PersonnelVault} from './personnel-vault.jsx';
import {WorkforceRecords} from './workforce-records.jsx';

const sections = new Map([
  ['attendance','Attendance'],
  ['payroll','Payroll'],
  ['documents','Personnel documents']
]);

export function EmploymentRecords({view}) {
  const section = sections.has(view) ? view : 'attendance';
  function navigate(key) {
    if (sections.has(key) && key !== section) {
      window.Account.navigate('/distributor/employment?view=' + key);
    }
  }
  return <section className="team-management" data-employment-records={section}>
    <header className="tm-header"><div><h1>My employment</h1><p>{window.Account.activeCompany?.name}</p></div></header>
    <Tabs aria-label="Employment records" selectedKey={section} onSelectionChange={navigate}
      variant="light" classNames={{tabList:'tm-employment-tabs',cursor:'tm-employment-selected'}}>
      {[...sections].map(([key, label])=><Tab key={key} title={label}>
        {section === key && (key === 'documents' ? <PersonnelVault employeeId="me"/> : <WorkforceRecords view={key}/>)}
      </Tab>)}
    </Tabs>
  </section>;
}
