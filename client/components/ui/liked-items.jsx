import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader} from '@heroui/react';
import {CataloguePagination} from './catalogue-pagination.jsx';
import {CatalogueProductCard} from './catalogue-product-card.jsx';
import {LoadingSkeleton} from './loading-skeleton.jsx';
import {removeLikes, useLikedIds} from './product-likes.js';
import {scrollWorkspaceTo} from './workspace-scroll.js';

const pageSize = 20;

function LikedProducts({userId}) {
  const t = window.CustomerLocale.text;
  const ids = useLikedIds(userId);
  const [requestedPage,setPage] = useState(1);
  const page = Math.min(requestedPage,Math.max(1,Math.ceil(ids.length/pageSize)));
  const pageIds = ids.slice((page-1)*pageSize,page*pageSize);
  const [records,setRecords] = useState(new Map());
  const [failed,setFailed] = useState(null);
  const scrollBody = useRef(null);
  const emptyState = useRef(null);
  const previousCount = useRef(ids.length);
  useLayoutEffect(() => {
    // Removing the last card also removes its focused button from the dialog.
    if (previousCount.current > 0 && !ids.length) emptyState.current?.focus({preventScroll:true});
    previousCount.current = ids.length;
  }, [ids.length]);
  const missingIds = pageIds.filter(id=>!records.has(id));
  const missing = missingIds.join(',');
  const error = Boolean(missing && failed===missing);
  const unavailable = pageIds.filter(id=>records.get(id)===null);

  useEffect(()=>{
    if (requestedPage!==page) setPage(page);
  },[page,requestedPage]);

  useEffect(()=>{
    if (!missing || error) return;
    let current = true;
    window.Account.api('/public/products?kind=product&pageSize='+pageSize+'&ids='+encodeURIComponent(missing))
      .then(data=>{
        if (!current) return;
        const entries = new Map(missing.split(',').map(id=>[id,null]));
        for (const product of data.items) entries.set(product.id,{product,
          category:data.categories.find(category=>category.id===product.category_id)});
        setRecords(previous=>new Map([...previous,...entries]));
      }).catch(()=>{if (current) setFailed(missing);});
    return ()=>{current=false;};
  },[missing,error]);

  useEffect(()=>{scrollWorkspaceTo(scrollBody.current,0);},[page]);

  return <>
    <ModalHeader>{t('Liked items')}</ModalHeader>
    <ModalBody ref={scrollBody} className="cd-dialog-products" aria-busy={Boolean(missing && !error)}>
      {!ids.length && <div className="cd-liked-empty" role="status" ref={emptyState} tabIndex={-1}><strong>{t('No liked items yet.')}</strong>
        <p>{t('Tap the heart on a product to save it here.')}</p></div>}
      {error && <div role="alert"><p>{t('Products could not be loaded.')}</p>
        <Button onPress={()=>setFailed(null)}>{t('Try again')}</Button></div>}
      {unavailable.length>0 && <div><p>{t('Some liked products are no longer available.')}</p>
        <Button onPress={()=>removeLikes(userId,unavailable)}>{t('Remove unavailable items')}</Button></div>}
      {pageIds.some(id=>records.get(id)) && <ul>{pageIds.map(id=>{
        const item = records.get(id);
        return item && <li key={id}><CatalogueProductCard {...item} linkClass="cd-liked-product"/></li>;
      })}</ul>}
      {missing && !error && <LoadingSkeleton kind="product" count={missingIds.length} label={t('Loading published products…')}/>}
    </ModalBody>
    {ids.length>pageSize && <ModalFooter className="cd-dialog-pager">
      <CataloguePagination label={t('Liked items')} page={page} pageSize={pageSize} total={ids.length} onChange={setPage}/>
    </ModalFooter>}
  </>;
}

export function LikedItemsModal({open,onClose,userId}) {
  return <Modal isOpen={open} onClose={onClose} placement="center" size="5xl" scrollBehavior="inside"
    classNames={{base:'cd-catalogue-modal cd-liked-modal',wrapper:'cd-catalogue-wrapper',backdrop:'cd-catalogue-backdrop'}}>
    <ModalContent>{open && <LikedProducts key={userId} userId={userId}/>}</ModalContent>
  </Modal>;
}
