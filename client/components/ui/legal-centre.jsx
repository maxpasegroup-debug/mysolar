import { Fragment, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Checkbox, Form, HeroUIProvider, Input, Link, Select, SelectItem, Textarea } from '@heroui/react';
import { Download } from 'lucide-react';

const categories = ['account','privacy','subscription','seller','branded_web','other'];
const transitions = {
  submitted: ['acknowledged'], acknowledged: ['investigating','resolved'],
  investigating: ['resolved'], resolved: ['reopened'], reopened: ['investigating','resolved'],
};
const notice = document.getElementById('legal-feedback');
const params = new URLSearchParams(location.search);

function report(message) {
  notice.textContent = message;
  notice.focus();
}

async function request(path, session, body) {
  const headers = {};
  if (session?.user) headers['X-Account-ID'] = session.user.id;
  if (path === '/companies/current/os/legal-accept' && session.activeCompany) {
    headers['X-Company-ID'] = session.activeCompany.id;
  }
  const {response, data} = await globalThis.SolarApi.request(path, {method: body ? 'POST' : 'GET', body, headers});
  if (!response.ok) throw new Error(data.error?.message || 'The request could not be completed.');
  return data;
}

function Guest() {
  return <>
    <p>Sign in to view your policy receipts, change optional marketing email or record a grievance.</p>
    <div className="resource-actions">
      <Button as="a" className="resource-action" href="/#/customer/login">Customer sign in</Button>
      <Button as="a" className="resource-action legal-secondary" href="/#/distributor/login">Business sign in</Button>
    </div>
    <p>For access problems use the support contact below.</p>
  </>;
}

function LegalForm({id, caseId, action, submit, children}) {
  const [busy, setBusy] = useState(false);
  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    try {
      await submit(form);
    } catch (error) {
      report(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <Form id={id} data-legal-case={caseId} validationBehavior="native" onSubmit={handleSubmit}>
    {children}
    <Button className="resource-action" type="submit" isLoading={busy}>{action}</Button>
  </Form>;
}

function Agreement({session, docs, company = false}) {
  async function accept() {
    const result = await request(company ? '/companies/current/os/legal-accept' : '/legal/accept', session,
      {confirm:true, documents:docs.map(({key,digest}) => ({key,digest}))});
    report(result.message || 'Policy agreement recorded.');
  }
  return <LegalForm id={company ? 'legal-company-accept' : 'legal-accept'}
    action={company ? 'Record company agreement' : 'Record my agreement'} submit={accept}>
    <Checkbox isRequired name="agreement" validationBehavior="native">
      {company ? 'I am authorised to accept the reviewed ' : 'I have reviewed and agree to the current '}
      {docs.map((d,i) => <Fragment key={d.key}>
        {i > 0 && ', '}<Link href={d.path+'?digest='+d.digest} target="_blank" rel="noopener">{d.title}</Link>
      </Fragment>)}
      {company ? ' for this company. This does not authorise payment.' : '.'}
    </Checkbox>
  </LegalForm>;
}

function Choice({name, label, options}) {
  return <Select name={name} label={label} labelPlacement="outside" isRequired disallowEmptySelection
    defaultSelectedKeys={[options[0]]} classNames={{popoverContent:'legal-options'}}>
    {options.map(value => <SelectItem key={value}>{value.replaceAll('_',' ')}</SelectItem>)}
  </Select>;
}

function OfficerQueue({session, queue, page}) {
  const editable = session.platformPermissions.includes('platform.commercial.settings');
  return <section>
    <h3>Platform grievance queue</h3>
    <p>Most recent 30 requests. Restricted to authorised platform operators. Deadlines are review obligations; there is no automatic acknowledgment or resolution.</p>
    <nav aria-label="Platform grievance pages">
      {page > 1 && <Link href={'/legal?queuePage='+(page-1)+'#preferences'}>Newer cases</Link>}
      {queue.items.length === 30 && <Link href={'/legal?queuePage='+(page+1)+'#preferences'}>Older cases</Link>}
    </nav>
    {queue.items.map(({id,metadata,progress}) => {
      async function update(form) {
        const {state,message} = Object.fromEntries(new FormData(form));
        const result = await request('/platform/legal/grievances/'+encodeURIComponent(id), session,
          {state,message,expectedState:progress.state});
        report(result.message || 'Officer update saved. Reload to view current progress.');
      }
      return <article key={id}>
        <h4>{metadata.category} · {progress.state}</h4>
        <p>{id}</p><p>{metadata.message}</p>
        <p>MY Solar reference: {metadata.reference}</p>
        <p>Acknowledge by: {metadata.acknowledgedBy} · Redress review by: {metadata.resolvedBy}</p>
        {editable ? <LegalForm caseId={id} action="Save officer update" submit={update}>
          <Choice label="Next status" name="state" options={transitions[progress.state] || []}/>
          <Textarea label="Customer-visible update" labelPlacement="outside" name="message" isRequired minLength={5} maxLength={1000}/>
        </LegalForm> : <p>You have read access only.</p>}
      </article>;
    })}
  </section>;
}

function Preferences({session, own, docs, queue, queueError, queuePage}) {
  const key = useRef(null);
  const reviewed = docs.length > 0 && docs.every(d => d.status === 'reviewed');
  async function marketing(form) {
    const result = await request('/legal/marketing', session, {enabled:form.elements.enabled.checked});
    report(result.message || 'Marketing preference saved.');
  }
  async function grievance(form) {
    key.current ??= crypto.randomUUID();
    const result = await request('/legal/grievances', session, {...Object.fromEntries(new FormData(form)), operationKey:key.current});
    if (result.id) {
      key.current = null;
      form.reset();
      report((result.message || 'Grievance recorded.')+' Reference: '+result.id+'. Reload this page to view progress.');
    } else {
      report(result.message || 'Reload this page to check your recent grievances.');
    }
  }
  return <>
    <h3>Your policy receipts</h3>
    {own.receipts.length ? <ul>{own.receipts.map(r => <li key={r.digest+'-'+r.company_id+'-'+r.created_at}>
      {r.key} · {r.version} · {r.created_at} · <Link href={'/api/legal/receipts/'+r.digest+(r.company_id ? '?company='+encodeURIComponent(r.company_id) : '')}>Download accepted policy</Link>
    </li>)}</ul> : <p>No approved policy acceptance is recorded. Reading a draft does not accept it.</p>}
    {reviewed ? <Agreement session={session} docs={docs}/> : <p>Acceptance is unavailable while the required documents await professional approval.</p>}
    <h3>Optional marketing email</h3>
    <LegalForm id="legal-marketing" action="Save marketing preference" submit={marketing}>
      <Checkbox name="enabled" defaultSelected={own.marketingEmail}>Send MY Solar product news and optional offers by email.</Checkbox>
      <p>Optional; you can withdraw here at any time. Security and requested service messages are separate. No marketing campaign is activated by this preference.</p>
    </LegalForm>
    <h3>Record a grievance or privacy request</h3>
    <LegalForm id="legal-grievance" action="Submit grievance" submit={grievance}>
      <Choice name="category" label="Issue type" options={categories}/>
      <Input label="MY Solar reference (optional)" labelPlacement="outside" name="reference" maxLength={120}/>
      <Textarea label="What happened?" labelPlacement="outside" name="message" isRequired minLength={10} maxLength={1200} minRows={4}/>
      <p>Do not include passwords, OTPs, bank/card details or unnecessary personal information. Details are stored for authorised platform review; no automatic deletion schedule is configured.</p>
    </LegalForm>
    <h3>Your recent grievances</h3>
    {own.grievances.length ? own.grievances.map(({id,metadata,progress}) =>
      <article key={id}>
        <h4>{metadata.category} · {progress.state}</h4>
        <p>Reference: {id}</p>
        <Link href={'/api/legal/grievances/'+encodeURIComponent(id)+'/receipt'}><Download size={16} aria-hidden="true"/>Download recorded complaint and updates</Link>
        <p>{metadata.message}</p><p>{progress.message || 'Officer acknowledgment is pending.'}</p>
        <small>Acknowledgment review due: {metadata.acknowledgedBy}; redress review due: {metadata.resolvedBy}</small>
      </article>) : <p>No grievances recorded.</p>}
    {reviewed && session.activeCompany?.role === 'owner' && own.accountType === 'business' && <section>
      <h3>Company-owner agreement</h3>
      <p>{session.activeCompany.name}. Account acceptance and authority to contract for a company are separate.</p>
      <Agreement company session={session} docs={docs}/>
    </section>}
    <nav aria-label="Your grievance pages">
      {own.page > 1 && <Link href={'/legal?page='+(own.page-1)+'#preferences'}>Newer grievances</Link>}
      {own.hasNext && <Link href={'/legal?page='+((own.page || 1)+1)+'#preferences'}>Older grievances</Link>}
    </nav>
    {queue && <OfficerQueue queue={queue} page={queuePage} session={session}/>}
    {queueError && <p role="status">Platform queue unavailable: {queueError}</p>}
  </>;
}

async function load() {
  const session = await request('/auth/session');
  if (!session.user) return <Guest/>;
  const catalogue = await request('/legal/documents', session);
  const own = await request('/legal/me?page='+encodeURIComponent(params.get('page') || '1'), session);
  const docs = window.LegalConsent.relevant(catalogue.documents, own.accountType);
  let queue, queueError;
  const queuePage = Number(params.get('queuePage') || '1');
  if (session.platformPermissions?.includes('platform.audit.read')) {
    try {
      queue = await request('/platform/legal/grievances?page='+encodeURIComponent(queuePage), session);
    } catch (error) {
      queueError = error.message;
    }
  }
  return <Preferences {...{session,own,docs,queue,queueError,queuePage}}/>;
}

const root = document.getElementById('legal-centre');
load().then(content => {
  createRoot(root).render(<HeroUIProvider disableAnimation>{content}</HeroUIProvider>);
}).catch(error => {
  root.textContent = 'The legal centre could not load. Reload to retry, or use support below.';
  notice.textContent = error.message;
});
