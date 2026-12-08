'use client';

import {Button} from '@heroui/react';
import {ChevronDown} from '@heroui/shared-icons';
import {motion, useReducedMotion} from 'framer-motion';
import {useState} from 'react';
import {EnquiryFilterField} from './enquiry-filter-field.jsx';

export function CustomerEnquiryFilters({source}) {
  const fields = Array.from(source.querySelectorAll('label'));
  const [search, ...criteria] = fields;
  const applied = Number(source.dataset.filterCount);
  const [open,setOpen] = useState(source.dataset.filtersOpen === 'true');
  const reduced = useReducedMotion();
  const transition = {duration:reduced ? 0 : .2,ease:[.22,.75,.25,1]};
  const field = label => <EnquiryFilterField key={label.control.name} field={label.control}
    label={label.firstChild.textContent.trim()} customerInbox/>;
  return <>
    <div className="enquiry-filter-toolbar">
      {field(search)}
      <div className="enquiry-filter-actions">
        <Button type="button" variant="flat" radius="full" className="enquiry-filter-toggle"
          data-enquiry-filter-toggle="" aria-expanded={open} aria-controls="customer-enquiry-criteria"
          onPress={()=>setOpen(value=>!value)}>
          {window.CustomerLocale.text('Filters')}
          {applied > 0 && <span className="enquiry-filter-count">{applied}</span>}
          <motion.span aria-hidden="true" initial={false} animate={{rotate:open ? 180 : 0}} transition={transition}>
            <ChevronDown width={14} height={14} fill="currentColor"/>
          </motion.span>
        </Button>
        <Button type="submit" variant="solid" radius="full" className="enquiry-filter-apply">
          {source.querySelector('[type=submit]').textContent.trim()}
        </Button>
      </div>
    </div>
    <motion.div id="customer-enquiry-criteria" inert={!open} aria-hidden={!open} initial={false}
      animate={{height:open ? 'auto' : 0,opacity:open ? 1 : 0}} transition={transition}>
      <div className="enquiry-filter-criteria">{criteria.map(field)}</div>
    </motion.div>
    <p className="purchase-feedback" role="status" aria-live="polite"/>
  </>;
}
