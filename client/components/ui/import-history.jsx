'use client';

import { useEffect, useState } from 'react';
import { Button, Card, CardBody, Chip, Input, Skeleton } from '@heroui/react';

const labels = { contacts: 'Customer import', leads: 'Lead import' };
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function ImportHistory() {
  const account = window.Account;
  const companyId = account.activeCompany?.id;
  const userId = account.user?.id;
  const [items, setItems] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [selection, setSelection] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    function refresh() { setVersion(value => value + 1); }
    document.addEventListener('solar-import-completed', refresh);
    return () => document.removeEventListener('solar-import-completed', refresh);
  }, []);
  useEffect(() => {
    let current = true;
    setLoadError('');
    account.api('/companies/current/imports').then(result => {
      if (current && account.activeCompany?.id === companyId && account.user?.id === userId) setItems(result.items);
    }).catch(error => { if (current) setLoadError(error.message); });
    return () => { current = false; };
  }, [account, companyId, userId, version]);

  async function rollBack(event) {
    event.preventDefault();
    if (!selection || saving || account.activeCompany?.id !== companyId || account.user?.id !== userId) return;
    setSaving(true);
    try {
      const result = await account.api('/companies/current/imports/' + selection + '/rollback', 'POST',
        { confirm: true, reason: reason.trim() });
      account.invalidate();
      setSelection(null);
      setNotice(result.message);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSaving(false);
      setVersion(value => value + 1);
    }
  }
  return <Card as="section" shadow="none" className="panel settings-panel mt-4">
    <CardBody className="gap-3">
      <h2>Recent imports</h2>
      <p className="muted">Your latest 25 completed or rolled-back imports for this company.</p>
      <div role="status" aria-live="polite">{notice}</div>
      {loadError ? <div role="alert">{loadError} <Button size="sm" onPress={() => setVersion(value => value + 1)}>Retry</Button></div>
        : items === null ? <Skeleton className="h-12 rounded-lg" aria-label="Loading recent imports" />
        : !items.length ? <p>No completed imports yet.</p>
        : items.map(batch => <article className="rounded-xl bg-[var(--dashboard-tile)] p-3" key={batch.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{labels[batch.kind]}</strong><Chip size="sm" variant="flat">{batch.status === 'rolled_back' ? 'Rolled back' : 'Completed'}</Chip>
          </div>
          <p>{batch.first_record} · {timestamp.format(new Date(batch.created_at))}</p>
          <p className="muted">{batch.imported} imported · {batch.skipped} skipped</p>
          {batch.can_rollback && selection !== batch.id && <Button size="sm" radius="md" variant="flat"
            isDisabled={saving} onPress={() => { setSelection(batch.id); setReason(''); setNotice(''); }}>Roll back import</Button>}
          {batch.can_rollback && selection === batch.id && <form onSubmit={rollBack} className="grid gap-2">
            <Input label="Reason for rollback" isRequired minLength={10} maxLength={300} value={reason}
              onValueChange={setReason} validationBehavior="native" description="Enter at least 10 characters."/>
            <p>Confirm removal of {batch.imported} imported {batch.imported === 1 ? 'record' : 'records'}.</p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="bg-[var(--dashboard-ink)] text-white" isDisabled={reason.trim().length < 10}
                isLoading={saving}>Confirm rollback</Button>
              <Button type="button" variant="flat" isDisabled={saving} onPress={() => setSelection(null)}>Cancel</Button>
            </div>
          </form>}
        </article>)}
    </CardBody>
  </Card>;
}
