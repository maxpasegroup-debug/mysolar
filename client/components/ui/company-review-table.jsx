import {useAdminPageLoading, pageSkeletonRows} from './admin-page-results.jsx';
import {useCompactTable} from './use-compact-table.js';
import {Button, Chip, Link, Pagination, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow, User} from '@heroui/react';

const columnNames = {company:'Company', activation:'Activation', listing:'Marketplace', storefront:'Storefront', action:'Review', statuses:'Review status'};
const statusColumns = {
  approved:['listing','storefront'],
  returned:['listing','activation','storefront'],
  marketplace:['activation','storefront'],
  published:['listing','activation']
};
const shortLabels = {
  'Approved · not business verification':'Approved',
  'Pending marketplace review':'Pending review',
  'Pending activation review':'Pending review'
};

function Status({field, company, compact}) {
  const value = field === 'storefront' ? (company.published ? 'Published' : 'Unpublished') : company[field];
  const label = shortLabels[value] || value;
  const pending = label === 'Pending review';
  return <Chip size="sm" variant={pending ? 'dot' : 'flat'} title={value}
    classNames={{base:'company-review-status', dot:'company-review-dot'}}>
    {compact ? columnNames[field] + ' · ' : ''}{label}
  </Chip>;
}

export function CompanyReviewTable({companies, page, pageSize, total, query}) {
  const compact = useCompactTable();
  const pending = useAdminPageLoading();
  const selectedPage = pending?.page ?? Number(page);
  const queue = new URLSearchParams(query).get('queue');
  const fields = statusColumns[queue] || ['activation','listing','storefront'];
  const columns = compact ? ['company','statuses'] : ['company', ...fields,'action'];
  const pages = Math.max(1, Math.ceil(total / pageSize));
  function changePage(next) {
    if (next === selectedPage) return;
    const filters = new URLSearchParams(query);
    filters.set('page', next);
    window.Account.navigate('/platform?' + filters);
  }

  function cell(company, key) {
    const route = '/platform/company?id=' + encodeURIComponent(company.id) + (query ? '&' + query : '');
    if (key === 'company') {
      return <User name={<Link href={'#' + route} className="company-review-name" aria-label={'Review ' + company.name}>{company.name}</Link>}
        description={company.city} avatarProps={{name:company.name, size:'sm', className:'company-review-avatar'}}
        classNames={{base:'company-review-identity', description:'company-review-city'}}/>;
    }
    if (key === 'action') return <Button size="sm" radius="full" className="company-review-action" aria-label={'Review ' + company.name}
      onPress={()=>window.Account.navigate(route)}>Review</Button>;
    if (key === 'statuses') return fields.map(field=><Status key={field} field={field} compact company={company}/>);
    return <Status field={key} company={company}/>;
  }

  const pagination = pages > 1 && (compact
      ? <nav className="company-review-mobile-pages" aria-label="Company directory pages">
          <Button size="sm" variant="flat" isDisabled={selectedPage <= 1} onPress={()=>changePage(selectedPage-1)}>Previous</Button>
          <span aria-label={`Page ${selectedPage} of ${pages}`}>{selectedPage} / {pages}</span>
          <Button size="sm" variant="flat" isDisabled={selectedPage >= pages} onPress={()=>changePage(selectedPage+1)}>Next</Button>
        </nav>
      : <Pagination aria-label="Company directory pages" showControls
          page={selectedPage} total={pages} siblings={0} onChange={changePage} color="default"
          classNames={{base:'company-review-pages', cursor:'company-review-current'}}/>);

  return <div className="company-review-grid">
    {pagination}
    <div className="platform-table-viewport" role="region" aria-label="Company review rows" tabIndex={0}>
      <Table aria-label="Company review directory" removeWrapper
        classNames={{th:'company-review-column', td:'company-review-cell'}}>
        <TableHeader>{columns.map(key=><TableColumn key={key} isRowHeader={key==='company'}>{columnNames[key]}</TableColumn>)}</TableHeader>
        <TableBody emptyContent="No companies match these filters.">
          {pending ? pageSkeletonRows(pending.count, columns.length) : companies.map(company => <TableRow key={company.id}>{columns.map(key=><TableCell key={key}>{cell(company,key)}</TableCell>)}</TableRow>)}
        </TableBody>
      </Table>
    </div>
  </div>;
}
