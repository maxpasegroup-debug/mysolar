'use client';

import {useState} from 'react';
import {Avatar, Button, Card, Chip, Form, Input, Link, Pagination, Select, SelectItem, Skeleton,
  Table, TableBody, TableCell, TableColumn, TableHeader, TableRow} from '@heroui/react';
import {ArrowLeft, ArrowUpRight, Building2, Check, Clock3, Inbox, RotateCcw, Search, SlidersHorizontal} from 'lucide-react';
import {useAdminPageLoading, pageSkeletonRows} from './admin-page-results.jsx';
import {useCompactTable} from './use-compact-table.js';

const activation={draft:'Draft',onboarding:'In setup',pending_review:'Pending review',active:'Active',suspended:'Suspended'};
const marketplace={not_requested:'Not requested',pending:'Pending review',approved:'Approved',rejected:'Rejected',withdrawn:'Withdrawn'};
const labels={...activation,...marketplace,published:'Published',unpublished:'Unpublished'};
const columns={activation:'Activation',listing:'Marketplace',storefront:'Storefront'};
const queueDescription={
  onboarding:'Check submitted company details before activating a workspace.',
  approved:'Active companies can still be awaiting listing approval or publication.',
  returned:'Applications and listings sent back by a reviewer or rejected.',
  marketplace:'Active companies waiting for a decision on their marketplace listing.',
  published:'Storefronts published on MY SOLAR.'
};
export function ReviewStatus({value}){
  const good=['active','approved','published'].includes(value);
  const waiting=['pending_review','pending'].includes(value);
  return <Chip size="sm" variant="flat" data-tone={good?'good':waiting?'pending':'neutral'}
    startContent={good?<Check size={14}/>:waiting?<Clock3 size={13}/>:undefined}
    classNames={{base:'cr-status',content:'cr-status-label'}}>{labels[value]||value}</Chip>;
}

function Filter({name,label,options,value,change}){
  return <Select name={name} label={label} labelPlacement="outside" selectedKeys={[value||'all']}
    disallowEmptySelection onSelectionChange={keys=>{const key=Array.from(keys)[0];if(key)change(key==='all'?'':key);}}
    classNames={{base:'cr-control',label:'cr-label',trigger:'cr-field',value:'cr-value'}}
    popoverProps={{classNames:{content:'cr-options'}}}>
    {Object.entries({all:'All states',...options}).map(([key,name])=><SelectItem key={key}>{name}</SelectItem>)}
  </Select>;
}

function directoryPath(filters){
  const q=new URLSearchParams();
  for(const [key,value] of Object.entries(filters))if(value)q.set(key,value);
  return '/platform'+(q.size?'?'+q:'');
}

export function CompanyReviewDirectory({title,query,total,children}){
  const params=new URLSearchParams(query);
  const queue=params.get('queue');
  const [search,setSearch]=useState(params.get('search')||'');
  const [lifecycle,setLifecycle]=useState(params.get('lifecycle')||'');
  const [listing,setListing]=useState(params.get('marketplace')||'');
  const [expanded,setExpanded]=useState(Boolean(lifecycle||listing));
  const applied=['search','lifecycle','marketplace'].some(key=>params.has(key));
  const active=Boolean(applied||search||lifecycle||listing);
  function clear(){
    setSearch('');setLifecycle('');setListing('');
    if(applied)window.Account.navigate(directoryPath({queue}));
  }
  function submit(event){
    event.preventDefault();
    window.Account.navigate(directoryPath({search:search.trim(),lifecycle,marketplace:listing,queue}));
  }
  return <div className="cr-workspace">
    <header className="company-review-header cr-intro">
      <div className="cr-lead">
        <span className="cr-icon"><Building2 size={23}/></span>
        <div><h1>{title}</h1><p>{queueDescription[queue]||'Review applications, approve listings and publish storefronts.'}</p></div>
      </div>
      <div className="company-review-total"><strong>{Number(total).toLocaleString()}</strong><span>{applied?(total===1?'Match':'Matches'):(total===1?'Company':'Companies')}</span></div>
    </header>
    <Card as="section" shadow="none" className="cr-sheet cr-directory">
      <div className="cr-line">
        <h2>Company directory</h2>
        <div className="cr-tools">
          {queue?<Button as="a" href="#/platform" className="cr-subtle" size="sm"><ArrowLeft size={15}/>All companies</Button>:
            <Button as="a" href="#/platform?queue=onboarding" className="cr-subtle cr-inbox" size="sm"><Inbox size={16}/>Pending applications</Button>}
          <Button type="button" size="sm" className="cr-subtle cr-filter-toggle" aria-controls="org-directory"
            aria-expanded={expanded} onPress={()=>setExpanded(!expanded)}>
            <SlidersHorizontal size={15}/>{expanded?'Hide filters':'Filters'}
          </Button>
        </div>
      </div>
      <Form id="org-directory" data-expanded={expanded} className="cr-filters" onSubmit={submit} validationBehavior="aria">
        <Input name="search" label="Search" labelPlacement="outside" placeholder="Company, public name or city"
          startContent={<Search size={17}/>} value={search} maxLength={100} onValueChange={setSearch}
          isClearable onClear={()=>{setSearch('');if(params.has('search'))window.Account.navigate(directoryPath({lifecycle,marketplace:listing,queue}));}}
          classNames={{base:'cr-search',inputWrapper:'cr-field',input:'cr-value',label:'cr-label'}}/>
        <Filter name="lifecycle" label="Lifecycle" options={activation} value={lifecycle} change={setLifecycle}/>
        <Filter name="marketplace" label="Marketplace" options={marketplace} value={listing} change={setListing}/>
        <div className="cr-filter-actions">
          <Button className="cr-primary" type="submit">Search</Button>
          <Button className="cr-subtle" isIconOnly type="button" isDisabled={!active} aria-label="Clear filters"
            title="Clear filters" onPress={clear}><RotateCcw size={16}/></Button>
        </div>
      </Form>
      {children}
    </Card>
  </div>;
}

function Identity({company,href}){
  return <div className="cr-identity">
    <Avatar name={company.name.trim().slice(0,1)} className="cr-avatar"/>
    <div><Link className="cr-name" href={href}>{company.name}</Link>
      {company.publicName&&company.publicName!==company.name&&<span>{company.publicName}</span>}
      {company.city&&<span>{company.city}</span>}
    </div>
  </div>;
}

export function CompanyReviewTable({companies,page,pageSize,total,query}){
  const compact=useCompactTable();
  const pending=useAdminPageLoading();
  const selected=pending?.page??Number(page);
  const pages=Math.max(1,Math.ceil(total/pageSize));
  const params=new URLSearchParams(query);
  const queue=params.get('queue');
  function changePage(next){
    if(next===selected)return;
    const filters=new URLSearchParams(query);
    if(next===1)filters.delete('page');else filters.set('page',next);
    window.Account.navigate('/platform'+(filters.size?'?'+filters:''));
  }
  const status=(company,key)=><ReviewStatus value={key==='storefront'?
    (company.published?'published':'unpublished'):company[key]}/>;
  const route=company=>'#/platform/company?id='+encodeURIComponent(company.id)+(query?'&'+query:'');
  const review=company=><Button size="sm" as="a" className="cr-primary cr-open" aria-label={'Review '+company.name}
    href={route(company)}>
    Review<ArrowUpRight size={16}/>
  </Button>;
  const filtered=['search','lifecycle','marketplace'].some(key=>params.has(key));
  const empty=<div className="cr-empty">
    <span className="cr-icon"><Inbox size={24}/></span>
    <h3>{filtered?'No matching companies':queue?'No companies in this queue':'No companies yet'}</h3>
    <p>{filtered?'Try a different name, city or status.':'Companies will appear here when they meet the review criteria.'}</p>
    {(filtered||queue)&&<Button as="a" className="cr-subtle" href={'#'+directoryPath(filtered?{queue}:{})}>
      {filtered?'Clear filters':'All companies'}</Button>}
  </div>;
  return <div className="cr-results">
    {pages>1&&<div className="cr-line cr-pages">
      <span>{(selected-1)*pageSize+1}–{Math.min(selected*pageSize,total)} of {total}</span>
      <Pagination aria-label="Company directory pages" showControls page={selected} total={pages}
        siblings={0} size="sm" onChange={changePage} classNames={{cursor:'cr-current',item:'cr-page'}}/>
    </div>}
    <div className="platform-table-viewport cr-viewport" role="region" aria-label="Company review rows" tabIndex={0}>
      {compact?<div className="cr-mobile">
        {pending?Array.from({length:pending.count},(_,i)=><Skeleton key={i} data-page-skeleton-row="" className="cr-mobile-skeleton"/>):
          companies.length?companies.map(company=><Card key={company.id} shadow="none" className="cr-mobile-company">
            <div className="cr-line"><Identity company={company} href={route(company)}/>{review(company)}</div>
            {Object.entries(columns).map(([key,label])=><div key={key} className="cr-line"><span>{label}</span>{status(company,key)}</div>)}
          </Card>):empty}
      </div>:<Table aria-label="Company review directory" removeWrapper className="cr-table">
        <TableHeader>
          <TableColumn isRowHeader>Company</TableColumn>
          <TableColumn>Activation</TableColumn>
          <TableColumn>Marketplace</TableColumn>
          <TableColumn>Storefront</TableColumn>
          <TableColumn>Review</TableColumn>
        </TableHeader>
        <TableBody emptyContent={empty}>
          {pending?pageSkeletonRows(pending.count,5):companies.map(company=><TableRow key={company.id} textValue={company.name}>
            <TableCell><Identity company={company} href={route(company)}/></TableCell>
            <TableCell>{status(company,'activation')}</TableCell>
            <TableCell>{status(company,'listing')}</TableCell>
            <TableCell>{status(company,'storefront')}</TableCell>
            <TableCell>{review(company)}</TableCell>
          </TableRow>)}
        </TableBody>
      </Table>}
    </div>
  </div>;
}
