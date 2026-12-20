import {Card, Skeleton} from '@heroui/react';
import {CustomerQuotationSkeleton} from './customer-quotation-controls.jsx';
import {DashboardSkeleton} from './dashboard-skeleton.jsx';

export function LoadingSkeleton({kind='panel', count=1, label}) {
  if (['dashboard','customer-dashboard','platform-dashboard','dashboard-list'].includes(kind))
    return <DashboardSkeleton kind={kind} label={label}/>;
  if (kind==='quotations' || kind==='quotation-results') return <CustomerQuotationSkeleton label={label} count={count} pending={kind==='quotation-results'}/>;
  if (kind==='customer-records') return <div className="solar-skeleton-group customer-record-grid" data-skeleton-kind={kind} role="status">
    <span className="sr-only">{label}</span>
    {Array.from({length:count}, (_,index) => <Card key={index} aria-hidden="true" shadow="none" className="customer-record-card">
      <div className="customer-record-heading">
        <Skeleton className="customer-record-symbol"/>
        <div className="solar-skeleton-lines"><Skeleton className="solar-skeleton-title"/><Skeleton className="solar-skeleton-subtitle"/></div>
        <Skeleton className="customer-record-status"/>
      </div>
      <div className="customer-record-bottom"><Skeleton className="customer-record-facts"/><Skeleton className="record-action-placeholder"/></div>
    </Card>)}
  </div>;
  if (kind==='enquiries') return <div className="solar-skeleton-group" data-skeleton-kind={kind} role="status">
    <span className="sr-only">{label}</span>
    <Card aria-hidden="true" shadow="none" className="enquiry-skeleton-filters">
      <Skeleton className="enquiry-skeleton-input"/><Skeleton className="enquiry-skeleton-button"/>
    </Card>
    <Card aria-hidden="true" shadow="none" className="enquiry-skeleton-results">
      {Array.from({length:count},(_,index)=><div className="enquiry-skeleton-row" key={index}>
        <div className="solar-skeleton-lines"><Skeleton className="solar-skeleton-title"/><Skeleton className="solar-skeleton-subtitle"/></div>
        <Skeleton className="enquiry-skeleton-badge"/>
      </div>)}
    </Card>
  </div>;
  return <div className="solar-skeleton-group" data-skeleton-kind={kind} role="status">
    <span className="sr-only">{label}</span>
    {kind==='line' ? <Skeleton aria-hidden="true" className="solar-skeleton-description"/> :
      Array.from({length:count},(_,index)=><Card key={index} shadow="none" aria-hidden="true" className="solar-skeleton-card">
      {kind==='product' && <Skeleton className="solar-skeleton-photo"/>}
      <div className="solar-skeleton-copy">
        <div className="solar-skeleton-heading">
          {kind==='company' && <Skeleton className="solar-skeleton-avatar"/>}
          <div className="solar-skeleton-lines">
            <Skeleton className="solar-skeleton-title"/>
            <Skeleton className="solar-skeleton-subtitle"/>
          </div>
        </div>
        <Skeleton className="solar-skeleton-description"/>
        {kind==='company' && <Skeleton className="solar-skeleton-area"/>}
        <Skeleton className="solar-skeleton-end"/>
        {kind==='company' && <Skeleton className="solar-skeleton-action"/>}
      </div>
    </Card>)}
  </div>;
}
