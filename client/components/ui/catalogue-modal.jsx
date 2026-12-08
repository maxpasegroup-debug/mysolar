import {useState} from 'react';
import {Button, Modal, ModalContent} from '@heroui/react';
import {ArrowRightIcon} from '@heroui/shared-icons';
import {CataloguePages} from './catalogue-pages.jsx';

let openPage = null;
export function resetCatalogueModal() {openPage = null;}
function rememberPage(data) {openPage = data.page;}

export function CatalogueModal() {
  const [open,setOpen] = useState(openPage!==null);
  const t = window.CustomerLocale.text;
  function close() {
    openPage = null;
    setOpen(false);
    requestAnimationFrame(()=>document.querySelector('.cd-all-products')?.focus({preventScroll:true}));
  }
  return <>
    <Button type="button" color="primary" variant="solid" radius="full" size="md" className="cd-all-products"
      endContent={<ArrowRightIcon width={17} height={17} aria-hidden="true"/>}
      aria-haspopup="dialog" aria-expanded={open} onPress={()=>{openPage=1;setOpen(true);}}>
      {t('View all products')}
    </Button>
    <Modal isOpen={open} onClose={close} placement="center" size="5xl" scrollBehavior="inside"
      classNames={{base:'cd-catalogue-modal',wrapper:'cd-catalogue-wrapper',backdrop:'cd-catalogue-backdrop'}}>
      <ModalContent>{open && <CataloguePages modal initialPage={openPage} onPageLoaded={rememberPage}/>}</ModalContent>
    </Modal>
  </>;
}
