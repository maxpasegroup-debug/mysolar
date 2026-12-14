import {Button, Card, Chip, Form, Input, Link, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow} from '@heroui/react';
import {useAdminPageLoading, pageSkeletonRows} from './admin-page-results.jsx';
import {useCompactTable} from './use-compact-table.js';

export function AdminDefinitions({items, total, page, pageSize, query, canManage}) {
  const compact = useCompactTable();
  const pending = useAdminPageLoading();
  const selectedPage = pending?.page ?? Number(page);
  const filters = new URLSearchParams(query);
  const search = filters.get('search') || '';
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const columns = compact ? ['Definition','Publication'] : ['Definition','Brand / model','Publication'];
  function pageLink(number) {
    const next = new URLSearchParams(query);
    next.set('page', number);
    return '#/platform/catalogue?' + next;
  }

  return <div className="admin-definitions">
    <Card as="header" shadow="none" className="panel definition-heading">
      <div><h1>Product and service definitions</h1>
        <p>Publish supplied information only. Listing a product or service does not certify it.</p></div>
      {canManage && <Button as="a" href="#/platform/product" radius="full" className="definition-primary">New definition</Button>}
    </Card>
    <Card as="section" shadow="none" className="panel definition-results">
      <Form id="market-filter" className="definition-search" validationBehavior="native">
        {['brand','category'].map(key=>filters.has(key) && <input key={key} type="hidden" name={key} value={filters.get(key)}/>)}
        <Input key={search} isClearable type="search" name="search" aria-label="Search definitions"
          label={compact ? undefined : 'Search definitions'} labelPlacement="outside"
          placeholder="Name, brand or model" maxLength={120} defaultValue={search}
          classNames={{inputWrapper:'definition-field'}}/>
        <Button type="submit" radius="full" className="definition-primary">Search</Button>
      </Form>
      <div className="definition-toolbar">
        <div className="definition-list-heading"><h2>{search ? 'Search results' : 'Definitions'}</h2>
          <Chip size="sm" className="definition-count">{Number(total).toLocaleString()}</Chip></div>
        {(pages>1 || selectedPage>1) && <nav aria-label="Definition pages" className="definition-pages">
          <span>Page {selectedPage} of {pages}</span>
          {selectedPage>1 && <Button as="a" href={pageLink(selectedPage-1)} variant="flat" radius="full">Previous</Button>}
          {selectedPage<pages && <Button as="a" href={pageLink(selectedPage+1)} variant="flat" radius="full">Next</Button>}
        </nav>}
      </div>
      <div className="platform-table-viewport" role="region" aria-label="Catalogue definition rows" tabIndex={0}>
        <Table removeWrapper aria-label="Product and service definitions" classNames={{base:'definition-grid'}}>
          <TableHeader>{columns.map(label=><TableColumn key={label} isRowHeader={label==='Definition'}>{label}</TableColumn>)}</TableHeader>
          <TableBody emptyContent={search ? 'No matching definitions. Try another name, brand or model.' : 'No definitions match this view.'}>
            {pending ? pageSkeletonRows(pending.count, columns.length) : items.map(item=>{
              const brandModel = [item.brand,item.model].filter(Boolean).join(' · ') || 'Not supplied';
              return <TableRow key={item.id}>{column=>{
                if (column==='Definition') return <TableCell>
                  <Link className="definition-name" href={'#/platform/product?id='+encodeURIComponent(item.id)}>{item.name}</Link>
                  {item.category && <small>{item.category}</small>}
                  {compact && <small>Brand / model · {brandModel}</small>}
                </TableCell>;
                if (column==='Brand / model') return <TableCell>{brandModel}</TableCell>;
                return <TableCell>
                  <Chip size="sm" className="definition-status" data-state={item.status}>{item.status}</Chip>
                  <small>{item.visibilityRequested ? 'Public visibility requested' : 'Hidden'}</small>
                </TableCell>;
              }}</TableRow>;
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  </div>;
}
