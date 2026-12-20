'use client';

import {useState} from 'react';
import {Button, Card, Input} from '@heroui/react';
import {ListFilter, Search} from 'lucide-react';
import {motion, useReducedMotion} from 'framer-motion';

import {PreviewTable} from './preview-table.jsx';

export function BusinessRecords({records, statuses, label, endpoint, onSaved, children}) {
  const [query,setQuery] = useState('');
  const [status,setStatus] = useState('');
  const reduced = useReducedMotion();
  const search = query.trim().toLowerCase();
  const counts = new Map(statuses.map(key=>[key,0]));
  for (const row of records) counts.set(row.status,(counts.get(row.status)||0)+1);
  const filtered = records.filter(row=>(!status || status===row.status) &&
    (!search || [row.ref,row.title,row.detail,row.city,row.status].join(' ').toLowerCase().includes(search)));
  const filter = value=>setStatus(value===status?'':value);
  return <>
    <div className="overview-details">
      {children}
      <Card shadow="none" className="overview-breakdown">
        <h2 className="overview-chart-title"><span className="overview-icon"><ListFilter size={18} aria-hidden="true"/></span>
          <strong>Record breakdown</strong>
        </h2>
        <div className="overview-stat flex items-center gap-2">
          <strong>{records.length}</strong><span>records</span>
        </div>
        <div className="overview-segments flex gap-1" aria-hidden="true">
          {Array.from(counts,([key,count])=><motion.span key={key} initial={false}
            animate={{opacity:status && status!==key ? .3 : 1}} transition={{duration:reduced?0:.28}}
            style={{flex:count}}/>)}
        </div>
        <div className="overview-statuses grid grid-cols-2 gap-2" role="group" aria-label="Filter records by status">
          {Array.from(counts,([key,count])=><Button type="button" key={key} aria-pressed={status===key} onPress={()=>filter(key)}>
            <span aria-hidden="true"/>{key}<b>{count}</b>
          </Button>)}
        </div>
      </Card>
    </div>
    <Card shadow="none" className="overview-records">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2>Records</h2>
        <Input type="search" aria-label="Search records" placeholder="Search records" radius="full" value={query}
          onValueChange={setQuery} startContent={<Search size={16} aria-hidden="true"/>}
          classNames={{base:'overview-search',inputWrapper:'overview-search-wrap'}}/>
      </div>
      <PreviewTable key={JSON.stringify([query,status])} label={label} records={filtered} statuses={statuses}
        endpoint={endpoint} onSaved={onSaved} clearFilters={(status || query)?()=>{filter('');setQuery('');}:undefined}/>
    </Card>
  </>;
}
