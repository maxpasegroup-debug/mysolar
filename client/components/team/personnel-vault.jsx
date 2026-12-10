'use client';

import { useEffect, useRef, useState } from 'react';
import { Checkbox, Chip, Input, Pagination, Skeleton } from '@heroui/react';
import { Action, Confirm, day, Empty, ErrorNote, Panel, teamPath } from './team-fields';

function fileBody(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function Vault({ employeeId, company, user }) {
  const path = teamPath + '/personnel/' + encodeURIComponent(employeeId) + '/documents';
  const [model, setModel] = useState(null),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [selected, setSelected] = useState(null);
  const [shared, setShared] = useState(false),
    [confirm, setConfirm] = useState(null),
    [busy, setBusy] = useState(false);
  const input = useRef(null),
    uploading = useRef(false),
    generation = useRef(0);
  const current = () => window.Account.activeCompany?.id === company && window.Account.user?.id === user;
  useEffect(() => {
    const controller = new AbortController();
    const version = ++generation.current;
    setError('');
    setModel(null);
    window.Account.api(path + '?page=' + page, 'GET', undefined, { signal: controller.signal })
      .then((result) => {
        if (generation.current === version) setModel(result);
      })
      .catch((e) => {
        if (generation.current === version) setError(e.message);
      });
    return () => {
      generation.current++;
      controller.abort();
    };
  }, [path, page, revision]);

  function choose(event) {
    const file = event.target.files?.[0];
    setSelected(null);
    setNotice('');
    setError('');
    if (!file) return;
    if (
      !file.size ||
      file.size > model.maxBytes ||
      !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)
    ) {
      setError('Choose a PDF, PNG or JPEG file up to 2 MB.');
      event.target.value = '';
      return;
    }
    setSelected({ file, key: crypto.randomUUID() });
  }
  async function upload() {
    if (!selected || uploading.current || !current()) return;
    uploading.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const base64 = await fileBody(selected.file);
      if (!current()) return;
      const result = await window.Account.api(path, 'POST', {
        operationKey: selected.key,
        filename: selected.file.name,
        mime: selected.file.type,
        base64,
        sharedWithEmployee: shared
      });
      if (!current()) return;
      setNotice(result.message);
      setSelected(null);
      setShared(false);
      if (input.current) input.current.value = '';
      setPage(1);
      setRevision((n) => n + 1);
    } catch (e) {
      if (current()) setError(e.message);
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }
  function change(file, remove) {
    const share = !file.sharedWithEmployee;
    setConfirm({
      id: file.id,
      remove,
      share,
      label: remove
        ? 'Delete personnel document'
        : share
          ? 'Share personnel document'
          : 'Revoke document access',
      description: remove
        ? 'Permanently erase the stored copy of ' + file.filename + '?'
        : share
          ? 'Allow this employee to download ' + file.filename + '?'
          : 'Remove this employee’s access to ' + file.filename + '?'
    });
  }
  async function apply() {
    if (!current()) throw new Error('The workspace changed. Open the employee again.');
    const result = await window.Account.api(
      path + '/' + confirm.id,
      confirm.remove ? 'DELETE' : 'PATCH',
      confirm.remove ? { confirm: true } : { sharedWithEmployee: confirm.share }
    );
    if (current()) {
      setNotice(result.message);
      setRevision((n) => n + 1);
    }
  }

  return (
    <Panel heading="Personnel documents">
      {notice && <p role="status">{notice}</p>}
      <ErrorNote message={error} />
      {!model &&
        (error ? (
          <Action onPress={() => setRevision((n) => n + 1)}>Try again</Action>
        ) : (
          <Skeleton className="h-16 w-full rounded-xl" aria-label="Loading personnel documents" />
        ))}
      {model?.canManage &&
        (model.uploadAvailable ? (
          <div className="tm-list">
            <Input
              ref={input}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              label="Personnel file"
              aria-label="Personnel file"
              labelPlacement="outside"
              description="PDF, PNG or JPEG up to 2 MB."
              isDisabled={busy}
              onChange={choose}
              classNames={{ base: 'tm-field', inputWrapper: 'tm-input-shell' }}
            />
            <Checkbox className="relative" isSelected={shared} isDisabled={busy} onValueChange={setShared}>
              Share with employee
            </Checkbox>
            <div>
              <Action primary isLoading={busy} isDisabled={!selected || busy} onPress={upload}>
                Upload document
              </Action>
            </div>
          </div>
        ) : (
          <p>Uploads require configured secure file scanning and encrypted storage.</p>
        ))}
      {model &&
        (model.items.length ? (
          <div className="tm-list">
            {model.items.map((file) => (
              <div className="tm-row flex-wrap" key={file.id}>
                <div className="min-w-0 break-words">
                  <strong>{file.filename}</strong>
                  <small>
                    {day(file.createdAt)} · {Math.ceil(file.size / 1024)} KB
                  </small>
                </div>
                {model.canManage && (
                  <Chip size="sm" variant="flat">
                    {file.sharedWithEmployee ? 'Shared with employee' : 'Owner only'}
                  </Chip>
                )}
                <div className="flex flex-wrap gap-2">
                  <Action
                    as="a"
                    data-private-download=""
                    href={'/api' + path + '/' + file.id + '/download'}
                    aria-label={'Download ' + file.filename}
                  >
                    Download
                  </Action>
                  {model.canManage && (
                    <>
                      <Action onPress={() => change(file, false)}>
                        {file.sharedWithEmployee ? 'Revoke sharing' : 'Share'}
                      </Action>
                      <Action onPress={() => change(file, true)}>Delete</Action>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty>
            {model.canManage
              ? 'No personnel documents uploaded.'
              : 'No personnel documents shared with you.'}
          </Empty>
        ))}
      {model?.pages > 1 && (
        <Pagination
          aria-label="Personnel document pages"
          page={model.page}
          total={model.pages}
          onChange={setPage}
        />
      )}
      {confirm && <Confirm action={confirm} close={() => setConfirm(null)} confirm={apply} />}
    </Panel>
  );
}

export function PersonnelVault({ employeeId = 'me' }) {
  const company = globalThis.window?.Account?.activeCompany?.id,
    user = globalThis.window?.Account?.user?.id;
  if (!company || !user) return null;
  return (
    <Vault
      key={[company, user, employeeId].join('/')}
      employeeId={employeeId}
      company={company}
      user={user}
    />
  );
}
